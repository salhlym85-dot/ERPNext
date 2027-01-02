import test from 'node:test';import assert from 'node:assert/strict';
import {calculateMeasuredService} from '../app/web/service-usage.mjs';
import {planServiceProgress} from '../app/service-progress.mjs';
const order={kind:'Sales Order',date:'2027-01-01',invoiceDate:'2027-02-01',lines:[{item:'CRANE',quantity:'1',unitPrice:'30000',billingUnit:'monthly-hours'}],calculation:{lines:[{netMinor:3000000}]}},item=()=>({stock:false});
const measurement={from:'2027-01-01',to:'2027-01-31',hours:'271.50',evidenceId:'CE-synthetic'};
test('monthly rental hours use exact rational rather than rounded hourly price, with actual beyond estimated 260 hours',()=>{
 const x=calculateMeasuredService({billingUnit:'monthly-hours',orderedQuantity:'1',orderedNetMinor:3000000},'271.50');assert.equal(x.netMinor,3132692);assert.equal(x.hourlyRate,'115.384615');assert.equal(x.baseHours,260);
 const full=calculateMeasuredService({billingUnit:'monthly-hours',orderedQuantity:'3',orderedNetMinor:9000000},'260');assert.equal(full.netMinor,3000000);
 const plan=planServiceProgress(order,[{lineIndex:0,measurement}],[],item);assert.equal(plan.netMinor,3132692);assert.equal(plan.lines[0].measurement.evidenceId,measurement.evidenceId);assert.equal(plan.invoiceLines[0].unitPrice,'31326.92');
});
test('customer monthly evidence required, overlap/replay periods and invalid hours rejected; next month continues same order',()=>{
 const plan=planServiceProgress(order,[{lineIndex:0,measurement}],[],item);
 assert.throws(()=>planServiceProgress(order,[{lineIndex:0,netMinor:123}],[],item),/timesheet/);
 assert.throws(()=>planServiceProgress(order,[{lineIndex:0,measurement:{...measurement,evidenceId:''}}],[],item),/evidence/);
 assert.throws(()=>planServiceProgress(order,[{lineIndex:0,measurement:{...measurement,hours:'800'}}],[],item),/calendar/);
 assert.throws(()=>planServiceProgress(order,[{lineIndex:0,measurement:{...measurement,evidenceId:'CE-other'}}],[plan],item),/already billed/);
 const next={...order,invoiceDate:'2027-03-01'};assert.equal(planServiceProgress(next,[{lineIndex:0,measurement:{from:'2027-02-01',to:'2027-02-28',hours:'240.5',evidenceId:'CE-next'}}],[plan],item).netMinor,2775000);
});
test('actual fixed hourly rate uses exact contract net including discounts without forcing a monthly divisor',()=>{
 assert.equal(calculateMeasuredService({billingUnit:'actual-hours',orderedQuantity:'10',orderedNetMinor:100000},'12.25').netMinor,122500);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueTrade,invoiceTrade,issueServiceProgress,changeServiceOrderLifecycle,attachCommercialEvidence,workspaceSalesTradeDetailSource,workspaceSalesDetailSource,workspacePrint,workspaceExport,restoreWorkspace,createWorkspaceAccount,postWorkspaceJournal,workspaceAssignOrderCost,workspaceOrderProfit,workspaceExpenseTypeSave,workspaceExpenseView} from '../app/workspace.mjs';
import {verifyExpenseArchiveAttachments} from '../app/expense-attachments.mjs';
const own={tenant:'WS-10000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},restore={...own,tenant:'WS-10000002-0000-4000-8000-000000000000'};
test('actual customer timesheet, monthly linked sales invoices, documented handover/return and final reviewed close, v83 byte-proven restore',async()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,own,{name:'Test',legalName:'Actual Equipment Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 saveParty(db,own,{code:'C',kind:'Customer',name:'Customer Test',vat:'',city:''});saveItem(db,own,{code:'CRANE',name:'Equipment rental',stock:false,wholeUnit:false,warehouse:''});
 const base={requestId:'q',kind:'Quotation',date:'2026-01-01',party:'C',lines:[{item:'CRANE',quantity:'1',unitPrice:'30000',billingUnit:'monthly-hours'}],discount:'0',included:false,original:null};
 const q=issueTrade(db,own,base),so=issueTrade(db,own,{...base,kind:'Sales Order',requestId:'order',original:q.id});
 const ev=(serviceEvent,date,reference,extra={})=>changeServiceOrderLifecycle(db,own,{kind:'Sales Order',order:so.id,requestId:'event-'+serviceEvent+'-'+date,serviceEvent,date,reference,...extra});
 const proof=async(id,contents,purpose='CustomerTimesheet')=>attachCommercialEvidence(db,own,{requestId:id,order:so.id,flow:'service-progress',purpose,name:id+'.xlsx',data:Buffer.from(contents).toString('base64')});
 const p1=await proof('jan','customer issued jan 271.50'),p2=await proof('feb','customer issued feb 260'),po=await proof('po','customer purchase order','CustomerPO');
 const bill=(requestId,date,measurement)=>issueServiceProgress(db,own,{requestId,order:so.id,date,reference:'customer-'+requestId,lines:[{lineIndex:0,measurement}],evidenceId:po.id});
 const m1={from:'2026-01-01',to:'2026-01-31',hours:'271.50',evidenceId:p1.id},m2={from:'2026-02-01',to:'2026-02-28',hours:'260',evidenceId:p2.id};
 assert.throws(()=>invoiceTrade(db,own,{requestId:'full',order:so.id,date:'2026-01-31'}),/timesheet/);
 assert.throws(()=>bill('jan','2026-01-31',m1),/handover/);
 ev('Handover','2026-01-01','CUSTOMER-HANDOVER',{equipmentReference:'CRANE-001'});
 assert.throws(()=>bill('jan','2026-01-31',{...m1,evidenceId:po.id}),/timesheet evidence/);
 const i1=bill('jan','2026-01-31',m1);assert.equal(i1.calculation.netMinor,3132692);assert.equal(i1.calculation.taxMinor,469904);assert.equal(i1.calculation.totalMinor,3602596);assert.equal(bill('jan','2026-01-31',m1).replayed,true);
 assert.throws(()=>bill('duplicate','2026-02-01',m1),/already billed/);
 ev('Return','2026-02-28','CUSTOMER-RETURN');assert.throws(()=>ev('Close','2026-02-28','review',{reviewed:true}),/unbilled/);
 const i2=bill('feb','2026-02-28',m2);assert.equal(i2.calculation.netMinor,3000000);
 assert.throws(()=>bill('after-return','2026-03-31',{from:'2026-03-01',to:'2026-03-31',hours:'1',evidenceId:p2.id}),/already billed|open returned/);
 ev('Close','2026-02-28','review',{reviewed:true});
 const o=workspaceSalesTradeDetailSource(db,own,{id:so.id,kind:'Sales Order'}).commercial[0];assert.equal(o.serviceLifecycle.status,'Closed');assert.equal(o.progress.length,2);assert.equal(o.serviceCoverage.complete,true);assert.equal(o.billingComplete,true);
 const i=workspaceSalesDetailSource(db,own,{id:i1.id}).documents[0];assert.equal(i.commercialReference,so.id);assert.equal(i.lines[0].measurement.hours,'271.5');assert.equal(i.customerTimesheetEvidence.length,1);assert.equal(i.customerTimesheetEvidence[0].id,p1.id);assert.match(workspacePrint(db,own,i1.id),/115\.384615/);assert.match(workspacePrint(db,own,i1.id),/271\.5/);assert.match(workspacePrint(db,own,i1.id),/31,326\.92/);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_stock WHERE tenant=?',own.tenant)[0].n,0);
 const archive=workspaceExport(db,own);assert.equal(archive.schemaVersion,83);await verifyExpenseArchiveAttachments(archive);restoreWorkspace(db,restore,archive);
 const recovered=workspaceSalesTradeDetailSource(db,restore,{id:so.id,kind:'Sales Order'}).commercial[0];assert.equal(recovered.serviceLifecycle.status,'Closed');assert.equal(recovered.progress.length,2);assert.equal(workspacePrint(db,restore,i1.id),workspacePrint(db,own,i1.id));
 createWorkspaceAccount(db,own,{code:'5201',name:'Equipment expense',root:'Expense',control:'ordinary'});
 const j=postWorkspaceJournal(db,own,{requestId:'actual-equipment-cost',kind:'Manual Journal',date:'2026-02-28',memo:'Actual equipment cost',original:null,lines:[{account:'5201',debit:500000,credit:0},{account:'1105',debit:0,credit:500000}]});
 workspaceAssignOrderCost(db,own,{requestId:'assign-equipment-cost',order:so.id,leg:'G:'+j.id+':0',amountMinor:500000,reason:'Actual equipment cost'});
 const profit=workspaceOrderProfit(db,own,{order:so.id});assert.equal(profit.totals.revenueMinor,6132692);assert.equal(profit.totals.assignedCostMinor,500000);assert.equal(profit.totals.marginOnKnownCostsMinor,5632692);
 const archive84=workspaceExport(db,own);assert.equal(archive84.schemaVersion,84);await verifyExpenseArchiveAttachments(archive84);const restore84={...restore,tenant:'WS-10000003-0000-4000-8000-000000000000'};restoreWorkspace(db,restore84,archive84);assert.deepEqual(workspaceOrderProfit(db,restore84,{order:so.id}),profit);assert.equal(workspaceSalesTradeDetailSource(db,restore84,{id:so.id,kind:'Sales Order'}).commercial[0].serviceLifecycle.status,'Closed');
 workspaceExpenseTypeSave(db,own,{requestId:'operating-policy',account:'5201',category:'Operating',expectedRevision:0,enabled:true});
 const archive85=workspaceExport(db,own);assert.equal(archive85.schemaVersion,85);await verifyExpenseArchiveAttachments(archive85);const restore85={...restore,tenant:'WS-10000004-0000-4000-8000-000000000000'};restoreWorkspace(db,restore85,archive85);assert.deepEqual(workspaceOrderProfit(db,restore85,{order:so.id}),profit);assert.equal(workspaceSalesTradeDetailSource(db,restore85,{id:so.id,kind:'Sales Order'}).commercial[0].serviceLifecycle.status,'Closed');assert.equal(workspaceExpenseView(db,restore85,{tab:'types'}).expenses.types.find(x=>x.code==='5201').category,'Operating');
 }finally{db.close();}
});
