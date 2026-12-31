import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReturn} from '../src/reference-posting.mjs';
import {stepFifo} from '../src/fifo-valuation.mjs';
const native=JSON.parse(readFileSync(new URL('./native-fifo-reference.json',import.meta.url)));
const auth={tenant:'synthetic-fifo',capabilities:['invoice:post','invoice:read','return:post'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,accounts:{receivable:'Debtors - NVT',payable:'Creditors - NVT',cash:'Cash - NVT',revenue:'Sales - NVT',expense:'Cost of Goods Sold - NVT',outputTax:'NEXT Fixture Output VAT - NVT',inputTax:'NEXT Fixture Input VAT - NVT',inventory:'Stock In Hand - NVT'},items:{STOCK:{wholeUnit:true,stock:true,warehouse:'Stores',valuationMethod:'FIFO'}}};
const db=nodeStore();initializePosting(db);
const common={date:'2026-12-31',item:'STOCK',discount:'0'};
const seed=[
 {id:'original-buy',kind:'Purchase Invoice',quantity:'10',unitPrice:'50'},
 {id:'original-sale',kind:'Sales Invoice',quantity:'3',unitPrice:'100'}
];
for(const c of seed)postReferenceInvoice(db,auth,{...common,...c});
const sorted=x=>[...x].sort((a,b)=>a.account.localeCompare(b.account)),minor=v=>Math.round(v*100);
for(const r of native)test('native FIFO mixed-cost posting '+r.id,()=>{
 const a=postReferenceInvoice(db,auth,{...common,id:r.id,kind:r.type,quantity:String(r.quantity),unitPrice:String(r.rate)});
 const s=r.stock[0],queue=JSON.parse(s.stock_queue).map(([q,rate])=>[q,minor(rate)]);
 assert.equal(a.calculation.netMinor,minor(r.net));assert.equal(a.calculation.taxMinor,minor(r.tax));assert.equal(a.calculation.totalMinor,minor(r.total));
 assert.deepEqual(sorted(a.gl),sorted(r.gl.map(l=>({account:l.account,debit:minor(l.debit),credit:minor(l.credit)}))));
 assert.deepEqual(a.stock.fifo.layers,queue);assert.equal(a.stock.balanceQty,s.qty_after_transaction);assert.equal(a.stock.balanceValueMinor,minor(s.stock_value));assert.equal(a.stock.valueDiffMinor,minor(s.stock_value_difference));
 const exactRate=Number((BigInt(a.stock.fifo.valuationNumerator)*10000000n+BigInt(a.stock.fifo.valuationDenominator)/2n)/BigInt(a.stock.fifo.valuationDenominator))/1e9;
 assert.equal(exactRate,s.valuation_rate);
 const saved=db.rows('SELECT queue,balance_qty,balance_value FROM p_fifo WHERE tenant=? AND id=?',auth.tenant,r.id)[0];
 assert.deepEqual(JSON.parse(saved.queue),queue);assert.equal(saved.balance_qty,s.qty_after_transaction);assert.equal(saved.balance_value,minor(s.stock_value));
});
test('FIFO proof: cost of eight units is 7x50 + 1x60 not moving average',()=>{const f=stepFifo([[7,5000],[5,6000]],{quantity:-8});assert.equal(f.valueDiffMinor,-41000);assert.deepEqual(f.layers,[[4,6000]]);});
test('Insufficient layers and FIFO returns not yet validated are blocked',()=>{assert.throws(()=>stepFifo([[1,5000]],{quantity:-2}),/Insufficient/);assert.throws(()=>postReferenceReturn(db,auth,{id:'r1',original:'ACC-SINV-2026-00005',quantity:'1',date:'2026-12-31'}),/FIFO return/);});
test('FIFO queue cannot be changed after document sealed',()=>assert.throws(()=>db.run("UPDATE p_fifo SET queue='[]' WHERE tenant=?",auth.tenant)));
test('replayed mixed-cost sale does not consume layers again',()=>{const r=native[1];assert.equal(postReferenceInvoice(db,auth,{...common,id:r.id,kind:r.type,quantity:String(r.quantity),unitPrice:String(r.rate)}).replayed,true);assert.equal(db.rows('SELECT COUNT(*) AS n FROM p_fifo WHERE tenant=?',auth.tenant)[0].n,4);});
