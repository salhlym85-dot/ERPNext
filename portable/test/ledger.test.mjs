import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nodeStore} from '../src/node-store.mjs';
import {initialize,postReferenceJournal,readReferenceJournal} from '../src/ledger.mjs';
const fixture=JSON.parse(readFileSync(new URL('./native-reference.json',import.meta.url)));
const command=(c,id='doc1')=>({id,type:c.type,currency:c.currency,netMinor:c.netMinor,totalMinor:c.totalMinor,taxMinor:0,discountMinor:0,updateStock:false,isReturn:false});
const db=nodeStore();initialize(db);
for(const [i,c] of fixture.cases.entries()) test('native parity '+c.type,()=>{
  postReferenceJournal(db,'tenant-a',command(c,'case'+i));
  const lines=readReferenceJournal(db,'tenant-a','case'+i);
  assert.deepEqual(Object.fromEntries(lines.map(x=>[x.accountType,[x.debit,x.credit]])),c.byAccountType);
});
test('idempotent repeat, conflicting repeat, tenant isolation',()=>{
  const c=command(fixture.cases[0]);
  assert.equal(postReferenceJournal(db,'tenant-a',c).replayed,false);
  assert.equal(postReferenceJournal(db,'tenant-a',c).replayed,true);
  assert.throws(()=>postReferenceJournal(db,'tenant-a',{...c,netMinor:200,totalMinor:200}),/conflict/);
  assert.deepEqual(readReferenceJournal(db,'tenant-b',c.id),[]);
  assert.equal(postReferenceJournal(db,'tenant-b',c).replayed,false);
  assert.equal(readReferenceJournal(db,'tenant-a',c.id).length,2);
});
for(const [label,change] of Object.entries({tax:{taxMinor:150},discount:{discountMinor:1},stock:{updateStock:true},credit:{isReturn:true},currency:{currency:'USD'},float:{netMinor:1.01,totalMinor:1.01},negative:{netMinor:-10,totalMinor:-10},unbalanced:{totalMinor:1},unknown:{extra:1},missing:{taxMinor:undefined}})) test('reject unsupported '+label,()=>{
  assert.throws(()=>postReferenceJournal(db,'tenant-a',{...command(fixture.cases[0],label),...change}));
  assert.deepEqual(readReferenceJournal(db,'tenant-a',label),[]);
});
test('sealed rows reject direct modification, deletion, extra line',()=>{
  assert.throws(()=>db.run("UPDATE journal SET sealed=0 WHERE tenant='tenant-a' AND id='doc1'"));
  assert.throws(()=>db.run("DELETE FROM journal_line WHERE tenant='tenant-a' AND id='doc1'"));
  assert.throws(()=>db.run("UPDATE journal_line SET debit=1 WHERE tenant='tenant-a' AND id='doc1' AND n=1"));
  assert.throws(()=>db.run("INSERT INTO journal_line VALUES ('tenant-a','doc1',3,'Income',0,1)"));
  assert.throws(()=>db.run("DELETE FROM journal WHERE tenant='tenant-a' AND id='doc1'"));
  assert.throws(()=>db.run("INSERT OR REPLACE INTO journal VALUES ('tenant-a','doc1','{}',0)"));
});
test('DB independently rejects unbalanced sealed journal and rolls back',()=>{
  assert.throws(()=>db.transaction(()=>{
    db.run("INSERT INTO journal VALUES ('tenant-a','invalid','{}',0)");
    db.run("INSERT INTO journal_line VALUES ('tenant-a','invalid',1,'Receivable',100,0)");
    db.run("INSERT INTO journal_line VALUES ('tenant-a','invalid',2,'Income',0,99)");
    db.run("UPDATE journal SET sealed=1 WHERE tenant='tenant-a' AND id='invalid'");
  }),/invalid sealing/);
  assert.deepEqual(db.rows("SELECT id FROM journal WHERE id='invalid'"),[]);
});
test('storage reopens without lost or duplicate data',()=>{
  const filename=join(mkdtempSync(join(tmpdir(),'next-portable-test-')),'ledger.sqlite');
  const a=nodeStore(filename);initialize(a);
  const c=command(fixture.cases[0]);postReferenceJournal(a,'tenant-a',c);a.close();
  const b=nodeStore(filename);initialize(b);
  assert.equal(postReferenceJournal(b,'tenant-a',c).replayed,true);
  assert.equal(readReferenceJournal(b,'tenant-a',c.id).length,2);b.close();
});