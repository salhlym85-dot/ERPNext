import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReturn,referenceReturnBalance} from '../src/reference-posting.mjs';
import {multilineAuth,nativeMultilineCommand} from './native-multiline-proof.mjs';
import {nativeMultilineReturnProof,nativeNoteCommand} from './native-multiline-return-proof.mjs';
const originals=JSON.parse(readFileSync(new URL('./native-multiline-posted-reference.json',import.meta.url)));
const fixture=JSON.parse(readFileSync(new URL('./native-multiline-return-reference.json',import.meta.url)));
const a={...multilineAuth,tenant:'synthetic-native-multiline-return'};
function seed(db){initializePosting(db);for(const id of fixture.originals)postReferenceInvoice(db,a,nativeMultilineCommand(originals.cases.find(c=>c.id===id)));}
function snap(db){return Object.fromEntries(['p_doc','p_gl','p_ple','p_stock','p_fifo','p_return','p_return_line'].map(t=>[t,db.rows('SELECT * FROM '+t+' ORDER BY tenant,id')]));}
test('actual native linked multi-line returns: commercial value, separate PLE, FIFO purchase fallback and original sales cost',()=>{
 const dir=mkdtempSync(join(tmpdir(),'next-linked-note-')),path=join(dir,'db.sqlite');let db=nodeStore(path);
 try{const proof=nativeMultilineReturnProof(db,originals,fixture,a);assert.equal(proof.notes,3);assert.equal(proof.links,5);assert.equal(proof.documents,7);
  db.close();db=nodeStore(path);assert.deepEqual(nativeMultilineReturnProof(db,originals,fixture,a),proof);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('fractional micro-unit quantities, duplicate refs, invalid indexes and altered original policy rejected atomically',()=>{
 const db=nodeStore();seed(db);
 const n=nativeNoteCommand(fixture.notes[1]),before=snap(db);
 for(const [command,pattern] of [
  [{...n,lines:[{originalLineIndex:1,quantity:'0.5'}]},/Unsupported return quantity/],
  [{...n,lines:[{originalLineIndex:3,quantity:'0.0000001'}]},/Invalid return quantity/],
  [{...n,lines:[{originalLineIndex:99,quantity:'1'}]},/Original line policy differs/],
  [{...n,lines:[{originalLineIndex:1,quantity:'1'},{originalLineIndex:1,quantity:'1'}]},/Duplicate original line/],
  [{...n,lines:[{originalLineIndex:1,quantity:'99'}]},/Return exceeds original line quantity/],
  [{...n,lines:[{originalLineIndex:1,quantity:'2',unitPrice:'0.01'}]},/Invalid original line reference/]
 ]){assert.throws(()=>postReferenceReturn(db,a,command),pattern);assert.deepEqual(snap(db),before);}
 assert.throws(()=>postReferenceReturn(db,{...a,tenant:'other'},n),/Invalid original invoice/);
 assert.throws(()=>postReferenceReturn(db,{...a,items:{...a.items,'STOCK-A':{...a.items['STOCK-A'],warehouse:'Other'}}},n),/Original line policy differs/);
 assert.deepEqual(snap(db),before);db.close();
});
test('cumulative original-row quantity cap and discounted repeated return guard preserve prior returns',()=>{
 const db=nodeStore();seed(db);
 const n=nativeNoteCommand(fixture.notes[0]);postReferenceReturn(db,a,n);
 const before=snap(db);
 const q=originals.cases.find(c=>c.id===n.original).input.lines[0][1];
 assert.throws(()=>postReferenceReturn(db,a,{...n,id:'excess-after-return',lines:[{originalLineIndex:0,quantity:String(q)}]}),/Return exceeds original line quantity/);
 const sale=nativeNoteCommand(fixture.notes[1]);postReferenceReturn(db,a,sale);
 const prior=snap(db);
 assert.throws(()=>postReferenceReturn(db,a,{...sale,id:'discounted-repeat',lines:[{originalLineIndex:1,quantity:'1'}]}),/Repeated discounted return/);
 assert.notDeepEqual(prior,before);assert.deepEqual(snap(db),prior);
 assert.equal(referenceReturnBalance(db,a,sale.id),-26068);
 db.close();
});
test('missing or tampered per-line cap and injected posting error roll back full note',()=>{
 const db=nodeStore();seed(db);
 const n=nativeNoteCommand(fixture.notes[1]),before=snap(db);
 const missing={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_return_line'))return;return db.run(sql,...args);}};
 assert.throws(()=>postReferenceReturn(missing,a,n),/Invalid journal seal/);assert.deepEqual(snap(db),before);
 const tamper={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_return_line'))args[3]++;return db.run(sql,...args);}};
 assert.throws(()=>postReferenceReturn(tamper,a,n),/Invalid journal seal/);assert.deepEqual(snap(db),before);
 const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_fifo'))throw Error('forced FIFO failure');return db.run(sql,...args);}};
 assert.throws(()=>postReferenceReturn(broken,a,n),/forced FIFO failure/);assert.deepEqual(snap(db),before);
 postReferenceReturn(db,a,n);
 assert.throws(()=>db.run('UPDATE p_return_line SET qty_micros=1 WHERE tenant=? AND id=?',a.tenant,n.id),/Immutable ledger/);
 assert.throws(()=>db.run('DELETE FROM p_return_line WHERE tenant=? AND id=?',a.tenant,n.id),/Immutable ledger/);
 assert.throws(()=>db.run('INSERT INTO p_return_line VALUES(?,?,?,?)',a.tenant,n.id,4,1000000),/Frozen document/);
 db.close();
});
