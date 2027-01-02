import test from 'node:test';
import assert from 'node:assert/strict';
import {planFulfillmentCredit} from '../src/fulfillment-credit-engine.mjs';
const invoice=[{item:'A',quantity:'8'},{item:'A',quantity:'4'}],sources=[{lineIndex:3,links:[{doc:'PR-1',quantity:5},{doc:'PR-2',quantity:3}]},{lineIndex:7,links:[{doc:'PR-2',quantity:4}]}];
const req=(originalLineIndex,quantity)=>({originalLineIndex,quantity:String(quantity)});
test('financial reversal consumes only actual billed source allocations, distinct original and order line positions',()=>{
 const first=planFulfillmentCredit(invoice,sources,[],[req(0,6)]);
 assert.deepEqual(first,[{originalLineIndex:0,orderLineIndex:3,quantity:'6',links:[{doc:'PR-1',quantity:5},{doc:'PR-2',quantity:1}]}]);
 const next=planFulfillmentCredit(invoice,sources,first,[req(1,4),req(0,2)]);
 assert.deepEqual(next,[{originalLineIndex:0,orderLineIndex:3,quantity:'2',links:[{doc:'PR-2',quantity:2}]},{originalLineIndex:1,orderLineIndex:7,quantity:'4',links:[{doc:'PR-2',quantity:4}]}]);
 assert.throws(()=>planFulfillmentCredit(invoice,sources,[...first,...next],[req(0,1)]),/exceeds uncredited/);
});
test('rejects fabricated links, duplicate rows, fractional or over-credit quantities',()=>{
 assert.throws(()=>planFulfillmentCredit(invoice,sources,[],[req(0,9)]),/exceeds uncredited/);
 assert.throws(()=>planFulfillmentCredit(invoice,sources,[],[req(0,1),req(0,1)]),/Invalid credit request line/);
 assert.throws(()=>planFulfillmentCredit(invoice,sources,[],[req(0,1.5)]),/Invalid credit request/);
 const fake={originalLineIndex:0,orderLineIndex:7,quantity:'1',links:[{doc:'PR-1',quantity:1}]};
 assert.throws(()=>planFulfillmentCredit(invoice,sources,[fake],[req(0,1)]),/prior credit order line/);
 assert.throws(()=>planFulfillmentCredit(invoice,sources,[{...fake,orderLineIndex:3,links:[{doc:'OTHER',quantity:1}]}],[req(0,1)]),/exceeds original billed source/);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferencePhysicalFulfillment,postReferenceFulfillmentBilling,postReferenceFulfillmentCredit,referenceReturnBalance} from '../src/reference-posting.mjs';
const auth={tenant:'credit',capabilities:['fulfillment:post','fulfillment:bill','fulfillment:credit','invoice:read'],openFrom:'2026-01-01',openTo:'2026-12-31',currency:'SAR',taxRateBps:1500,accounts:{inventory:'Inventory',expense:'COGS',stockReceivedNotBilled:'SRBNB',payable:'AP',receivable:'AR',outputTax:'VAT Out',inputTax:'VAT In',revenue:'Revenue'},items:{A:{stock:true,wholeUnit:true,valuationMethod:'FIFO',warehouse:'MAIN'}}};
test('financial-only cancellation reverses SRBNB/AP/VAT or AR/revenue/VAT, reopens exact billed quantity, no stock or COGS',()=>{
 const db=nodeStore();try{
  initializePosting(db);
  postReferencePhysicalFulfillment(db,auth,{id:'pr',kind:'Purchase Receipt',date:'2026-12-01',order:'po',lines:[{lineIndex:3,item:'A',warehouse:'MAIN',quantity:'10',rateMinor:4000}]});
  const bill={id:'pi',kind:'Purchase Invoice',date:'2026-12-02',order:'po',lines:[{item:'A',warehouse:'MAIN',quantity:'10',unitPrice:'40'}],allocations:[{lineIndex:3,links:[{doc:'pr',quantity:10}]}]};
  postReferenceFulfillmentBilling(db,auth,bill);
  const credit={id:'dn-credit',date:'2026-12-03',original:'pi',lines:[req(0,4)],reason:'Invoice correction'};
  const note=postReferenceFulfillmentCredit(db,auth,credit);
  assert.deepEqual(note.gl,[{account:'SRBNB',debit:0,credit:16000},{account:'AP',debit:18400,credit:0},{account:'VAT In',debit:0,credit:2400}]);
  assert.equal(note.calculation.totalMinor,-18400);assert.equal(referenceReturnBalance(db,auth,note.id),-18400);assert.equal(postReferenceFulfillmentCredit(db,auth,credit).replayed,true);
  assert.throws(()=>postReferenceFulfillmentCredit(db,auth,{...credit,id:'excess',lines:[req(0,7)]}),/exceeds uncredited/);
  const rebill={...bill,id:'replacement',date:'2026-12-04',lines:[{...bill.lines[0],quantity:'4'}],allocations:[{lineIndex:3,links:[{doc:'pr',quantity:4}]}]};
  postReferenceFulfillmentBilling(db,auth,rebill);assert.throws(()=>postReferenceFulfillmentBilling(db,auth,{...rebill,id:'over'}),/exceeds source/);
  assert.equal(db.rows("SELECT SUM(debit-credit) n FROM p_gl WHERE account='SRBNB'")[0].n,0);
  postReferencePhysicalFulfillment(db,auth,{id:'dn',kind:'Delivery Note',date:'2026-12-05',order:'so',lines:[{lineIndex:2,item:'A',warehouse:'MAIN',quantity:'2'}]});
  postReferenceFulfillmentBilling(db,auth,{...bill,id:'si',kind:'Sales Invoice',date:'2026-12-06',order:'so',lines:[{item:'A',warehouse:'MAIN',quantity:'2',unitPrice:'100'}],allocations:[{lineIndex:2,links:[{doc:'dn',quantity:2}]}]});
  const c=postReferenceFulfillmentCredit(db,auth,{...credit,id:'cn',date:'2026-12-07',original:'si',lines:[req(0,2)]});
  assert.deepEqual(c.gl,[{account:'Revenue',debit:20000,credit:0},{account:'AR',debit:0,credit:23000},{account:'VAT Out',debit:3000,credit:0}]);
  assert.equal(db.rows("SELECT SUM(debit-credit) n FROM p_gl WHERE account='COGS'")[0].n,8000);
  assert.equal(db.rows("SELECT COUNT(*) n FROM p_stock WHERE id IN ('cn','dn-credit','replacement')")[0].n,0);
 }finally{db.close();}
});
test('a full cancellation reverses the original tax exactly where signed rounding alone would miss it',()=>{
 const db=nodeStore();try{
  initializePosting(db);
  postReferencePhysicalFulfillment(db,auth,{id:'pr',kind:'Purchase Receipt',date:'2026-12-01',order:'po',lines:[{lineIndex:0,item:'A',warehouse:'MAIN',quantity:'10',rateMinor:1}]});
  const bill=postReferenceFulfillmentBilling(db,auth,{id:'pi',kind:'Purchase Invoice',date:'2026-12-02',order:'po',lines:[{item:'A',warehouse:'MAIN',quantity:'10',unitPrice:'0.01'}],allocations:[{lineIndex:0,links:[{doc:'pr',quantity:10}]}]});assert.equal(bill.calculation.taxMinor,2);
  const command={id:'credit',date:'2026-12-03',original:'pi',lines:[req(0,10)],reason:'Reverse'};
  // Archives of the former release are still read by its own rule.
  assert.throws(()=>postReferenceFulfillmentCredit(db,{...auth,legacyRounding:true},command),/full credit rounding difference/);assert.equal(db.rows("SELECT COUNT(*) n FROM p_doc WHERE id='credit'")[0].n,0);
  const credit=postReferenceFulfillmentCredit(db,auth,command);assert.equal(credit.calculation.taxMinor,-2);assert.equal(credit.calculation.totalMinor,-bill.calculation.totalMinor);
  assert.ok(db.rows('SELECT SUM(debit-credit) n FROM p_gl WHERE id IN (?,?) GROUP BY account','pi','credit').every(r=>r.n===0));
 }finally{db.close();}
});
