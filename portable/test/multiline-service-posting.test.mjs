import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReceipt,invoiceOutstanding,postReferenceReturn} from '../src/reference-posting.mjs';
const fixture=JSON.parse(readFileSync(new URL('./native-calculation-draft-reference.json',import.meta.url)));
const minor=v=>Math.round(Number(v)*100);
const auth={tenant:'synthetic-multiline-service',capabilities:['invoice:post','invoice:read','payment:post','return:post'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,accounts:{receivable:'Debtors',payable:'Creditors',cash:'Cash',revenue:'Sales',expense:'Expenses',outputTax:'Output VAT',inputTax:'Input VAT',inventory:'Inventory'},items:{HOURS:{wholeUnit:false,stock:false},WHOLE:{wholeUnit:true,stock:false},STOCK:{wholeUnit:true,stock:true,warehouse:'Stores'}}};
const common={kind:'Sales Invoice',date:'2026-12-31',discount:'0'};
const make=(ref,kind='Sales Invoice')=>({...common,kind,id:ref.input.label+'-'+kind.replace(' ','-'),lines:ref.input.lines.map(([quantity,unitPrice])=>({item:ref.input.uom==='Nos'?'WHOLE':'HOURS',quantity,unitPrice})),discount:String(ref.input.discount),included:ref.input.included});
const counts=db=>Object.fromEntries(['p_doc','p_gl','p_ple','p_stock','p_fifo','p_return'].map(t=>[t,db.rows('SELECT COUNT(*) n FROM '+t)[0].n]));
for(const ref of fixture.filter(r=>!r.error))for(const kind of ['Sales Invoice','Purchase Invoice'])test('native draft calculation + bounded atomic service posting '+kind+' '+ref.input.label,()=>{
 const db=nodeStore();try{
  initializePosting(db);const cmd=make(ref,kind),r=postReferenceInvoice(db,auth,cmd),sales=kind==='Sales Invoice';
  assert.deepEqual(r.calculation.lines,ref.items.map(i=>({amountMinor:minor(i.amount),netMinor:minor(i.net_amount),netRateMinor:minor(i.net_rate),unitMinor:minor(i.rate)})));
  assert.deepEqual([r.calculation.netMinor,r.calculation.taxMinor,r.calculation.totalMinor],[minor(ref.net_total),minor(ref.tax),minor(ref.grand)]);
  const expected=sales?[{account:'Debtors',debit:minor(ref.grand),credit:0},{account:'Sales',debit:0,credit:minor(ref.net_total)},{account:'Output VAT',debit:0,credit:minor(ref.tax)}]:[{account:'Expenses',debit:minor(ref.net_total),credit:0},{account:'Creditors',debit:0,credit:minor(ref.grand)},{account:'Input VAT',debit:minor(ref.tax),credit:0}];
  assert.deepEqual(r.gl,expected);assert.equal(invoiceOutstanding(db,auth,cmd.id),minor(ref.grand));
  assert.equal(postReferenceInvoice(db,auth,cmd).replayed,true);assert.deepEqual(counts(db),{p_doc:1,p_gl:3,p_ple:1,p_stock:0,p_fifo:0,p_return:0});
 }finally{db.close();}
});
test('mixed unit policy, tampering, receipt/return boundary and rollback',()=>{
 const db=nodeStore();try{
  initializePosting(db);const cmd={...common,id:'mixed',lines:[{item:'HOURS',quantity:'2.5',unitPrice:'10.50'},{item:'WHOLE',quantity:'2',unitPrice:'5.00'}]};
  for(const row of [{item:'WHOLE',quantity:'1.5',unitPrice:'5'},{item:'STOCK',quantity:'1',unitPrice:'5'},{item:'UNKNOWN',quantity:'1',unitPrice:'5'},{item:'HOURS',quantity:'1',unitPrice:'5',wholeUnit:false}]){
   assert.throws(()=>postReferenceInvoice(db,auth,{...cmd,lines:[cmd.lines[0],row]}));
  }
  assert.deepEqual(counts(db),{p_doc:0,p_gl:0,p_ple:0,p_stock:0,p_fifo:0,p_return:0});
  const failure={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_ple'))throw Error('forced ledger failure');return db.run(sql,...args);}};
  assert.throws(()=>postReferenceInvoice(failure,auth,cmd),/forced ledger failure/);
  assert.equal(counts(db).p_doc,0);assert.equal(counts(db).p_gl,0);
  const r=postReferenceInvoice(db,auth,cmd);assert.equal(r.calculation.netMinor,3625);assert.equal(r.calculation.taxMinor,544);
  assert.throws(()=>postReferenceInvoice(db,auth,{...cmd,lines:[cmd.lines[0]]}),/conflict/);
  assert.throws(()=>postReferenceInvoice(db,{...auth,capabilities:[]},cmd),/Permission/);
  postReferenceReceipt(db,auth,{id:'pay',date:cmd.date,invoice:'mixed',amountMinor:1000});
  assert.equal(invoiceOutstanding(db,auth,'mixed'),3169);
  assert.throws(()=>postReferenceReturn(db,auth,{id:'credit',date:cmd.date,original:'mixed',quantity:'1'}),/Unsupported original quantity/);
  assert.equal(counts(db).p_doc,2);
 }finally{db.close();}
});
test('persistent multi-line snapshot survives restart exactly; no duplicate GL',()=>{
 const dir=mkdtempSync(join(tmpdir(),'next-service-lines-')),path=join(dir,'posting.sqlite');let db;
 try{db=nodeStore(path);initializePosting(db);const cmd=make(fixture[1]);const a=postReferenceInvoice(db,auth,cmd);db.close();db=nodeStore(path);initializePosting(db);
 assert.deepEqual(postReferenceInvoice(db,auth,cmd),{...a,replayed:true});assert.deepEqual(counts(db),{p_doc:1,p_gl:3,p_ple:1,p_stock:0,p_fifo:0,p_return:0});
 assert.throws(()=>db.run("UPDATE p_doc SET result='{}' WHERE tenant=? AND id=?",auth.tenant,cmd.id));
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
