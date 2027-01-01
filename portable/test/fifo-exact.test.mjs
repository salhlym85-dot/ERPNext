import test from 'node:test';
import assert from 'node:assert/strict';
import {stepFifo} from '../src/fifo-valuation.mjs';
import {stepFifoExact,fifoExactLayer,fifoExactTotals,cumulativeMinor} from '../src/fifo-exact.mjs';
test('rational FIFO preserves all cents across every split and remains compact',()=>{
 for(let q=2;q<50;q++)for(let n=q+1;n<q*4;n++){
  let r=stepFifoExact([],{quantity:q,receiptValueMinor:n});assert.equal(r.balanceValueMinor,n);assert.equal(r.layers.length,1);
  let paid=0;for(let i=0;i<q;i++){const a=stepFifoExact(r.layers,{quantity:-1});paid-=a.valueDiffMinor;assert.equal(paid,cumulativeMinor(n,q,i+1));r=a;}
  assert.equal(paid,n);assert.deepEqual(r.layers,[]);
 }
 const a=stepFifoExact([],{quantity:99999999,receiptValueMinor:345678901});assert.equal(a.layers.length,1);assert.equal(fifoExactTotals(a.layers).value,345678901);
});
test('integer histories exactly identical to reference native FIFO and return matching',()=>{
 let old=[],fresh=[];for(const v of [{quantity:3,receiptRateMinor:100},{quantity:2,receiptRateMinor:300},{quantity:-1,purchaseReturnRateMinor:300},{quantity:4,receiptRateMinor:100},{quantity:-5}]){
  const n=stepFifo(old,v),e=stepFifoExact(fresh,{quantity:v.quantity,...(v.quantity>0?{receiptValueMinor:v.quantity*v.receiptRateMinor}:{purchaseReturnRateMinor:v.purchaseReturnRateMinor})});
  assert.deepEqual(e,n);old=n.layers;fresh=e.layers;
 }
});
test('exact value transfer and future multiple issues do not round away cost',()=>{
 const a=stepFifoExact([],{quantity:3,receiptValueMinor:100});const out=stepFifoExact(a.layers,{quantity:-2});assert.equal(out.valueDiffMinor,-67);
 let into=stepFifoExact([[1,15]],{quantity:2,receiptValueMinor:67});assert.equal(into.balanceValueMinor,82);
 const one=stepFifoExact(into.layers,{quantity:-2});const last=stepFifoExact(one.layers,{quantity:-1});assert.equal(one.valueDiffMinor+last.valueDiffMinor,-82);
 assert.throws(()=>fifoExactLayer([2,99,3,100,1]),/Invalid rational/);
 const tiny=stepFifoExact([],{quantity:2,receiptValueMinor:1});assert.equal(tiny.balanceValueMinor,1);assert.equal(stepFifoExact(tiny.layers,{quantity:-2}).valueDiffMinor,-1);assert.throws(()=>stepFifoExact([],{quantity:2,receiptValueMinor:-1}),/nonnegative/);
});
