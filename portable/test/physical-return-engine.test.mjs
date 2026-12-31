import test from 'node:test';
import assert from 'node:assert/strict';
import {planPhysicalReturn} from '../src/physical-return-engine.mjs';
const l=[{lineIndex:4,item:'A',warehouse:'W',quantity:'8'},{lineIndex:7,item:'A',warehouse:'W',quantity:'4'}];
const s=[{lineIndex:0,item:'A',warehouse:'W',quantity:-8,valueDiffMinor:-41000,fifo:{}},{lineIndex:1,item:'A',warehouse:'W',quantity:-4,valueDiffMinor:-28000,fifo:{}}];
test('physical return uses exact source row outgoing value and protects billed and previously returned units',()=>{
 const p=planPhysicalReturn(l,s,[{lineIndex:4,quantity:3}],()=>({billed:4,returned:1}));
 assert.deepEqual(p,[{lineIndex:4,sourceIndex:0,item:'A',warehouse:'W',quantity:3,rateMinor:5125,originalValueMinor:15375,returned:4}]);
 assert.throws(()=>planPhysicalReturn(l,s,[{lineIndex:4,quantity:4}],()=>({billed:4,returned:1})),/unbilled/);
 assert.throws(()=>planPhysicalReturn(l,s,[{lineIndex:7,quantity:5}],()=>({billed:0,returned:0})),/unbilled/);
});
test('fails closed on malformed source evidence, duplicate rows and fractional original rates',()=>{
 assert.throws(()=>planPhysicalReturn(l,s,[{lineIndex:4,quantity:1},{lineIndex:4,quantity:1}],()=>({billed:0,returned:0})),/Invalid physical return line/);
 assert.throws(()=>planPhysicalReturn(l,[{...s[0],valueDiffMinor:-41001},s[1]],[{lineIndex:4,quantity:1}],()=>({billed:0,returned:0})),/Fractional/);
 assert.throws(()=>planPhysicalReturn(l,s,[{lineIndex:4,quantity:1}],()=>({billed:7,returned:2})),/Invalid physical source usage/);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferencePhysicalFulfillment,postReferenceFulfillmentBilling,postReferenceFulfillmentCredit,postReferencePhysicalReturn} from '../src/reference-posting.mjs';
const a={tenant:'physical-return',capabilities:['fulfillment:post','fulfillment:bill','fulfillment:credit','fulfillment:physical-return'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,accounts:{inventory:'Inventory',expense:'COGS',stockReceivedNotBilled:'SRBNB',payable:'AP',receivable:'AR',outputTax:'VAT Out',inputTax:'VAT In',revenue:'Revenue'},items:{A:{stock:true,wholeUnit:true,valuationMethod:'FIFO',warehouse:'W'}}};
const pr=(id,order,date,quantity,rateMinor)=>({id,kind:'Purchase Receipt',date,order,lines:[{lineIndex:0,item:'A',warehouse:'W',quantity:String(quantity),rateMinor}]});
const dn=(id,order,date,quantity)=>({id,kind:'Delivery Note',date,order,lines:[{lineIndex:0,item:'A',warehouse:'W',quantity:String(quantity)}]});
const ret=(id,original,date,quantity)=>({id,original,date,reason:'Goods returned',lines:[{lineIndex:0,quantity}]});
const bill=(id,kind,order,date,quantity,price,doc)=>({id,kind,order,date,lines:[{item:'A',warehouse:'W',quantity:String(quantity),unitPrice:String(price)}],allocations:[{lineIndex:0,links:[{doc,quantity}]}]});
test('delivery return at original mixed FIFO outgoing average, no PLE or revenue; billed quantity requires financial cancellation first',()=>{
 const db=nodeStore();try{initializePosting(db);
  postReferencePhysicalFulfillment(db,a,pr('pr1','po1','2026-12-01',5,4000));
  postReferencePhysicalFulfillment(db,a,pr('pr2','po2','2026-12-02',7,7000));
  postReferencePhysicalFulfillment(db,a,dn('dn','so','2026-12-03',8));
  postReferenceFulfillmentBilling(db,a,bill('si','Sales Invoice','so','2026-12-04',6,100,'dn'));
  assert.throws(()=>postReferencePhysicalReturn(db,a,ret('over','dn','2026-12-05',3)),/unbilled/);
  const credit=postReferenceFulfillmentCredit(db,a,{id:'cn',date:'2026-12-05',original:'si',reason:'Return goods',lines:[{originalLineIndex:0,quantity:'3'}]});assert.equal(credit.calculation.totalMinor,-34500);
  const command=ret('dr','dn','2026-12-06',5),r=postReferencePhysicalReturn(db,a,command);
  assert.deepEqual(r.gl,[{account:'Inventory',debit:25625,credit:0},{account:'COGS',debit:0,credit:25625}]);
  assert.equal(r.stocks[0].balanceQty,9);assert.equal(r.stocks[0].balanceValueMinor,53625);
  assert.equal(db.rows("SELECT COUNT(*) n FROM p_ple WHERE id='dr'")[0].n,0);
  assert.equal(postReferencePhysicalReturn(db,a,command).replayed,true);
  assert.throws(()=>postReferencePhysicalReturn(db,a,ret('excess','dn','2026-12-07',1)),/unbilled/);
  assert.throws(()=>postReferenceFulfillmentBilling(db,a,bill('overbill','Sales Invoice','so','2026-12-07',1,100,'dn')),/exceeds source/);
 }finally{db.close();}
});
test('receipt return uses original rate first then FIFO fallback, clears original liability and actual inventory variance without VAT/AP',()=>{
 const db=nodeStore();try{initializePosting(db);
  postReferencePhysicalFulfillment(db,a,pr('pr1','po1','2026-12-01',5,4000));
  postReferencePhysicalFulfillment(db,a,pr('pr2','po2','2026-12-02',7,7000));
  postReferencePhysicalFulfillment(db,a,dn('dn','so','2026-12-03',4));
  const b=bill('pi','Purchase Invoice','po1','2026-12-04',5,40,'pr1');postReferenceFulfillmentBilling(db,a,b);
  assert.throws(()=>postReferencePhysicalReturn(db,a,ret('over','pr1','2026-12-05',1)),/unbilled/);
  postReferenceFulfillmentCredit(db,a,{id:'credit',date:'2026-12-05',original:'pi',reason:'Vendor cancellation',lines:[{originalLineIndex:0,quantity:'5'}]});
  const r=postReferencePhysicalReturn(db,a,ret('rr','pr1','2026-12-06',5));
  assert.equal(r.originalValueMinor,20000);assert.equal(r.valueMinor,32000);assert.equal(r.varianceMinor,12000);
  assert.deepEqual(r.gl,[{account:'SRBNB',debit:20000,credit:0},{account:'Inventory',debit:0,credit:32000},{account:'COGS',debit:12000,credit:0}]);assert.equal(r.stocks[0].balanceQty,3);assert.equal(r.stocks[0].balanceValueMinor,21000);
  assert.equal(db.rows("SELECT COUNT(*) n FROM p_ple WHERE id='rr'")[0].n,0);
  assert.throws(()=>postReferenceFulfillmentBilling(db,a,{...b,id:'rebill',date:'2026-12-07'}),/exceeds source/);
 }finally{db.close();}
});
