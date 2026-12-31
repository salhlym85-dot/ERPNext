import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {stepFifo} from '../src/fifo-valuation.mjs';
const oracle=fileURLToPath(new URL('./valuation-oracle.py',import.meta.url));
const source=fileURLToPath(new URL('../../erpnext/stock/valuation.py',import.meta.url));
test('2,000 native FIFO class movements: each exact quantity, value delta and queue',()=>{
 const cases=JSON.parse(execFileSync('python3',[oracle,source],{encoding:'utf8',maxBuffer:4*1024*1024}));
 assert.equal(cases.length,100);
 const counts={receipt:0,issue:0,saleReturn:0,purchaseReturn:0};
 let zeroReceipts=0,zeroClosing=0;
 for(const {events,expected} of cases){
  let layers=[];
  assert.equal(events.length,20);
  for(const [i,e] of events.entries()){
   counts[e.kind]++;
   if(e.kind==='receipt'&&e.rate===0)zeroReceipts++;
   // The supplied return rate belongs to the oracle fixture, not to an
   // independently verified ERP invoice/return or user-provided rate.
   const incoming=e.kind==='receipt'||e.kind==='saleReturn';
   const args=incoming?{quantity:e.qty,receiptRateMinor:e.rate}:e.kind==='purchaseReturn'?{quantity:-e.qty,purchaseReturnRateMinor:e.rate}:{quantity:-e.qty};
   const actual=stepFifo(layers,args),row=expected.rows[i];
   assert.deepEqual([actual.balanceQty,actual.balanceValueMinor,actual.valueDiffMinor,actual.layers],[row.qty,row.value,row.delta,row.layers],JSON.stringify(e));
   if(actual.balanceQty===0)zeroClosing++;
   layers=actual.layers;
  }
  assert.deepEqual(layers,expected.bins);
 }
 assert.equal(Object.values(counts).reduce((a,b)=>a+b,0),2000);
 assert.ok(Object.values(counts).every(n=>n>0)&&zeroReceipts>0&&zeroClosing>0);
});
test('exact zero-rate matching, fallback and insufficient quantity safeguards',()=>{
 const original=[[3,50],[2,0],[4,60]];
 assert.deepEqual(stepFifo(original,{quantity:-3,purchaseReturnRateMinor:0}).layers,[[2,50],[4,60]]);
 assert.deepEqual(original,[[3,50],[2,0],[4,60]]);
 assert.throws(()=>stepFifo(original,{quantity:-10,purchaseReturnRateMinor:0}),/Insufficient/);
 assert.throws(()=>stepFifo(original,{quantity:2,receiptRateMinor:1,purchaseReturnRateMinor:0}),/only valid/);
 assert.throws(()=>stepFifo(original,{quantity:-1,receiptRateMinor:1}),/only valid/);
 assert.throws(()=>stepFifo(original,{quantity:-1,purchaseReturnRateMinor:-1}),/bounds/);
 assert.throws(()=>stepFifo(original,{quantity:1e12+1,receiptRateMinor:0}),/Invalid FIFO movement/);
});
