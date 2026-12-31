import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReceipt,invoiceOutstanding} from '../src/reference-posting.mjs';
import {nativeMultilineProof,multilineAuth,nativeMultilineCommand} from './native-multiline-proof.mjs';
const fixture=JSON.parse(readFileSync(new URL('./native-multiline-posted-reference.json',import.meta.url)));
const tally=db=>Object.fromEntries(['p_doc','p_gl','p_ple','p_stock','p_fifo'].map(t=>[t,db.rows('SELECT COUNT(*) n FROM '+t)[0].n]));
test('actual native 7 submitted multi-line documents: exact line totals, GL, PLE, 15 stock movements and queues, restart',()=>{
 const dir=mkdtempSync(join(tmpdir(),'next-native-multi-')),path=join(dir,'db.sqlite');let db;
 try{db=nodeStore(path);const proof=nativeMultilineProof(db,fixture);assert.deepEqual(proof,{state:'PASS',documents:7,gl:28,ple:7,stock:15,queues:15});db.close();db=nodeStore(path);assert.deepEqual(nativeMultilineProof(db,fixture),proof);}
 finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('second stock row/queue failure, snapshot tampering and late insufficient stock all atomic',()=>{
 const db=nodeStore();try{
  initializePosting(db);const buy=nativeMultilineCommand(fixture.cases[2]),sale=nativeMultilineCommand(fixture.cases[3]);
  const empty=tally(db);
  let count=0;
  const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_stock')&&++count===2)throw Error('forced second SLE failure');return db.run(sql,...args);}};
  assert.throws(()=>postReferenceInvoice(broken,multilineAuth,buy),/forced second SLE failure/);assert.deepEqual(tally(db),empty);
  let fifoCount=0;const lostQueue={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_fifo')&&++fifoCount===2)return;return db.run(sql,...args);}};
  assert.throws(()=>postReferenceInvoice(lostQueue,multilineAuth,buy),/Invalid journal seal/);assert.deepEqual(tally(db),empty);
  const changed={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_stock')&&args[11]===1)args[8]++;return db.run(sql,...args);}};
  assert.throws(()=>postReferenceInvoice(changed,multilineAuth,buy),/Invalid journal seal/);assert.deepEqual(tally(db),empty);
  postReferenceInvoice(db,multilineAuth,buy);const prior=tally(db);
  const excessive={...sale,lines:sale.lines.map((r,i)=>i===4?{...r,quantity:'99'}:r)};
  assert.throws(()=>postReferenceInvoice(db,multilineAuth,excessive),/Insufficient FIFO/);assert.deepEqual(tally(db),prior);
  const unauthorized={...sale,lines:sale.lines.map((r,i)=>i===2?{...r,warehouse:'Finished-Goods'}:r)};
  assert.throws(()=>postReferenceInvoice(db,multilineAuth,unauthorized),/Unauthorized warehouse/);assert.deepEqual(tally(db),prior);
  assert.throws(()=>postReferenceInvoice(db,{...multilineAuth,tenant:'other'},sale),/Insufficient FIFO/);assert.deepEqual(tally(db),prior);
  const posted=postReferenceInvoice(db,multilineAuth,sale);assert.equal(posted.gl.find(g=>g.account===multilineAuth.accounts.expense).debit,51500);
  postReferenceReceipt(db,multilineAuth,{id:'pay-mixed-sale',date:sale.date,invoice:sale.id,amountMinor:5000});assert.equal(invoiceOutstanding(db,multilineAuth,sale.id),123044);
  assert.throws(()=>db.run("UPDATE p_stock SET value_diff=1 WHERE tenant=? AND id=?",multilineAuth.tenant,sale.id),/Immutable/);
  assert.throws(()=>db.run("UPDATE p_fifo SET queue='[]' WHERE tenant=? AND id=?",multilineAuth.tenant,sale.id),/Immutable/);
 }finally{db.close();}
});
test('stock purchase discount, tax-inclusive purchase and unknown valuation remain gated',()=>{
 const db=nodeStore();try{initializePosting(db);const cmd=nativeMultilineCommand(fixture.cases[2]);for(const change of [{discount:'1'},{included:true}])assert.throws(()=>postReferenceInvoice(db,multilineAuth,{...cmd,...change}),/requires native contract/);assert.deepEqual(tally(db),{p_doc:0,p_gl:0,p_ple:0,p_stock:0,p_fifo:0});}finally{db.close();}
});
