import test from 'node:test';
import assert from 'node:assert/strict';
import {stepFifoTransfer,stepFifo} from '../src/fifo-valuation.mjs';
test('native inward transfer rate is outgoing valuation / actual quantity; exact cost and total quantity conserved',()=>{
 const source=[[5,4000],[7,7000]],dest=[[3,2000]];
 const r=stepFifoTransfer(source,dest,8);
 assert.equal(r.amountMinor,41000);assert.equal(r.incomingRateMinor,5125);
 assert.deepEqual(r.outward.layers,[[4,7000]]);assert.deepEqual(r.inward.layers,[[3,2000],[8,5125]]);
 assert.equal(r.outward.balanceQty+r.inward.balanceQty,15);
 assert.equal(r.outward.balanceValueMinor+r.inward.balanceValueMinor,75000);
 assert.equal(stepFifo(r.inward.layers,{quantity:-5}).valueDiffMinor,-16250);
 assert.deepEqual(source,[[5,4000],[7,7000]]);assert.deepEqual(dest,[[3,2000]]);
});
test('fractional minor rate or inadequate source fails without touching either warehouse',()=>{
 const source=[[1,100],[1,101]],dest=[];
 assert.throws(()=>stepFifoTransfer(source,dest,2),/Fractional transfer/);
 assert.throws(()=>stepFifoTransfer(source,dest,3),/Insufficient/);
 assert.throws(()=>stepFifoTransfer([[1,0]],dest,1),/Zero-cost/);
 assert.deepEqual(source,[[1,100],[1,101]]);assert.deepEqual(dest,[]);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceStockEntry,postReferenceInvoice} from '../src/reference-posting.mjs';
const auth={tenant:'transfer',capabilities:['stock:post','invoice:post','invoice:read'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,authorizedWarehouses:['W','W2'],accounts:{receivable:'AR',payable:'AP',cash:'Cash',revenue:'Revenue',expense:'COGS',outputTax:'VAT Out',inputTax:'VAT In',inventory:'Inventory',stockDifference:'Adjustment'},items:{A:{stock:true,wholeUnit:true,valuationMethod:'FIFO',warehouse:'W'}}};
const receive={id:'receive',date:'2026-12-28',purpose:'Material Receipt',lines:[{item:'A',warehouse:'W',quantity:'5',rateMinor:4000},{item:'A',warehouse:'W',quantity:'7',rateMinor:7000}]};
const move={id:'move',date:'2026-12-29',purpose:'Material Transfer',lines:[{item:'A',fromWarehouse:'W',toWarehouse:'W2',quantity:'8'}]};
test('actual shared posting transfer creates two exact warehouse legs, no GL/PLE, permits sale from destination',()=>{
 const db=nodeStore();try{initializePosting(db);postReferenceStockEntry(db,auth,receive);
 const t=postReferenceStockEntry(db,auth,move);assert.equal(t.valueMinor,41000);assert.deepEqual(t.gl,[]);assert.equal(t.stocks[0].balanceQty,4);assert.equal(t.stocks[1].balanceQty,8);
 assert.deepEqual(t.stocks[1].fifo.layers,[[8,5125]]);assert.equal(db.rows("SELECT COUNT(*) n FROM p_gl WHERE id='move'")[0].n,0);assert.equal(db.rows("SELECT COUNT(*) n FROM p_ple WHERE id='move'")[0].n,0);
 assert.equal(postReferenceStockEntry(db,auth,move).replayed,true);
 assert.throws(()=>postReferenceStockEntry(db,auth,{...move,id:'bad',lines:[{...move.lines[0],toWarehouse:'outside'}]}),/Unauthorized/);
 const sale=postReferenceInvoice(db,auth,{id:'sale',kind:'Sales Invoice',date:'2026-12-31',lines:[{item:'A',warehouse:'W2',quantity:'2',unitPrice:'100'}],discount:'0',included:false});
 assert.equal(sale.stocks[0].valueDiffMinor,-10250);assert.equal(sale.stocks[0].balanceQty,6);assert.equal(sale.stocks[0].balanceValueMinor,30750);
 assert.equal(db.rows("SELECT SUM(debit-credit) n FROM p_gl")[0].n,0);
 }finally{db.close();}
});
test('failed second transfer leg rolls back all rows; fractional valuation is exact and invalid scope rejected',()=>{
 const db=nodeStore();try{initializePosting(db);postReferenceStockEntry(db,auth,receive);
 const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_fifo')&&args[1]==='move'&&args[3]==='W2')return;return db.run(sql,...args);}};
 assert.throws(()=>postReferenceStockEntry(broken,auth,move),/Invalid journal seal/);
 assert.equal(db.rows("SELECT COUNT(*) n FROM p_doc WHERE id='move'")[0].n,0);assert.equal(db.rows("SELECT COUNT(*) n FROM p_stock WHERE warehouse='W2'")[0].n,0);
 assert.throws(()=>postReferenceStockEntry(db,auth,{...move,id:'over',lines:[{...move.lines[0],quantity:'13'}]}),/Insufficient/);

 assert.throws(()=>postReferenceStockEntry(db,{...auth,tenant:'other'},move),/Insufficient/);
 assert.throws(()=>postReferenceStockEntry(db,auth,{...move,id:'same',lines:[{...move.lines[0],toWarehouse:'W'}]}),/Unauthorized/);
 assert.equal(postReferenceStockEntry(db,auth,move).stocks[1].balanceQty,8);
 const other={...auth,tenant:'fraction-tenant'};postReferenceStockEntry(db,other,receive);const frac=postReferenceStockEntry(db,other,{...move,id:'fraction',lines:[{...move.lines[0],quantity:'7'}]});assert.equal(frac.valueMinor,34000);assert.deepEqual(frac.stocks[1].fifo.layers,[[7,4857,7,34000,0]]);assert.equal(frac.stocks[0].balanceValueMinor+frac.stocks[1].balanceValueMinor,69000);
 }finally{db.close();}
});
