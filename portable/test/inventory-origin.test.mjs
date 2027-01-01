import test from 'node:test';
import assert from 'node:assert/strict';
import {stepFifoExact} from '../src/fifo-exact.mjs';
import {traceInventoryOrigin,planOriginAdjustment,billedReceiptRanges} from '../src/inventory-origin.mjs';
function builder(){const events=[],states=new Map();return {events,move(doc,lineIndex,item,warehouse,quantity,receiptValueMinor,extra={}){
 const k=item+'|'+warehouse,prior=states.get(k)??{seq:0,layers:[]},s=stepFifoExact(prior.layers,{quantity,...(quantity>0?{receiptValueMinor}:{}),...(extra.returnRate?{purchaseReturnRateMinor:extra.returnRate}: {})});
 const e={doc,lineIndex,item,warehouse,quantity,seq:prior.seq+1,date:'2026-12-31',layers:s.layers,balanceQty:s.balanceQty,balanceValueMinor:s.balanceValueMinor,...extra};states.set(k,e);events.push(e);return s;
 }};}
test('discount follows only original lot through FIFO sale, transfer and unrelated later receipt',()=>{
 const f=builder();f.move('buy',0,'A','W',10,10000);f.move('sale',0,'A','W',-4,undefined,{expenseAccount:'COGS'});const out=f.move('move',0,'A','W',-3,undefined,{transferKey:'move:0'});f.move('move',1,'A','W2',3,-out.valueDiffMinor,{transferKey:'move:0'});f.move('unrelated',0,'A','W',5,4000);
 const t=traceInventoryOrigin(f.events,[{doc:'buy',lineIndex:0,ranges:[{offset:0,quantity:10}]}]);const p=planOriginAdjustment(t,-1000);
 assert.equal(p.inventoryMinor,-600);assert.deepEqual(p.expenses,[{account:'COGS',amountMinor:-400}]);assert.equal(p.stock.reduce((n,s)=>n+s.valueDiffMinor,0),-600);
 assert.deepEqual(p.stock.find(s=>s.warehouse==='W').fifo.layers,[[3,900],[5,800]]);assert.deepEqual(p.stock.find(s=>s.warehouse==='W2').fifo.layers,[[3,900]]);
});
test('sold units returned to inventory and used in manufacturing carry exact original source provenance',()=>{
 const f=builder();f.move('buy',0,'A','W',10,10000);f.move('sale',0,'A','W',-4,undefined,{expenseAccount:'COGS'});f.move('sales-return',0,'A','W',2,2000);
 f.move('material-issue',0,'A','W',-3,undefined);f.move('other',0,'B','W',3,3000);f.move('material-issue',1,'B','W',-3,undefined);
 f.move('produce',0,'C','W',4,6000);f.move('product-sale',0,'C','W',-1,undefined,{expenseAccount:'COGS'});
 const t=traceInventoryOrigin(f.events,[{doc:'buy',lineIndex:0,ranges:[{offset:0,quantity:10}]}],{saleReturns:[{doc:'sales-return',lineIndex:0,original:'sale',sourceIndex:0}],manufacturing:[{issue:'material-issue',receipt:'produce'}]});
 const p=planOriginAdjustment(t,-1000);assert.equal(p.inventoryMinor,-725);assert.deepEqual(p.expenses,[{account:'COGS',amountMinor:-275}]);assert.equal(p.stock.find(s=>s.item==='C').balanceValueMinor,4275);assert.equal(p.stock.find(s=>s.item==='A').balanceValueMinor,4500);
});
test('receipt range attribution excludes returned source units, preserves unrelated rate and never overcredits stock',()=>{
 const f=builder();f.move('buy',0,'A','W',5,5000);f.move('related-return',0,'A','W',-1,undefined,{returnRate:{numerator:1000,denominator:1}});f.move('different',0,'A','W',3,1500);
 const t=traceInventoryOrigin(f.events,[{doc:'buy',lineIndex:0,ranges:[{offset:0,quantity:3}]}],{supplierReturns:[{doc:'related-return',lineIndex:0,excluded:true}]});
 const p=planOriginAdjustment(t,-100);assert.equal(p.inventoryMinor,-100);assert.deepEqual(p.stock[0].fifo.layers,[[2,950],[2,1000],[3,500]]);assert.throws(()=>planOriginAdjustment(t,-3000),/negative stock cost/);
});

test('receipt billing position identity survives a partial cancellation and another invoice',()=>{
 const h=[{kind:'Bill',key:'a',quantity:4},{kind:'Bill',key:'b',quantity:3},{kind:'Credit',key:'a',quantity:2},{kind:'Return',quantity:1},{kind:'Bill',key:'c',quantity:2}];
 assert.deepEqual(billedReceiptRanges(10,h,'a'),[{offset:2,quantity:2}]);assert.deepEqual(billedReceiptRanges(10,h,'b'),[{offset:4,quantity:3}]);assert.deepEqual(billedReceiptRanges(10,h,'c'),[{offset:1,quantity:1},{offset:7,quantity:1}]);
});
