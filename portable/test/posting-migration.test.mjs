import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReceipt,postReferenceReturn,invoiceOutstanding,referenceReturnBalance} from '../src/reference-posting.mjs';
const auth={tenant:'migration-test',capabilities:['invoice:post','payment:post','return:post','invoice:read'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,accounts:{receivable:'AR',payable:'AP',cash:'Cash',revenue:'Revenue',expense:'COGS',outputTax:'Output VAT',inputTax:'Input VAT',inventory:'Inventory'},items:{SERVICE:{wholeUnit:true,stock:false},STOCK:{wholeUnit:true,stock:true,warehouse:'W'}}};
const cmd=(id,kind,item,quantity,unitPrice)=>({id,kind,item,quantity,unitPrice,date:'2026-12-31',discount:'0'});
const buy=cmd('buy','Purchase Invoice','STOCK','10','50'),sale=cmd('sale','Sales Invoice','STOCK','3','100'),svc=cmd('svc','Sales Invoice','SERVICE','2','500');
const receipt={id:'pay',invoice:'svc',date:'2026-12-31',amountMinor:30000};
const ret={id:'note',original:'sale',date:'2026-12-31',quantity:'1'};
const seal=db=>db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_doc_seal'")[0].sql;
const marker=db=>db.rows("SELECT name FROM sqlite_master WHERE type='table' AND name='p_schema_version'").length;
const legacyGuard=s=>{const old=s.replace(/ OR \(SELECT COUNT\(\*\) FROM p_fifo WHERE tenant=OLD\.tenant AND id=OLD\.id\)<>CASE WHEN json_type\(OLD\.result,'\$\.stock\.fifo'\)='object' THEN 1 ELSE 0 END/,'');assert.notEqual(old,s);return old;};
function downgrade(db){const old=legacyGuard(seal(db));db.run('DROP TRIGGER p_doc_seal');db.run(old);db.run('DROP TABLE p_schema_version');return old;}
const snapshot=db=>Object.fromEntries(['p_doc','p_gl','p_ple','p_stock','p_return','p_fifo'].map(t=>[t,db.rows(`SELECT * FROM ${t} ORDER BY tenant,id`)]));
function seed(db){initializePosting(db);for(const c of [buy,sale,svc])postReferenceInvoice(db,auth,c);postReferenceReceipt(db,auth,receipt);postReferenceReturn(db,auth,ret);}

test('migrate previously unversioned posting database without changing original invoice, note, receipt or ledger',()=>{
 const dir=mkdtempSync(join(tmpdir(),'next-posting-migration-'));const path=join(dir,'posting.sqlite');let db=nodeStore(path);
 try{seed(db);const prior=snapshot(db),old=legacyGuard(seal(db));assert.equal(downgrade(db),old);db.run('DROP TABLE p_fifo');db.close();db=nodeStore(path);assert.equal(initializePosting(db),1);assert.deepEqual(snapshot(db),prior);assert.equal(invoiceOutstanding(db,auth,'svc'),85000);assert.equal(invoiceOutstanding(db,auth,'sale'),34500);assert.equal(referenceReturnBalance(db,auth,'note'),-11500);const current=seal(db);assert.notEqual(current,old);assert.match(current,/FROM p_fifo/);assert.equal(initializePosting(db),1);assert.deepEqual(snapshot(db),prior);db.close();db=nodeStore(path);assert.equal(initializePosting(db),1);assert.deepEqual(snapshot(db),prior);}finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('migration upgrades FIFO seal, refuses a missing snapshot even when older trigger would seal',()=>{
 const db=nodeStore();initializePosting(db);downgrade(db);initializePosting(db);
 const a={...auth,items:{STOCK:{...auth.items.STOCK,valuationMethod:'FIFO'}}};
 const wrapper={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_fifo'))return;return db.run(sql,...args);}};
 assert.throws(()=>postReferenceInvoice(wrapper,a,buy),/Invalid journal seal/);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,0);
 assert.equal(postReferenceInvoice(db,a,buy).stock.balanceValueMinor,50000);db.close();
});

test('legacy inconsistent ledger causes rollback before schema migration marker or seal changes',()=>{
 const db=nodeStore();seed(db);const old=downgrade(db);db.run('DROP TRIGGER p_gl_update');db.run("UPDATE p_gl SET account='Tampered' WHERE tenant=? AND id='svc' AND idx=0",auth.tenant);const bad=snapshot(db);
 assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(marker(db),0);assert.equal(seal(db),old);assert.deepEqual(snapshot(db),bad);assert.equal(db.rows("SELECT name FROM sqlite_master WHERE type='trigger' AND name='p_gl_update'").length,0);db.close();
});

test('legacy missing FIFO evidence fails closed, does not invent historic queue',()=>{
 const db=nodeStore();initializePosting(db);const a={...auth,items:{STOCK:{...auth.items.STOCK,valuationMethod:'FIFO'}}};postReferenceInvoice(db,a,buy);const old=downgrade(db);db.run('DROP TABLE p_fifo');assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(marker(db),0);assert.equal(seal(db),old);assert.equal(db.rows("SELECT name FROM sqlite_master WHERE type='table' AND name='p_fifo'").length,0);assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,1);db.close();
});

test('future version or changed current seal is rejected, without rewriting the schema',()=>{
 const db=nodeStore();initializePosting(db);const current=seal(db);db.run('UPDATE p_schema_version SET version=99 WHERE slot=1');assert.throws(()=>initializePosting(db),/Unsupported/);assert.equal(seal(db),current);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,99);db.run('UPDATE p_schema_version SET version=1 WHERE slot=1');db.run('DROP TRIGGER p_doc_seal');db.run(legacyGuard(current));assert.throws(()=>initializePosting(db),/seal definition mismatch/);assert.equal(seal(db),legacyGuard(current));db.close();
});
