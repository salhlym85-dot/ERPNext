import test from 'node:test';
import assert from 'node:assert/strict';
import {planReservation,assertReservedWithdrawal,planFullReservationConsumption} from '../app/reservation-engine.mjs';
const order=[{stock:true,item:'A',warehouse:'W',quantity:'8'},{stock:true,item:'A',warehouse:'W',quantity:'8'},{stock:false,item:'SERVICE',quantity:'1'}];
const balance=()=>({physical:10,totalReserved:2}),reserved=i=>i===0?2:0;
test('reserve obeys available physical minus reserved and order line remaining; aggregate repeated item across lines',()=>{
 assert.deepEqual(planReservation('Reserve',order,[{lineIndex:0,quantity:5}],balance,reserved),[{lineIndex:0,item:'A',warehouse:'W',quantity:5,change:5,afterReserved:7}]);
 assert.throws(()=>planReservation('Reserve',order,[{lineIndex:0,quantity:7}],balance,reserved),/remaining order/);
 assert.throws(()=>planReservation('Reserve',order,[{lineIndex:0,quantity:5},{lineIndex:1,quantity:4}],balance,reserved),/Insufficient/);
 assert.throws(()=>planReservation('Reserve',order,[{lineIndex:2,quantity:1}],balance,reserved),/reservable/);
 assert.throws(()=>planReservation('Reserve',order,[{lineIndex:0,quantity:1},{lineIndex:0,quantity:1}],balance,reserved),/Duplicate/);
});
test('release cannot exceed original line reservation and only linked full conversion can use own allowance',()=>{
 assert.equal(planReservation('Release',order,[{lineIndex:0,quantity:1}],balance,reserved)[0].afterReserved,1);
 assert.throws(()=>planReservation('Release',order,[{lineIndex:0,quantity:3}],balance,reserved),/exceeds/);
 assert.throws(()=>assertReservedWithdrawal([{item:'A',warehouse:'W',quantity:5},{item:'A',warehouse:'W',quantity:4}],balance),/Insufficient/);
 assert.doesNotThrow(()=>assertReservedWithdrawal([{item:'A',warehouse:'W',quantity:9}],balance,()=>2));
 assert.throws(()=>assertReservedWithdrawal([{item:'A',warehouse:'W',quantity:11}],balance,()=>2),/Insufficient/);
 assert.throws(()=>assertReservedWithdrawal([{item:'A',warehouse:'W',quantity:9}],balance,()=>3),/Invalid reservation allowance/);
 assert.deepEqual(planFullReservationConsumption(order,reserved),[{lineIndex:0,item:'A',warehouse:'W',quantity:2,change:-2,afterReserved:0}]);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveWarehouse,saveItem,saveParty,createWorkspaceAccount,issueStockEntry,issueTrade,issueReservation,issueInvoice,invoiceTrade,issueFulfillment,issueStockCount,workspaceState,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
const a={tenant:'WS-00000000-0000-4000-8000-000000000001',role:'owner',login:'owner'};
const date='2026-12-31';
test('workspace reservation prevents direct sales, transfers and counts spending another order stock; linked delivery atomically consumes, then invoice posts',()=>{
 const db=nodeStore();try{
  initializeWorkspace(db);
  saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
  saveWarehouse(db,a,{code:'W2',name:'Second'});
  saveItem(db,a,{code:'A',name:'A',stock:true,wholeUnit:true,warehouse:'MAIN'});
  saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});createWorkspaceAccount(db,a,{code:'5300',name:'Adjustment',root:'Expense',control:'ordinary'});
  issueStockEntry(db,a,{requestId:'initial',date:'2026-12-29',purpose:'Material Receipt',differenceAccount:'5300',memo:'initial',lines:[{item:'A',warehouse:'MAIN',quantity:'10',rateMinor:4000}]});
  const order=issueTrade(db,a,{requestId:'order',kind:'Sales Order',date,party:'C',lines:[{item:'A',warehouse:'MAIN',quantity:'5',unitPrice:'100'}],discount:'0',included:false,original:null});
  const before=workspaceState(db,a);const reserve={requestId:'reserve',order:order.id,date,event:'Reserve',lines:[{lineIndex:0,quantity:5}]};
  issueReservation(db,a,reserve);assert.equal(issueReservation(db,a,reserve).replayed,true);
  const reservedState=workspaceState(db,a);assert.deepEqual(reservedState.ledger,before.ledger);assert.equal(reservedState.stocks[0].qty,10);assert.equal(reservedState.stocks[0].available,5);
  const sale={requestId:'other-sale',kind:'Sales Invoice',date,party:'C',lines:[{item:'A',warehouse:'MAIN',quantity:'6',unitPrice:'100'}],discount:'0',included:false};
  assert.throws(()=>issueInvoice(db,a,sale),/unreserved/);
  assert.throws(()=>issueStockEntry(db,a,{requestId:'transfer',date,purpose:'Material Transfer',differenceAccount:null,memo:'transfer',lines:[{item:'A',fromWarehouse:'MAIN',toWarehouse:'W2',quantity:'6'}]}),/unreserved/);
  assert.throws(()=>issueStockCount(db,a,{requestId:'count',date,differenceAccount:'5300',memo:'count',lines:[{item:'A',warehouse:'MAIN',expectedSeq:1,expectedQuantity:10,countedQuantity:4,receiptRateMinor:null}]}),/unreserved/);
  assert.deepEqual(workspaceState(db,a),reservedState);
  assert.throws(()=>issueReservation(db,a,{...reserve,requestId:'more',lines:[{lineIndex:0,quantity:1}]}),/remaining order/);
  issueInvoice(db,a,{...sale,lines:[{...sale.lines[0],quantity:'4'}]});
  assert.throws(()=>invoiceTrade(db,a,{requestId:'linked-direct',order:order.id,date}),/delivery before invoicing/);const delivery={requestId:'linked-delivery',order:order.id,date,event:'Deliver',lines:[{lineIndex:0,quantity:5}]};issueFulfillment(db,a,delivery);const bill={...delivery,event:'Bill',requestId:'linked'};const linked=issueFulfillment(db,a,bill);
  const after=workspaceState(db,a);assert.equal(after.stocks[0].qty,1);assert.equal(after.stocks[0].reserved,0);assert.equal(after.reservations.filter(x=>x.event==='Consume').length,1);
  assert.equal(issueFulfillment(db,a,bill).id,linked.id);assert.deepEqual(workspaceState(db,a),after);
  assert.throws(()=>issueReservation(db,a,{...reserve,requestId:'after'}),/Invalid reservation order|remaining order quantity/);
  // A separate unfulfilled order keeps a live reservation through recovery.
  const open=issueTrade(db,a,{requestId:'open-order',kind:'Sales Order',date,party:'C',lines:[{item:'A',warehouse:'MAIN',quantity:'1',unitPrice:'100'}],discount:'0',included:false,original:null});
  const pending={requestId:'open-reserve',order:open.id,date,event:'Reserve',lines:[{lineIndex:0,quantity:1}]};issueReservation(db,a,pending);
  const archived=workspaceExport(db,a),b={...a,tenant:'WS-00000000-0000-4000-8000-000000000002',login:'second'};
  const corrupt=structuredClone(archived),rr=JSON.parse(corrupt.data.w_reservation[0].result);rr.lines[0].afterReserved=999;corrupt.data.w_reservation[0].result=JSON.stringify(rr);
  assert.throws(()=>restoreWorkspace(db,b,corrupt),/reservation parity/);assert.equal(workspaceState(db,b).company,null);
  assert.equal(restoreWorkspace(db,b,archived).restored,4);assert.deepEqual(workspaceState(db,b).reservations,workspaceState(db,a).reservations);assert.deepEqual(workspaceState(db,b).stocks,workspaceState(db,a).stocks);
  const released=issueReservation(db,b,{...pending,requestId:'release',event:'Release'});assert.equal(released.lines[0].afterReserved,0);assert.equal(workspaceState(db,b).stocks[0].available,1);assert.equal(workspaceState(db,a).stocks[0].available,0);

 }finally{db.close();}
});
