import test from 'node:test';
import assert from 'node:assert/strict';
import {planPhysicalFulfillment,planFulfillmentBilling,planDeliveryReservationConsumption,allocateLineValue} from '../app/fulfillment-engine.mjs';
const lines=[{item:'A',warehouse:'MAIN',stock:true,quantity:'10'},{item:'A',warehouse:'MAIN',stock:true,quantity:'4'},{item:'B',warehouse:'SECOND',stock:true,quantity:'3'}];
const req=(lineIndex,quantity)=>({lineIndex,quantity});
test('physical partial deliveries never exceed original line quantity even for repeated SKU',()=>{
 const balances=[{fulfilled:4,billed:2},{fulfilled:1,billed:0},{fulfilled:0,billed:0}];
 const p=planPhysicalFulfillment('Deliver',lines,[req(0,6),req(1,3)],i=>balances[i]);
 assert.deepEqual(p.map(x=>[x.lineIndex,x.fulfilled,x.billed]),[[0,10,2],[1,4,0]]);
 assert.throws(()=>planPhysicalFulfillment('Deliver',lines,[req(0,7)],i=>balances[i]),/exceeds order/);
 assert.throws(()=>planPhysicalFulfillment('Receive',lines,[req(1,2),req(1,1)],i=>balances[i]),/Duplicate/);
});
test('billing cannot exceed unbilled delivery or borrow fulfilled quantity from another row',()=>{
 const states=[{fulfilled:4,billed:2},{fulfilled:4,billed:0},{fulfilled:0,billed:0}];
 const p=planFulfillmentBilling(lines,[req(0,2),req(1,4)],i=>states[i]);
 assert.deepEqual(p.map(x=>[x.fulfilled,x.billed]),[[4,4],[4,4]]);
 assert.throws(()=>planFulfillmentBilling(lines,[req(0,3)],i=>states[i]),/exceeds fulfilled/);
 assert.throws(()=>planFulfillmentBilling(lines,[req(2,1)],i=>states[i]),/exceeds fulfilled/);
 assert.throws(()=>planFulfillmentBilling(lines,[req(0,1)],()=>({fulfilled:1,billed:2})),/authoritative/);
});
test('partial delivery consumes only its own reserved units',()=>{
 const p=planPhysicalFulfillment('Deliver',lines,[req(0,3),req(1,3)],()=>({fulfilled:0,billed:0}));
 const c=planDeliveryReservationConsumption(lines,p,i=>[8,1,0][i]);
 assert.deepEqual(c.map(x=>[x.lineIndex,x.quantity,x.afterReserved]),[[0,3,5],[1,1,0]]);
 assert.throws(()=>planDeliveryReservationConsumption(lines,[{...p[0],warehouse:'OTHER'}],()=>1),/differs from order/);
});
test('cumulative value rounds in minor units, preserves exact original line through arbitrary partitions',()=>{
 for(let ordered=1;ordered<=100;ordered++)for(let total=0;total<=113;total++){
  let before=0,sum=0;
  while(before<ordered){const q=Math.min(ordered-before,1+(before%7));sum+=allocateLineValue(total,ordered,before,q);before+=q;}
  assert.equal(sum,total);
 }
 assert.equal(allocateLineValue(999999999999,1000000000,0,1000000000),999999999999);
 assert.throws(()=>allocateLineValue(5,3,2,2),/Invalid/);
});
test('rejects unsupported fractional, services, client-altered inputs and impossible balances',()=>{
 for(const line of [{...lines[0],stock:false},{...lines[0],quantity:'1.25'},{...lines[0],warehouse:''}])assert.throws(()=>planPhysicalFulfillment('Receive',[line],[req(0,1)],()=>({fulfilled:0,billed:0})),/Unsupported/);
 assert.throws(()=>planPhysicalFulfillment('Receive',lines,[{...req(0,1),item:'B'}],()=>({fulfilled:0,billed:0})),/Invalid/);
 assert.throws(()=>planPhysicalFulfillment('Receive',lines,[req(0,1)],()=>({fulfilled:11,billed:0})),/authoritative/);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferencePhysicalFulfillment} from '../src/reference-posting.mjs';
const auth={tenant:'physical',capabilities:['fulfillment:post'],openFrom:'2026-01-01',openTo:'2026-12-31',currency:'SAR',accounts:{inventory:'Inventory',expense:'COGS',stockReceivedNotBilled:'SRBNB'},authorizedWarehouses:['MAIN'],items:{A:{stock:true,wholeUnit:true,valuationMethod:'FIFO',warehouse:'MAIN'}}};
test('physical receipt and delivery post inventory/SRBNB and FIFO COGS, no receivables or tax',()=>{
 const db=nodeStore();try{
  initializePosting(db);
  const pr=postReferencePhysicalFulfillment(db,auth,{id:'pr',kind:'Purchase Receipt',date:'2026-12-01',order:'po',lines:[{lineIndex:0,item:'A',warehouse:'MAIN',quantity:'5',rateMinor:4000},{lineIndex:1,item:'A',warehouse:'MAIN',quantity:'7',rateMinor:7000}]});
  assert.deepEqual(pr.gl,[{account:'Inventory',debit:69000,credit:0},{account:'SRBNB',debit:0,credit:69000}]);
  const command={id:'dn',kind:'Delivery Note',date:'2026-12-02',order:'so',lines:[{lineIndex:0,item:'A',warehouse:'MAIN',quantity:'8'}]};
  const dn=postReferencePhysicalFulfillment(db,auth,command);
  assert.deepEqual(dn.gl,[{account:'COGS',debit:41000,credit:0},{account:'Inventory',debit:0,credit:41000}]);assert.equal(dn.stocks[0].balanceValueMinor,28000);
  assert.equal(db.rows('SELECT COUNT(*) n FROM p_ple')[0].n,0);assert.equal(postReferencePhysicalFulfillment(db,auth,command).replayed,true);
  const bad={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_fifo'))return;return db.run(sql,...args);}};
  assert.throws(()=>postReferencePhysicalFulfillment(bad,auth,{...command,id:'new',lines:[{...command.lines[0],quantity:'1'}]}),/Invalid journal seal/);
  assert.equal(db.rows("SELECT COUNT(*) n FROM p_doc WHERE id='new'")[0].n,0);
 }finally{db.close();}
});

import {postReferenceFulfillmentBilling,postReferenceReturn,invoiceOutstanding} from '../src/reference-posting.mjs';
test('bill actual received quantities once across invoices, settle clearing at actual receipt value; delivery invoice does not post COGS',()=>{
 const db=nodeStore(),a={...auth,capabilities:['fulfillment:post','fulfillment:bill','invoice:read','return:post'],taxRateBps:1500,accounts:{...auth.accounts,payable:'AP',receivable:'AR',outputTax:'VAT Out',inputTax:'VAT In',revenue:'Revenue'}};try{
  initializePosting(db);
  postReferencePhysicalFulfillment(db,a,{id:'pr',kind:'Purchase Receipt',date:'2026-12-01',order:'po',lines:[{lineIndex:0,item:'A',warehouse:'MAIN',quantity:'10',rateMinor:4000}]});
  const bill={id:'pi',kind:'Purchase Invoice',date:'2026-12-02',order:'po',lines:[{item:'A',warehouse:'MAIN',quantity:'4',unitPrice:'40'}],allocations:[{lineIndex:0,links:[{doc:'pr',quantity:4}]}]};
  const pi=postReferenceFulfillmentBilling(db,a,bill);assert.deepEqual(pi.gl,[{account:'SRBNB',debit:16000,credit:0},{account:'AP',debit:0,credit:18400},{account:'VAT In',debit:2400,credit:0}]);
  assert.equal(invoiceOutstanding(db,a,'pi'),18400);assert.equal(postReferenceFulfillmentBilling(db,a,bill).replayed,true);
  assert.throws(()=>postReferenceFulfillmentBilling(db,a,{...bill,id:'over',lines:[{...bill.lines[0],quantity:'7'}],allocations:[{lineIndex:0,links:[{doc:'pr',quantity:7}]}]}),/exceeds source/);
  assert.throws(()=>postReferenceFulfillmentBilling(db,a,{...bill,id:'wrong',lines:[{...bill.lines[0],unitPrice:'41'}]}),/values differ/);
  postReferenceFulfillmentBilling(db,a,{...bill,id:'pi2',lines:[{...bill.lines[0],quantity:'6'}],allocations:[{lineIndex:0,links:[{doc:'pr',quantity:6}]}]});
  assert.equal(db.rows("SELECT SUM(debit-credit) n FROM p_gl WHERE account='SRBNB'")[0].n,0);
  postReferencePhysicalFulfillment(db,a,{id:'dn',kind:'Delivery Note',date:'2026-12-03',order:'so',lines:[{lineIndex:0,item:'A',warehouse:'MAIN',quantity:'3'}]});
  const si=postReferenceFulfillmentBilling(db,a,{...bill,id:'si',kind:'Sales Invoice',date:'2026-12-04',order:'so',lines:[{item:'A',warehouse:'MAIN',quantity:'3',unitPrice:'100'}],allocations:[{lineIndex:0,links:[{doc:'dn',quantity:3}]}]});
  assert.deepEqual(si.gl,[{account:'AR',debit:34500,credit:0},{account:'Revenue',debit:0,credit:30000},{account:'VAT Out',debit:0,credit:4500}]);
  assert.equal(db.rows("SELECT COUNT(*) n FROM p_stock WHERE id IN ('pi','pi2','si')")[0].n,0);assert.equal(db.rows("SELECT SUM(debit-credit) n FROM p_gl WHERE account='COGS'")[0].n,12000);
  assert.throws(()=>postReferenceReturn(db,a,{id:'cn',date:'2026-12-05',original:'si',lines:[{originalLineIndex:0,quantity:'1'}]}),/Unsupported return of fulfillment/);
 }finally{db.close();}
});

import {initializeWorkspace,saveCompany,saveParty,saveItem,issueTrade,invoiceTrade,issueInvoice,issueFulfillment,issueReservation,workspaceState,workspaceExport,restoreWorkspace,createWorkspaceAccount,postWorkspaceJournal,issueReceipt,issueSupplierPayment,issueReturn,workspacePrint} from '../app/workspace.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'}, recovery={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
const date='2026-12-31';
function setupWorkspace(db){
 initializeWorkspace(db);saveCompany(db,owner,{name:'Test',legalName:'Test legal',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 saveParty(db,owner,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveParty(db,owner,{code:'S',kind:'Supplier',name:'Supplier',vat:'',city:''});
 saveItem(db,owner,{code:'A',name:'Stock',stock:true,wholeUnit:true,warehouse:'MAIN'});
}
function orderInput(requestId,kind,party,quantities,unitPrice){
 return {requestId,kind,date,party,discount:'0',included:false,original:null,lines:quantities.map(quantity=>({item:'A',warehouse:'MAIN',quantity:String(quantity),unitPrice:String(unitPrice)}))};
}
const f=(requestId,order,event,lines)=>({requestId,order,event,date,lines:lines.map(([lineIndex,quantity])=>({lineIndex,quantity}))});
const ledgerNet=(state,prefix)=>state.ledger.filter(x=>x.account.startsWith(prefix)).reduce((n,x)=>n+x.debit-x.credit,0);
test('workspace physical and invoice flow: partial procurement, reserved sale, exact linked billing, restore and tamper rollback',()=>{
 const db=nodeStore();try{
  setupWorkspace(db);
  // A custom account already occupies the first reserved code: never relabel it.
  createWorkspaceAccount(db,owner,{code:'219999999999',name:'Existing liability',root:'Liability',control:'ordinary'});
  const po=issueTrade(db,owner,orderInput('po','Purchase Order','S',[12],40)).id;
  const pr1=issueFulfillment(db,owner,f('pr1',po,'Receive',[[0,5]]));const pr2=issueFulfillment(db,owner,f('pr2',po,'Receive',[[0,7]]));
  assert.equal(pr1.valueMinor,20000);assert.equal(pr2.valueMinor,28000);assert.equal(issueFulfillment(db,owner,f('pr1',po,'Receive',[[0,5]])).replayed,true);
  assert.throws(()=>invoiceTrade(db,owner,{requestId:'direct',order:po,date}),/requires fulfillment/);
  assert.throws(()=>issueFulfillment(db,owner,f('over',po,'Bill',[[0,13]])),/exceeds fulfilled/);
  let state=workspaceState(db,owner);assert.equal(state.stocks[0].qty,12);assert.equal(ledgerNet(state,'219999999998'),-48000);assert.equal(ledgerNet(state,'2101'),0);
  assert.throws(()=>postWorkspaceJournal(db,owner,{requestId:'bad',kind:'Manual Journal',date,memo:'No bypass',original:null,lines:[{account:'219999999998',debit:100,credit:0},{account:'1102',debit:0,credit:100}]}),/Protected/);
  const pi1=issueFulfillment(db,owner,f('pi1',po,'Bill',[[0,8]]));const pi2=issueFulfillment(db,owner,f('pi2',po,'Bill',[[0,4]]));
  state=workspaceState(db,owner);const p=state.commercial.find(x=>x.id===po).fulfillment.find(e=>e.doc===pi1.id);
  assert.deepEqual(p.allocations,[{lineIndex:0,links:[{doc:pr1.id,quantity:5},{doc:pr2.id,quantity:3}]}]);
  assert.equal(ledgerNet(state,'219999999998'),0);assert.equal(ledgerNet(state,'2101'),-55200);assert.equal(ledgerNet(state,'1103'),48000);assert.equal(state.stocks[0].qty,12);
  issueSupplierPayment(db,owner,{requestId:'pay',invoice:pi1.id,amountMinor:1000,date});assert.equal(workspaceState(db,owner).documents.find(x=>x.id===pi1.id).outstanding,35800);
  assert.throws(()=>issueReturn(db,owner,{requestId:'bad-return',original:pi2.id,date,lines:[{originalLineIndex:0,quantity:'1'}]}),/Unsupported return of fulfillment/);
  const so=issueTrade(db,owner,orderInput('so','Sales Order','C',[7,3],100)).id,other=issueTrade(db,owner,orderInput('other','Sales Order','C',[2],100)).id;
  const reserve=(requestId,order,lines)=>issueReservation(db,owner,{...f(requestId,order,'Reserve',lines)});
  reserve('r1',so,[[0,6],[1,2]]);reserve('r2',other,[[0,2]]);
  assert.throws(()=>issueFulfillment(db,owner,f('unfulfilled',so,'Bill',[[0,1]])),/exceeds fulfilled/);
  const dn1=issueFulfillment(db,owner,f('dn1',so,'Deliver',[[0,4]]));assert.equal(dn1.valueMinor,16000);
  reserve('r3',so,[[0,1]]);assert.throws(()=>reserve('overr',so,[[0,1]]),/remaining order/);
  assert.throws(()=>issueInvoice(db,owner,{requestId:'unreserved',kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:'A',warehouse:'MAIN',quantity:'2',unitPrice:'100'}]}),/Insufficient unreserved/);
  const salesActor={...owner,role:'sales'};const dn2=issueFulfillment(db,salesActor,f('dn2',so,'Deliver',[[1,3]]));
  assert.equal(dn2.gl,undefined);assert.equal(dn2.stocks,undefined);assert.equal(workspaceState(db,salesActor).documents.find(x=>x.id===dn2.id).stockValueMinor,null);
  assert.equal(workspaceState(db,owner).stocks[0].available,0);
  assert.throws(()=>issueFulfillment(db,owner,f('over-delivered',so,'Deliver',[[1,1]])),/exceeds order/);
  assert.throws(()=>issueFulfillment(db,{...owner,role:'viewer'},f('view',so,'Bill',[[0,1]])),/Permission denied/);
  assert.throws(()=>issueFulfillment(db,{...owner,role:'purchasing'},f('purch',so,'Bill',[[0,1]])),/Permission denied/);
  const si=issueFulfillment(db,owner,f('si',so,'Bill',[[0,4],[1,2]]));assert.equal(si.calculation.totalMinor,69000);assert.equal(si.stock,null);
  issueReceipt(db,owner,{requestId:'collect',invoice:si.id,amountMinor:9000,date});
  state=workspaceState(db,owner);assert.equal(state.stocks[0].qty,5);assert.equal(state.stocks[0].reserved,5);assert.equal(ledgerNet(state,'5101'),28000);assert.equal(ledgerNet(state,'4101'),-60000);assert.equal(state.documents.find(x=>x.id===si.id).outstanding,60000);assert.match(workspacePrint(db,owner,si.id),/Sales Invoice/);
  const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,32);
  const bad=structuredClone(archive),bill=bad.data.w_fulfillment.find(x=>x.doc===pi1.id),result=JSON.parse(bill.result);result.allocations[0].links[0].quantity++;bill.result=JSON.stringify(result);
  assert.throws(()=>restoreWorkspace(db,recovery,bad),/Invalid archived fulfillment allocation/);assert.equal(workspaceState(db,recovery).company,null);
  const altered=structuredClone(archive);const consumed=altered.data.w_reservation.find(x=>x.invoice_doc===dn1.id);consumed.result=consumed.result.replace('"change":-4','"change":-3');
  assert.throws(()=>restoreWorkspace(db,recovery,altered),/Invalid archived reservation parity/);
  assert.equal(restoreWorkspace(db,recovery,archive).restored,state.documents.length);
  assert.deepEqual(workspaceState(db,recovery).ledger,state.ledger);assert.deepEqual(workspaceState(db,recovery).stocks,state.stocks);
  assert.equal(issueFulfillment(db,recovery,f('later',so,'Deliver',[[0,3]])).valueMinor,12000);
  assert.equal(workspaceState(db,recovery).stocks[0].reserved,2);assert.equal(workspaceState(db,owner).stocks[0].reserved,5);
 }finally{db.close();}
});

test('physical and billing steps roll back journal, FIFO, allocation, sequence and clearing-account insertion together',()=>{
 const db=nodeStore();try{
  setupWorkspace(db);
  const po=issueTrade(db,owner,orderInput('po','Purchase Order','S',[3],40)).id,pr=f('pr',po,'Receive',[[0,3]]);
  const cut=(prefix)=>({...db,run(sql,...args){if(sql.startsWith(prefix))throw Error('forced atomic failure');return db.run(sql,...args);}});
  const before=workspaceExport(db,owner).data;
  assert.throws(()=>issueFulfillment(cut('INSERT INTO w_fulfillment'),owner,pr),/forced atomic failure/);
  assert.deepEqual(workspaceExport(db,owner).data,before);
  assert.equal(issueFulfillment(db,owner,pr).id,'PR-2026-000001');
  const pi=f('pi',po,'Bill',[[0,2]]),beforeBill=workspaceExport(db,owner).data;
  assert.throws(()=>issueFulfillment(cut('INSERT INTO w_fulfillment'),owner,pi),/forced atomic failure/);
  assert.deepEqual(workspaceExport(db,owner).data,beforeBill);assert.equal(issueFulfillment(db,owner,pi).id,'PI-2026-000001');
  const so=issueTrade(db,owner,orderInput('so','Sales Order','C',[2],100)).id;
  issueReservation(db,owner,{...f('reserve',so,'Reserve',[[0,2]])});
  const dn=f('dn',so,'Deliver',[[0,1]]),prior=workspaceExport(db,owner).data;
  assert.throws(()=>issueFulfillment(cut('INSERT INTO w_reservation'),owner,dn),/forced atomic failure/);
  assert.deepEqual(workspaceExport(db,owner).data,prior);assert.equal(issueFulfillment(db,owner,dn).id,'DL-2026-000001');
 }finally{db.close();}
});
test('VAT of partial invoices adds up to the VAT of the order, without touching stock value',()=>{
 const db=nodeStore();try{
  setupWorkspace(db);const po=issueTrade(db,owner,orderInput('po','Purchase Order','S',[10],0.01)).id;
  const pr=issueFulfillment(db,owner,f('pr',po,'Receive',[[0,10]]));assert.equal(pr.valueMinor,10);
  const bills=Array.from({length:10},(_,i)=>issueFulfillment(db,owner,f('pi-'+i,po,'Bill',[[0,1]])));
  assert.ok(bills.every(b=>b.calculation.netMinor===1&&[0,1].includes(b.calculation.taxMinor)));assert.equal(bills.reduce((n,b)=>n+b.calculation.taxMinor,0),2);
  const state=workspaceState(db,owner);assert.equal(state.stocks[0].qty,10);assert.equal(state.stocks[0].value,10);assert.equal(ledgerNet(state,'219999999'),0);assert.equal(ledgerNet(state,'2101'),-12);
 }finally{db.close();}
});

import {issueFulfillmentCredit} from '../app/workspace.mjs';
test('workspace financial cancellation reopens linked billing without reopening delivered goods; protected access and reissue',()=>{
 const db=nodeStore();try{
  setupWorkspace(db);
  const po=issueTrade(db,owner,orderInput('po','Purchase Order','S',[10],40)).id;
  issueFulfillment(db,owner,f('recv',po,'Receive',[[0,10]]));const inv=issueFulfillment(db,owner,f('bill',po,'Bill',[[0,10]]));
  const input={requestId:'credit',original:inv.id,date,lines:[{originalLineIndex:0,quantity:'3'}],reason:'Correct invoice'};
  assert.throws(()=>issueFulfillmentCredit(db,{...owner,role:'purchasing'},input),/Permission denied/);
  const n=issueFulfillmentCredit(db,owner,input);assert.equal(n.calculation.totalMinor,-13800);assert.equal(issueFulfillmentCredit(db,owner,input).replayed,true);
  assert.throws(()=>issueFulfillment(db,owner,f('extra-recv',po,'Receive',[[0,1]])),/exceeds order/);
  assert.throws(()=>issueFulfillment(db,owner,f('overbill',po,'Bill',[[0,4]])),/exceeds fulfilled/);
  const replacement=issueFulfillment(db,owner,f('replacement',po,'Bill',[[0,3]]));assert.equal(replacement.calculation.totalMinor,13800);
  assert.equal(ledgerNet(workspaceState(db,owner),'219999999'),0);assert.equal(workspaceState(db,owner).stocks[0].qty,10);
  assert.equal(ledgerNet(workspaceState(db,owner),'2101'),-46000);
  const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,32);
  const bad=structuredClone(archive),r=bad.data.w_fulfillment_credit[0],value=JSON.parse(r.result);value.allocations[0].links[0].quantity++;r.result=JSON.stringify(value);
  assert.throws(()=>restoreWorkspace(db,recovery,bad),/Invalid archived fulfillment credit parity/);assert.equal(workspaceState(db,recovery).company,null);
  assert.equal(restoreWorkspace(db,recovery,archive).restored,4);
  assert.deepEqual(workspaceState(db,recovery).ledger,workspaceState(db,owner).ledger);assert.deepEqual(workspaceState(db,recovery).stocks,workspaceState(db,owner).stocks);
 }finally{db.close();}
});

import {issuePhysicalReturn} from '../app/workspace.mjs';
test('workspace physical returns after explicit credit, protect reservations, reopen order quantity and restore exact source history',()=>{
 const db=nodeStore();try{
  setupWorkspace(db);const po=issueTrade(db,owner,orderInput('po','Purchase Order','S',[10],40)).id;
  const receipt=issueFulfillment(db,owner,f('recv',po,'Receive',[[0,10]]));const pi=issueFulfillment(db,owner,f('pi',po,'Bill',[[0,6]]));
  const pReturn={requestId:'rr',original:receipt.id,date,lines:[{lineIndex:0,quantity:5}],reason:'Supplier return'};
  assert.throws(()=>issuePhysicalReturn(db,owner,pReturn),/unbilled/);
  issueFulfillmentCredit(db,owner,{requestId:'pc',original:pi.id,date,lines:[{originalLineIndex:0,quantity:'2'}],reason:'Cancel billed goods'});
  const other=issueTrade(db,owner,orderInput('other','Sales Order','C',[6],100)).id;
  issueReservation(db,owner,f('reserved',other,'Reserve',[[0,6]]));
  assert.throws(()=>issuePhysicalReturn(db,owner,pReturn),/Insufficient unreserved/);
  issueReservation(db,owner,f('release',other,'Release',[[0,3]]));
  const rr=issuePhysicalReturn(db,owner,pReturn);assert.equal(rr.valueMinor,20000);assert.equal(rr.varianceMinor,0);
  assert.equal(issuePhysicalReturn(db,owner,pReturn).replayed,true);assert.equal(workspaceState(db,owner).stocks[0].qty,5);
  assert.throws(()=>issueFulfillment(db,owner,f('overbill',po,'Bill',[[0,2]])),/exceeds fulfilled/);
  issueFulfillment(db,owner,f('pi2',po,'Bill',[[0,1]]));
  issueFulfillment(db,owner,f('new-receipt',po,'Receive',[[0,5]]));
  const pi3=issueFulfillment(db,owner,f('pi3',po,'Bill',[[0,5]]));assert.equal(pi3.calculation.netMinor,20000);
  assert.equal(ledgerNet(workspaceState(db,owner),'219999999'),0);
  issueReservation(db,owner,f('release-remaining',other,'Release',[[0,3]]));
  const so=issueTrade(db,owner,orderInput('so','Sales Order','C',[6],100)).id;
  issueReservation(db,owner,f('reserve-so',so,'Reserve',[[0,6]]));
  const delivery=issueFulfillment(db,owner,f('delivery',so,'Deliver',[[0,4]]));const si=issueFulfillment(db,owner,f('si',so,'Bill',[[0,3]]));
  const dReturn={requestId:'dr',original:delivery.id,date,lines:[{lineIndex:0,quantity:2}],reason:'Customer return'};
  assert.throws(()=>issuePhysicalReturn(db,owner,dReturn),/unbilled/);
  issueFulfillmentCredit(db,owner,{requestId:'sc',original:si.id,date,lines:[{originalLineIndex:0,quantity:'1'}],reason:'Cancel billed quantity'});
  assert.throws(()=>issuePhysicalReturn(db,{...owner,role:'sales'},dReturn),/Permission denied/);
  const dr=issuePhysicalReturn(db,owner,dReturn);assert.equal(dr.valueMinor,8000);assert.equal(workspaceState(db,owner).stocks[0].qty,8);
  issueReservation(db,owner,f('reserve-again',so,'Reserve',[[0,2]]));
  const replacement=issueFulfillment(db,owner,f('redelivery',so,'Deliver',[[0,2]]));
  const sb=issueFulfillment(db,owner,f('replacement-bill',so,'Bill',[[0,2]]));
  const state=workspaceState(db,owner);assert.equal(state.stocks[0].qty,6);assert.equal(state.stocks[0].reserved,2);
  assert.deepEqual(state.commercial.find(x=>x.id===so).fulfillment.find(x=>x.doc===sb.id).allocations,[{lineIndex:0,links:[{doc:replacement.id,quantity:2}]}]);
  assert.equal(ledgerNet(state,'5101'),16000);assert.equal(ledgerNet(state,'4101'),-40000);
  const before=workspaceExport(db,owner);
  assert.equal(before.schemaVersion,32);
  const tamper=structuredClone(before),r=tamper.data.w_fulfillment_return.find(x=>x.doc===dr.id),o=JSON.parse(r.result);o.lines[0].quantity++;r.result=JSON.stringify(o);
  assert.throws(()=>restoreWorkspace(db,recovery,tamper),/Invalid archived physical return parity/);assert.equal(workspaceState(db,recovery).company,null);
  assert.equal(restoreWorkspace(db,recovery,before).restored,state.documents.length);
  assert.deepEqual(workspaceState(db,recovery).ledger,state.ledger);assert.deepEqual(workspaceState(db,recovery).stocks,state.stocks);assert.deepEqual(workspaceState(db,recovery).reservations,state.reservations);
  assert.equal(workspaceState(db,owner).stocks[0].qty,6);
 }finally{db.close();}
});

test('physical return rolls back source link, stock, ledger and document series on injected failure',()=>{
 const db=nodeStore();try{setupWorkspace(db);const po=issueTrade(db,owner,orderInput('po','Purchase Order','S',[3],40)).id;
  const pr=issueFulfillment(db,owner,f('pr',po,'Receive',[[0,3]]));const req={requestId:'return',original:pr.id,date,lines:[{lineIndex:0,quantity:2}],reason:'Supplier return'};
  const before=workspaceExport(db,owner).data,broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO w_fulfillment_return'))throw Error('forced link failure');return db.run(sql,...args);}};
  assert.throws(()=>issuePhysicalReturn(broken,owner,req),/forced link failure/);assert.deepEqual(workspaceExport(db,owner).data,before);
  assert.equal(issuePhysicalReturn(db,owner,req).id,'RR-2026-000001');
 }finally{db.close();}
});
