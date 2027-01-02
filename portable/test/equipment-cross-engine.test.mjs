import assert from 'node:assert/strict';
import test from 'node:test';import * as lib from '../app/workspace.mjs';import {nodeStore} from '../src/node-store.mjs';
test('actual equipment custody across sales order and rental, supplier link, handover gate and v88 restore',()=>{
const db=nodeStore(),a={tenant:'WS-11111111-2222-4333-8444-555555555555',login:'owner',role:'owner'},b={...a,tenant:'WS-22222222-3333-4444-8555-666666666666'};
try{
 lib.initializeWorkspace(db);lib.saveCompany(db,a,{name:'Test',legalName:'Equipment Test',vat:'',city:'Khobar',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 lib.saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});lib.saveParty(db,a,{code:'S',kind:'Supplier',name:'Supplier',vat:'',city:''});lib.saveItem(db,a,{code:'RENT',name:'Rental',stock:false,wholeUnit:true,warehouse:''});
 const unit=lib.registerWorkspaceRentalUnit(db,a,{requestId:'equipment',number:'CR1',name:'Crane',asset:null,serviceItem:'RENT',identity:{plate:'ABC-0123',unplatedReason:null,type:'Mobile Crane',ownership:'RentedIn',supplier:'S',sourceFrom:'2026-12-01',sourceTo:'2026-12-10',sourceDocument:null}});
 const equipment={id:unit.id,number:'CR1',name:'Crane',serviceItem:'RENT'},body={kind:'Quotation',requestId:'q1',date:'2026-12-01',party:'C',lines:[{item:'RENT',quantity:'2',unitPrice:'500',billingUnit:'day'}],original:null,discount:'0',included:false,layout:[{kind:'line',index:0,equipment}]};
 const quote=lib.issueTrade(db,a,body),rental=lib.bookWorkspaceRental(db,a,{requestId:'rent1',unit:unit.id,customer:'C',project:null,from:'2026-12-01',to:'2026-12-01',rateMinor:50000});
 const order=lib.issueTrade(db,a,{...body,kind:'Sales Order',requestId:'so1',original:quote.id}),query={kind:'unit',id:unit.id,page:1},detail=()=>lib.workspaceRentalDetail(db,a,query);
 assert.equal(detail().salesOrders.rows[0].id,order.id);assert.equal(detail().salesOrders.rows[0].status,'Confirmed');assert.equal(detail().unit.currentCustomers.length,0);
 assert.throws(()=>lib.invoiceTrade(db,a,{requestId:'early-inv',order:order.id,date:'2026-12-01'}),/documented handover/);
 assert.throws(()=>lib.issueServiceProgress(db,a,{requestId:'early-progress',order:order.id,date:'2026-12-01',reference:'early',lines:[{lineIndex:0,netMinor:1000}]}),/documented handover/);
 lib.operateWorkspaceRental(db,a,{requestId:'d1',contract:rental.id,kind:'Dispatch',date:'2026-12-01',reason:'physical'});
 const lifecycle=(event,date,ext={})=>lib.changeServiceOrderLifecycle(db,a,{kind:'Sales Order',order:order.id,requestId:event+'-'+date,serviceEvent:event,date,reference:event,...ext});
 assert.throws(()=>lifecycle('Handover','2026-12-01',{equipmentReference:'CR1'}),/occupied by another rental/);
 lib.operateWorkspaceRental(db,a,{requestId:'r1',contract:rental.id,kind:'Return',date:'2026-12-01',reason:'physical return'});
 lifecycle('Handover','2026-12-02',{equipmentReference:'CR1'});assert.equal(detail().unit.currentCustomers[0].kind,'Sales Order');assert.equal(detail().unit.identity.supplier,'S');
 assert.throws(()=>lib.bookWorkspaceRental(db,a,{requestId:'conflict',unit:unit.id,customer:'C',project:null,from:'2026-12-02',to:'2026-12-03',rateMinor:10000}),/occupied by another sales order/);
 assert.throws(()=>lib.invoiceTrade(db,a,{requestId:'backdated',order:order.id,date:'2026-12-01'}),/documented handover/);
 const i=lib.invoiceTrade(db,a,{requestId:'inv',order:order.id,date:'2026-12-02'});assert.equal(i.calculation.netMinor,100000);assert.equal(i.calculation.totalMinor,115000);lifecycle('Return','2026-12-03');lifecycle('Close','2026-12-03',{reviewed:true});assert.equal(detail().unit.currentCustomers.length,0);assert.equal(detail().salesOrders.rows[0].status,'Closed');
 const archive=lib.workspaceExport(db,a);assert.equal(archive.schemaVersion,88);lib.restoreWorkspace(db,b,archive);const restored=lib.workspaceRentalDetail(db,b,query);assert.equal(restored.salesOrders.rows[0].status,'Closed');assert.equal(restored.unit.identity.supplier,'S');assert.deepEqual(lib.workspaceSalesTradeDetailSource(db,b,{kind:'Sales Order',id:order.id}).commercial[0].serviceLifecycle.status,'Closed');
 console.log('PASS actual merged v87/v88 quote → accepted unit order, prior rental custody, no overlapping handover, invoice gate, day order direct agreed amount, actual return/close and archive');
}finally{db.close();}
});

test('actual v87 selected-equipment invoice remains restorable after v88 identity completion',async()=>{
 const {readFile}=await import('node:fs/promises'),archive=JSON.parse(await readFile(new URL('./fixtures/equipment-v87-legacy-invoice.json',import.meta.url),'utf8'));
 const db=nodeStore(),a={tenant:'WS-33333333-4444-4555-8666-777777777777',login:'owner',role:'owner'},b={...a,tenant:'WS-44444444-5555-4666-8777-888888888888'};
 try{
 lib.initializeWorkspace(db);lib.restoreWorkspace(db,a,archive);
 const inv=archive.data.w_trade_link[0].invoice_id,unit=archive.data.r_unit[0].id;
 const prior=lib.workspaceSalesDetailSource(db,a,{id:inv}).documents[0];assert.equal(prior.calculation.totalMinor,115000);
 lib.saveWorkspaceRentalIdentity(db,a,{requestId:'complete-legacy',unit,plate:'LEGACY-01',unplatedReason:null,type:'Crane',ownership:'RentedIn',supplier:'S',sourceFrom:null,sourceTo:null,sourceDocument:null});
 const next=lib.workspaceExport(db,a);assert.equal(next.schemaVersion,88);lib.restoreWorkspace(db,b,next);
 assert.equal(lib.workspaceSalesDetailSource(db,b,{id:inv}).documents[0].calculation.totalMinor,115000);
 assert.equal(lib.workspaceRentalDetail(db,b,{kind:'unit',id:unit,page:1}).unit.identity.plate,'LEGACY-01');
 assert.equal(db.rows("SELECT COUNT(*) n FROM w_service_order_event WHERE tenant=?",b.tenant)[0].n,0);
 }finally{db.close();}
});
