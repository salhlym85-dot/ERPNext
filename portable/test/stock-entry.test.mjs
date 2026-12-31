import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceStockEntry} from '../src/reference-posting.mjs';
const a={tenant:'stock-entry-proof',capabilities:['stock:post','invoice:post','invoice:read'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,accounts:{receivable:'AR',payable:'AP',cash:'Cash',revenue:'Revenue',expense:'COGS',outputTax:'Output VAT',inputTax:'Input VAT',inventory:'Inventory',stockDifference:'Adjustment'},items:{A:{stock:true,wholeUnit:true,valuationMethod:'FIFO',warehouse:'W'}}};
const receipt={id:'receipt',date:'2026-12-29',purpose:'Material Receipt',lines:[{item:'A',warehouse:'W',quantity:'10',rateMinor:4000},{item:'A',warehouse:'W',quantity:'5',rateMinor:6000}]};
const issue={id:'issue',date:'2026-12-30',purpose:'Material Issue',lines:[{item:'A',warehouse:'W',quantity:'12'}]};
test('receipt and issue use actual shared FIFO, exact GL, no fictional PLE; subsequent sale consumes remaining stock',()=>{
 const db=nodeStore();try{initializePosting(db);
 const r=postReferenceStockEntry(db,a,receipt);assert.equal(r.valueMinor,70000);assert.deepEqual(r.gl,[{account:'Inventory',debit:70000,credit:0},{account:'Adjustment',debit:0,credit:70000}]);
 assert.equal(postReferenceStockEntry(db,a,receipt).replayed,true);
 const i=postReferenceStockEntry(db,a,issue);assert.equal(i.valueMinor,52000);assert.deepEqual(i.gl,[{account:'Adjustment',debit:52000,credit:0},{account:'Inventory',debit:0,credit:52000}]);assert.equal(i.stocks[0].balanceQty,3);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_ple')[0].n,0);
 assert.throws(()=>postReferenceStockEntry(db,a,{...issue,id:'excess',lines:[{...issue.lines[0],quantity:'4'}]}),/Insufficient/);
 assert.throws(()=>postReferenceStockEntry(db,a,{...issue,id:'rate',lines:[{...issue.lines[0],quantity:'1',rateMinor:1}]}),/FIFO/);
 const sale=postReferenceInvoice(db,a,{id:'sale',kind:'Sales Invoice',date:'2026-12-31',lines:[{item:'A',warehouse:'W',quantity:'2',unitPrice:'100'}],discount:'0',included:false});
 assert.equal(sale.stocks[0].valueDiffMinor,-12000);assert.equal(sale.stocks[0].balanceQty,1);assert.equal(sale.stocks[0].balanceValueMinor,6000);
 assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl')[0].n,0);assert.equal(db.rows('SELECT COUNT(*) n FROM p_ple')[0].n,1);
 }finally{db.close();}
});
test('stock entry missing evidence rollback, historical valuation protection, role and tenant isolation',()=>{
 const db=nodeStore();try{initializePosting(db);
 const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_fifo'))return;return db.run(sql,...args);}};
 assert.throws(()=>postReferenceStockEntry(broken,a,receipt),/Invalid journal seal/);
 for(const t of ['p_doc','p_gl','p_stock','p_fifo','p_ple'])assert.equal(db.rows('SELECT COUNT(*) n FROM '+t)[0].n,0);
 postReferenceStockEntry(db,a,receipt);
 assert.throws(()=>postReferenceStockEntry(db,a,{...issue,date:'2026-12-28'}),/Backdated/);
 assert.throws(()=>postReferenceStockEntry(db,{...a,capabilities:[]},issue),/Permission denied/);
 assert.throws(()=>postReferenceStockEntry(db,{...a,tenant:'other'},issue),/Insufficient/);
 assert.throws(()=>postReferenceStockEntry(db,a,{...receipt,id:'bad',lines:[{...receipt.lines[0],warehouse:'other'}]}),/Unauthorized/);
 }finally{db.close();}
});
