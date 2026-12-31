import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReceipt,invoiceOutstanding} from '../src/reference-posting.mjs';
const native=JSON.parse(readFileSync(new URL('./native-financial-reference.json',import.meta.url)));
const auth={tenant:'synthetic-posting',capabilities:['invoice:post','payment:post','invoice:read'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,accounts:{receivable:'Debtors - NVT',payable:'Creditors - NVT',cash:'Cash - NVT',revenue:'Sales - NVT',expense:'Cost of Goods Sold - NVT',outputTax:'NEXT Fixture Output VAT - NVT',inputTax:'NEXT Fixture Input VAT - NVT',inventory:'Stock In Hand - NVT'},items:{SERVICE:{wholeUnit:true,stock:false},STOCK:{wholeUnit:true,stock:true,warehouse:'Stores'}}};
const db=nodeStore();initializePosting(db);
const cases=[
 {id:'ACC-SINV-2026-00002',kind:'Sales Invoice',item:'SERVICE',quantity:'1',unitPrice:'85000.00',discount:'0'},
 {id:'ACC-PINV-2026-00002',kind:'Purchase Invoice',item:'SERVICE',quantity:'1',unitPrice:'1000.00',discount:'0'},
 {id:'ACC-SINV-2026-00003',kind:'Sales Invoice',item:'SERVICE',quantity:'2',unitPrice:'500.00',discount:'100'},
 {id:'ACC-PINV-2026-00003',kind:'Purchase Invoice',item:'STOCK',quantity:'10',unitPrice:'50.00',discount:'0'},
 {id:'ACC-SINV-2026-00004',kind:'Sales Invoice',item:'STOCK',quantity:'3',unitPrice:'100.00',discount:'0'}
].map(x=>({...x,date:'2026-12-31'}));
const sorted=rows=>[...rows].sort((a,b)=>a.account.localeCompare(b.account));
for(const c of cases)test('actual portable transaction matches native '+c.id,()=>{
 const expected=native.documents.find(d=>d.id===c.id),r=postReferenceInvoice(db,auth,c);
 assert.equal(r.calculation.netMinor,expected.netMinor);assert.equal(r.calculation.taxMinor,expected.taxMinor);assert.equal(r.calculation.totalMinor,expected.totalMinor);
 const nativeGL=native.ledger.filter(l=>l.id===c.id).map(({account,debit,credit})=>({account,debit,credit}));
 assert.deepEqual(sorted(r.gl),sorted(nativeGL));
 if(r.stock){const s=native.stock.find(x=>x.id===c.id);assert.equal(r.stock.balanceQty,s.balanceQty);assert.equal(r.stock.balanceValueMinor,s.valueMinor);assert.equal(r.stock.valueDiffMinor,s.valueDiffMinor);assert.equal(r.stock.rateMinor,s.rateMinor);}
 assert.equal(invoiceOutstanding(db,auth,c.id),expected.totalMinor);
});
const receipt={id:'ACC-PAY-2026-00001',invoice:'ACC-SINV-2026-00003',date:'2026-12-31',amountMinor:30000};
test('actual partial receipt matches original GL and remaining receivable',()=>{
 const x=postReferenceReceipt(db,auth,receipt);const expected=native.ledger.filter(l=>l.id===receipt.id).map(({account,debit,credit})=>({account,debit,credit}));
 assert.deepEqual(sorted(x.gl),sorted(expected));assert.equal(invoiceOutstanding(db,auth,receipt.invoice),73500);
});
test('exact repeated invoice and receipt do not duplicate posting',()=>{
 assert.equal(postReferenceInvoice(db,auth,cases[4]).replayed,true);assert.equal(postReferenceReceipt(db,auth,receipt).replayed,true);
 assert.equal(db.rows("SELECT COUNT(*) n FROM p_doc WHERE tenant=?",auth.tenant)[0].n,6);
 assert.equal(invoiceOutstanding(db,auth,receipt.invoice),73500);
 assert.equal(db.rows("SELECT COUNT(*) n FROM p_stock WHERE tenant=?",auth.tenant)[0].n,2);
});
test('failed stock sale or overpayment leaves all ledgers intact',()=>{
 assert.throws(()=>postReferenceInvoice(db,auth,{...cases[4],id:'excess',quantity:'8'}),/Insufficient/);
 assert.throws(()=>postReferenceReceipt(db,auth,{...receipt,id:'over',amountMinor:73501}),/exceeds/);
 assert.equal(db.rows("SELECT COUNT(*) n FROM p_doc WHERE tenant=?",auth.tenant)[0].n,6);
});
test('different ID with mixed valuation refused rather than guessed',()=>assert.throws(()=>postReferenceInvoice(db,auth,{...cases[3],id:'mixed-cost',unitPrice:'51.00'}),/Mixed-cost/));
test('period, permission and tenant isolation enforced',()=>{
 assert.throws(()=>postReferenceInvoice(db,{...auth,capabilities:[]},{...cases[0],id:'denied'}),/Permission/);
 assert.throws(()=>postReferenceInvoice(db,auth,{...cases[0],id:'closed',date:'2027-01-01'}),/closed/);
 assert.throws(()=>invoiceOutstanding(db,{...auth,tenant:'other'},cases[0].id),/Unknown/);
});
test('persisted source immutable and duplicate document with changed amount rejected',()=>{
 assert.throws(()=>postReferenceInvoice(db,auth,{...cases[0],unitPrice:'85001'}),/conflict/);
 assert.throws(()=>db.run("UPDATE p_gl SET debit=0 WHERE tenant=? AND id=?",auth.tenant,cases[0].id));
 assert.throws(()=>db.run("DELETE FROM p_doc WHERE tenant=? AND id=?",auth.tenant,cases[0].id));
 assert.throws(()=>db.run("INSERT OR REPLACE INTO p_doc VALUES(?,?,?,?,?,?,0)",auth.tenant,cases[0].id,'Sales Invoice','2026-12-31','{}','{}'));
});

test('injected storage failure after GL/PLE writes rolls everything back',()=>{
 const target=nodeStore();initializePosting(target);
 const wrapper={...target,run(sql,...args){if(sql.startsWith("INSERT INTO p_stock"))throw new Error("Injected stock write failure");return target.run(sql,...args);}};
 assert.throws(()=>postReferenceInvoice(wrapper,auth,cases[3]),/Injected/);
 for(const t of ['p_doc','p_gl','p_ple','p_stock'])assert.equal(target.rows('SELECT COUNT(*) n FROM '+t)[0].n,0);
 assert.equal(postReferenceInvoice(target,auth,cases[3]).replayed,false);
});