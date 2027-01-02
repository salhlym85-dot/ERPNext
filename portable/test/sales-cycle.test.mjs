import test from 'node:test';import assert from 'node:assert/strict';
import * as w from '../app/workspace.mjs';import {nodeStore} from '../src/node-store.mjs';
import {commercialSalesPage,commercialListCSV,salesListInput} from '../app/sales-query.mjs';
import {salesDeliveryPage,salesDeliveryInput} from '../app/sales-cycle.mjs';
import {enforceBranchScope} from '../app/branch-scope.mjs';
import {verifyExpenseArchiveAttachments} from '../app/expense-attachments.mjs';
import {blankSalesActivity} from '../app/web/sales-activity.mjs';
import {nextBillingPeriod,billingMonthPeriod,stageApplies} from '../app/web/sales-cycle-screen.mjs';
const a={tenant:'WS-11111111-2222-4333-8444-555555555555',login:'owner',role:'owner'},b={...a,tenant:'WS-22222222-3333-4444-8555-666666666666'},start='2026-11-01';
const file=text=>Buffer.from(text).toString('base64');
function setup(){
 const db=nodeStore();w.initializeWorkspace(db);w.saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'Khobar',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 w.saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});
 for(const [code,stock] of [['G',true],['S',false],['RENT',false],['MEAL',false]])w.saveItem(db,a,{code,name:code,stock,wholeUnit:stock,warehouse:stock?'MAIN':''});
 w.issueStockEntry(db,a,{requestId:'stock',date:start,purpose:'Material Receipt',differenceAccount:'5101',memo:'Synthetic',lines:[{item:'G',warehouse:'MAIN',quantity:'10',rateMinor:5000}]});
 const unit=w.registerWorkspaceRentalUnit(db,a,{requestId:'equip',number:'CR1',name:'Crane',asset:null,serviceItem:'RENT',identity:{plate:'ABC-0123',unplatedReason:null,type:'Crane',ownership:'Owned',supplier:null,sourceFrom:null,sourceTo:null,sourceDocument:null}});
 const order=(id,activity,lines,layout)=>{const body={kind:'Quotation',requestId:'q-'+id,date:start,party:'C',discount:'0',included:false,original:null,activity,lines,...(layout?{layout}:{})},q=w.issueTrade(db,a,body);return {quote:q.id,id:w.issueTrade(db,a,{...body,requestId:'o-'+id,kind:'Sales Order',original:q.id}).id};};
 return {db,rental:order('rent',{...blankSalesActivity('EquipmentRental'),plannedFrom:start,plannedTo:''},[{item:'RENT',quantity:'1',unitPrice:'35000',billingUnit:'monthly-hours'}],[{kind:'line',index:0,equipment:{id:unit.id,number:'CR1',name:'Crane',serviceItem:'RENT'}}]),supply:order('supply',blankSalesActivity('MaterialSupply'),[{item:'G',warehouse:'MAIN',quantity:'4',unitPrice:'100'}])};
}
const po=(order,requestId,number,extra={})=>({kind:'Sales Order',order,requestId,customerPO:{number,date:null,evidenceId:null,...extra}});
const list=(over={})=>({kind:'All',status:'All',query:'',from:'',to:'',page:1,activity:'All',...over});
const delivery=(db,actor,over={})=>salesDeliveryPage(w.workspaceSalesDeliverySource(db,actor),salesDeliveryInput({activity:'All',stage:'All',query:'',page:1,...over})).deliveryPage;
test('quotation, order, customer PO, monthly hours and return form one cycle',async()=>{
 const {db,rental,supply}=setup();try{
  const record=v=>w.issueAttributedWorkspaceDocument(db,a,'trade',v),evidence=(name,purpose,flow,text)=>w.attachCommercialEvidence(db,a,{requestId:name,order:rental.id,flow,purpose,name:name+'.pdf',data:file(text)});
  const scan=await evidence('po-file','CustomerPO','trade','PO scan'),first=po(rental.id,'po-1','PO-OLD');
  assert.equal(record(first).replayed,false);assert.equal(record(first).replayed,true);assert.throws(()=>record(po(rental.id,'po-1','PO-X')),/conflict/);
  record(po(rental.id,'po-2','PO-7788',{date:'2026-11-03',evidenceId:scan.id}));
  assert.throws(()=>record(po(rental.quote,'po-3','PO-1')));assert.throws(()=>record(po(rental.id,'po-4',' ')),/Invalid/);assert.throws(()=>record(po(supply.id,'po-5','PO-1',{evidenceId:scan.id})),/evidence/);
  assert.throws(()=>db.run('UPDATE w_customer_po SET number=?','X'),/Immutable/);
  assert.equal(delivery(db,a,{activity:'EquipmentRental'}).rows[0].status,'AwaitingHandover');
  const event=(serviceEvent,date,extra={})=>w.changeServiceOrderLifecycle(db,a,{kind:'Sales Order',order:rental.id,requestId:'ev-'+serviceEvent,serviceEvent,date,reference:'Ref',...extra});
  event('Handover',start,{equipmentReference:'CR1'});
  const detail=(actor=a,id=rental.id,kind='Sales Order')=>w.workspaceSalesTradeDetailSource(db,actor,{id,kind}).commercial[0];
  assert.deepEqual(nextBillingPeriod(detail(),'2026-12-31'),{from:start,to:'2026-11-30'});
  const bill=async(n,from,to,hours,charges)=>{const sheet=await evidence('hours-'+n,'CustomerTimesheet','service-progress','Hours '+n);return w.issueServiceProgress(db,a,{requestId:'bill-'+n,order:rental.id,date:to,reference:'Sheet '+n,evidenceId:scan.id,lines:[{lineIndex:0,measurement:{from,to,hours,evidenceId:sheet.id}}],...(charges?{charges}:{})});};
  const nov=await bill(1,start,'2026-11-30','260');assert.equal(nov.calculation.netMinor,3500000);
  // 35,000 / 260 x 271.50 = 36,548.08, plus the driver's meals
  const dec=await bill(2,'2026-12-01','2026-12-31','271.50',[{item:'MEAL',netMinor:45000,reference:'Driver meals'}]);assert.equal(dec.calculation.netMinor,3654808+45000);
  w.issueReceipt(db,a,{requestId:'paid',invoice:nov.id,date:'2026-12-05',amountMinor:1000000});
  for(const d of [detail(),detail(a,rental.quote,'Quotation')]){const c=d.cycle;assert.equal(c.customerPO,'PO-7788');assert.deepEqual(c.invoices.map(x=>[x.hours[0],x.workMinor,x.chargesMinor]),[['260',3500000,0],['271.5',3654808,45000]]);assert.equal(c.billedMinor,nov.calculation.totalMinor+dec.calculation.totalMinor);assert.equal(c.collectedMinor,1000000);assert.equal(c.outstandingMinor,c.billedMinor-1000000);}
  assert.deepEqual(detail().customerPOHistory.map(x=>x.number),['PO-7788','PO-OLD']);
  event('Return','2026-12-31');assert.equal(nextBillingPeriod(detail(),'2026-12-31'),null);assert.equal(delivery(db,a,{query:'abc-0123'}).rows[0].status,'Returned');event('Close','2026-12-31',{reviewed:true});
  const ids=(query,actor=a)=>{const q=salesListInput(list(query)),paged=w.workspaceSalesPagedSource(db,actor,q);const all=commercialSalesPage(w.workspaceSalesSource(db,actor,false,q),q).salesPage.rows.map(x=>x.id);if(paged?.salesPage)assert.deepEqual(paged.salesPage.rows.map(x=>x.id),all);return all.sort();};
  const rent=[nov.id,dec.id].sort();assert.deepEqual(ids({query:'PO-7788'}),rent);assert.deepEqual(ids({activity:'EquipmentRental'}),rent);assert.deepEqual(ids({activity:'MaterialSupply'}),[]);assert.deepEqual(ids({activity:'Legacy'}),[]);
  const register=w.workspaceSalesTradeSource(db,a,'Quotation').commercial.find(x=>x.id===rental.quote);assert.equal(register.customerPO,'PO-7788');assert.equal(register.outstandingMinor,detail().cycle.outstandingMinor);
  assert.match(commercialListCSV({tradePage:{rows:[register]}},true),/PO-7788/);
  const archive=w.workspaceExport(db,a);assert.equal(archive.schemaVersion,91);await verifyExpenseArchiveAttachments(archive);
  const damaged=structuredClone(archive);damaged.data.w_customer_po[0].number='FORGED';await verifyExpenseArchiveAttachments(damaged);assert.throws(()=>w.restoreWorkspace(db,b,damaged),/customer purchase order/);
  w.restoreWorkspace(db,b,archive);assert.deepEqual(detail(b).cycle,detail().cycle);assert.deepEqual(ids({query:'PO-7788'},b),rent);
 }finally{db.close();}
});
test('delivery follow-up holds only deliverable orders, per activity, and nets returns',()=>{
 const {db,rental,supply}=setup();try{
  assert.deepEqual(delivery(db,a,{activity:'MaterialSupply'}).rows.map(r=>[r.id,r.status,r.remaining]),[[supply.id,'AwaitingDelivery',4]]);assert.deepEqual(delivery(db,a).counts,{All:2,Waiting:2,Active:0,Done:0});
  const note=w.issueFulfillment(db,a,{requestId:'d1',order:supply.id,date:start,event:'Deliver',lines:[{lineIndex:0,quantity:3}]});assert.equal(delivery(db,a,{stage:'Active'}).rows[0].status,'PartialDelivery');
  w.issuePhysicalReturn(db,a,{requestId:'r1',original:note.id,date:start,reason:'Damaged',lines:[{lineIndex:0,quantity:1}]});
  const r=delivery(db,a,{query:supply.id}).rows[0];assert.deepEqual([r.ordered,r.delivered,r.returnedQuantity,r.remaining],[4,3,1,2]);
  assert.equal(delivery(db,a,{activity:'Services'}).total,0);assert.throws(()=>salesDeliveryInput({activity:'Other',stage:'All',query:'',page:1}),/Invalid/);
  const q=salesListInput(list({kind:'Physical',activity:'MaterialSupply'}));assert.deepEqual(commercialSalesPage(w.workspaceSalesSource(db,a,false,q),q).salesPage.rows.map(x=>x.salesOrder),[supply.id,supply.id]);
  assert.throws(()=>salesListInput(list({kind:'Purchase Invoice'}),true));
  const clerk={...a,role:'sales',roleProfile:{viewModules:['sales'],operations:['state','trade'],branchCodes:['OTHER'],costs:false,profits:false}};
  assert.throws(()=>enforceBranchScope(db,clerk,'trade',po(rental.id,'po','PO-1')));assert.throws(()=>w.recordCustomerPO(db,{...a,role:'viewer'},po(rental.id,'po','PO-1')));
 }finally{db.close();}
});
test('billing months follow custody and tabs follow the activity',()=>{
 const d={serviceLifecycle:{handover:{date:'2026-11-10'},returned:{date:'2026-12-20'},events:[]},progress:[]};
 assert.deepEqual(nextBillingPeriod(d,'2027-01-02'),{from:'2026-11-10',to:'2026-11-30'});assert.deepEqual(billingMonthPeriod(d,'2026-12','2027-01-02'),{from:'2026-12-01',to:'2026-12-20'});
 assert.equal(nextBillingPeriod({serviceLifecycle:{events:[]}},'2027-01-02'),null);
 assert.equal(stageApplies('salesDelivery','Services'),false);assert.equal(stageApplies('sales-rental','MaterialSupply'),false);assert.equal(stageApplies('salesDelivery','EquipmentRental'),true);assert.equal(stageApplies('sales-rental',null),true);
});
