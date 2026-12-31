import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReceipt,invoiceOutstanding,postReferenceReturn,referenceReturnBalance} from '../src/reference-posting.mjs';
const native=JSON.parse(readFileSync(new URL('./native-return-reference.json',import.meta.url)));
const auth={tenant:'synthetic-return',capabilities:['invoice:post','payment:post','invoice:read','return:post'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,accounts:{receivable:'Debtors - NVT',payable:'Creditors - NVT',cash:'Cash - NVT',revenue:'Sales - NVT',expense:'Cost of Goods Sold - NVT',outputTax:'NEXT Fixture Output VAT - NVT',inputTax:'NEXT Fixture Input VAT - NVT',inventory:'Stock In Hand - NVT'},items:{SERVICE:{wholeUnit:true,stock:false},STOCK:{wholeUnit:true,stock:true,warehouse:'Stores'}}};
const db=nodeStore();initializePosting(db);
for(const c of [
 {id:'ACC-SINV-2026-00003',kind:'Sales Invoice',item:'SERVICE',quantity:'2',unitPrice:'500.00',discount:'100'},
 {id:'ACC-PINV-2026-00003',kind:'Purchase Invoice',item:'STOCK',quantity:'10',unitPrice:'50.00',discount:'0'},
 {id:'ACC-SINV-2026-00004',kind:'Sales Invoice',item:'STOCK',quantity:'3',unitPrice:'100.00',discount:'0'}
])postReferenceInvoice(db,auth,{...c,date:'2026-12-31'});
postReferenceReceipt(db,auth,{id:'ACC-PAY-2026-00001',date:'2026-12-31',invoice:'ACC-SINV-2026-00003',amountMinor:30000});
const sorted=x=>[...x].sort((a,b)=>a.account.localeCompare(b.account));
const minor=x=>Math.round(x*100);
for(const c of native.cases)test('actual native parity linked return '+c.id,()=>{
 const r=postReferenceReturn(db,auth,{id:c.id,original:c.original,quantity:String(c.qty),date:'2026-12-31'});
 assert.equal(r.calculation.netMinor,minor(c.net));assert.equal(r.calculation.taxMinor,minor(c.tax));assert.equal(r.calculation.totalMinor,minor(c.total));assert.equal(r.calculation.discountMinor,minor(c.discount));
 assert.deepEqual(sorted(r.gl),sorted(c.ledger.map(l=>({account:l.account,debit:minor(l.debit),credit:minor(l.credit)}))));
 assert.equal(referenceReturnBalance(db,auth,c.id),minor(c.ple[0].amount));assert.equal(r.ple.invoice,c.ple[0].against_voucher_no);
 assert.equal(invoiceOutstanding(db,auth,c.original),minor(c.remaining));
 if(c.stock){const s=c.stock_ledger[0];assert.equal(r.stock.quantity,s.actual_qty);assert.equal(r.stock.balanceQty,s.qty_after_transaction);assert.equal(r.stock.balanceValueMinor,minor(s.stock_value));assert.equal(r.stock.valueDiffMinor,minor(s.stock_value_difference));}else assert.equal(r.stock,null);
});
test('replay same note leaves stock and credit balance unchanged',()=>{
 const c=native.cases[0];const r=postReferenceReturn(db,auth,{id:c.id,original:c.original,quantity:String(c.qty),date:'2026-12-31'});
 assert.equal(r.replayed,true);assert.equal(referenceReturnBalance(db,auth,c.id),-11500);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_return WHERE tenant=?',auth.tenant)[0].n,3);
});
test('native excessive return rejected and no additional ledger',()=>{
 assert.throws(()=>postReferenceReturn(db,auth,{id:'too-big',original:'ACC-SINV-2026-00004',quantity:'3',date:'2026-12-31'}),/exceeds original quantity/);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_return WHERE tenant=?',auth.tenant)[0].n,3);
});
test('second discounted return is gated until native contract and no automatic netting',()=>{
 assert.throws(()=>postReferenceReturn(db,auth,{id:'second-discount',original:'ACC-SINV-2026-00003',quantity:'1',date:'2026-12-31'}),/Repeated discounted/);
 assert.equal(invoiceOutstanding(db,auth,'ACC-SINV-2026-00003'),73500);
 assert.equal(referenceReturnBalance(db,auth,'ACC-SINV-2026-00006'),-46000);
});
test('unlinked return, cross tenant, changed price policy and missing role denied',()=>{
 assert.throws(()=>postReferenceReturn(db,auth,{id:'unknown',original:'missing',quantity:'1',date:'2026-12-31'}));
 assert.throws(()=>postReferenceReturn(db,{...auth,tenant:'other'},{id:'wrong',original:'ACC-SINV-2026-00004',quantity:'1',date:'2026-12-31'}));
 assert.throws(()=>postReferenceReturn(db,{...auth,taxRateBps:0},{id:'wrong-rate',original:'ACC-SINV-2026-00004',quantity:'1',date:'2026-12-31'}));
 assert.throws(()=>postReferenceReturn(db,{...auth,capabilities:[]},{id:'denied',original:'ACC-SINV-2026-00004',quantity:'1',date:'2026-12-31'}));
});

test('injected return-link failure reverses all intermediate ledger changes',()=>{
 const x=nodeStore();initializePosting(x);
 postReferenceInvoice(x,auth,{id:'stock-purchase',kind:'Purchase Invoice',item:'STOCK',quantity:'10',unitPrice:'50',discount:'0',date:'2026-12-31'});
 postReferenceInvoice(x,auth,{id:'stock-sale',kind:'Sales Invoice',item:'STOCK',quantity:'3',unitPrice:'100',discount:'0',date:'2026-12-31'});
 const wrapper={...x,run(sql,...args){if(sql.startsWith('INSERT INTO p_return'))throw new Error('Injected return-link failure');return x.run(sql,...args);}};
 assert.throws(()=>postReferenceReturn(wrapper,auth,{id:'return',original:'stock-sale',quantity:'1',date:'2026-12-31'}),/Injected/);
 for(const table of ['p_doc','p_gl','p_ple','p_stock','p_return'])assert.equal(x.rows('SELECT COUNT(*) AS n FROM '+table+' WHERE tenant=? AND id=?',auth.tenant,'return')[0].n,0);
 const r=postReferenceReturn(x,auth,{id:'return',original:'stock-sale',quantity:'1',date:'2026-12-31'});
 assert.equal(r.stock.balanceQty,8);assert.equal(invoiceOutstanding(x,auth,'stock-sale'),34500);
});