import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceSupplierPayment,postReferenceReceipt,invoiceOutstanding} from '../src/reference-posting.mjs';
const date='2026-12-31',a={tenant:'supplier-payment-proof',capabilities:['invoice:post','invoice:read','payment:post'],currency:'SAR',openFrom:'2026-01-01',openTo:date,taxRateBps:1500,accounts:{receivable:'Debtors',payable:'Creditors',cash:'Cash',revenue:'Income',expense:'Expense',outputTax:'OutputVAT',inputTax:'InputVAT',inventory:'Stock'},items:{S:{wholeUnit:false,stock:false}}};
test('native source contract: Pay debits payable, credits cash, PLE credit minus debit; exact partial and full payment',()=>{
 const db=nodeStore();try{
  initializePosting(db);
  postReferenceInvoice(db,a,{id:'PI',kind:'Purchase Invoice',date,lines:[{item:'S',quantity:'2',unitPrice:'100'}],discount:'0',included:false});
  const p={id:'PV1',invoice:'PI',date,amountMinor:12550};
  const result=postReferenceSupplierPayment(db,a,p);
  assert.deepEqual(result.gl,[{account:'Creditors',debit:12550,credit:0},{account:'Cash',debit:0,credit:12550}]);
  assert.deepEqual(result.ple,{invoice:'PI',account:'Creditors',amountMinor:-12550});assert.equal(invoiceOutstanding(db,a,'PI'),10450);
  assert.equal(postReferenceSupplierPayment(db,a,p).replayed,true);
  assert.throws(()=>postReferenceSupplierPayment(db,a,{...p,amountMinor:1}),/Document ID conflict/);
  assert.throws(()=>postReferenceSupplierPayment(db,a,{...p,id:'PV2',amountMinor:10451}),/exceeds outstanding/);
  assert.throws(()=>postReferenceReceipt(db,a,{...p,id:'RC1'}),/Unknown or future receivable/);
  assert.throws(()=>postReferenceSupplierPayment(db,{...a,tenant:'unknown'},{...p,id:'PV3'}),/Unknown or future payable/);
  assert.throws(()=>postReferenceSupplierPayment(db,{...a,capabilities:[]},{...p,id:'PV4'}),/Permission denied/);
  postReferenceSupplierPayment(db,a,{...p,id:'PV2',amountMinor:10450});
  assert.equal(invoiceOutstanding(db,a,'PI'),0);
  assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,3);
  assert.equal(db.rows('SELECT SUM(debit-credit) net FROM p_gl')[0].net,0);
 }finally{db.close();}
});
