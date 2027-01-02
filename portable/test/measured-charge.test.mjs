import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueTrade,issueServiceProgress,changeServiceOrderLifecycle,attachCommercialEvidence,workspaceSalesTradeDetailSource,workspaceSalesDetailSource,workspacePrint,workspaceExport,restoreWorkspace,workspaceOrderProfit,registerWorkspaceRentalUnit} from '../app/workspace.mjs';
import {verifyExpenseArchiveAttachments} from '../app/expense-attachments.mjs';
import {documentTerms} from '../app/web/commercial-roles.mjs';
const own={tenant:'WS-20000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},restore={...own,tenant:'WS-20000002-0000-4000-8000-000000000000'};
test('customer monthly evidence and approved billable extras share one invoice, not an internal expense; guarded archive v86',async()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,own,{name:'Test',legalName:'Equipment Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});saveParty(db,own,{code:'C',kind:'Customer',name:'Customer',vat:'',city:'Khobar'});
 for(const [code,name,stock] of [['CRANE','Equipment rental',false],['DIESEL','Diesel service',false],['MOB','Mobilization',false],['MATERIAL','Stock material',true]])saveItem(db,own,{code,name,stock,wholeUnit:stock,warehouse:stock?'MAIN':''});
 const quote={requestId:'q',date:'2026-01-01',kind:'Quotation',party:'C',lines:[{item:'CRANE',quantity:'1',unitPrice:'30000',billingUnit:'monthly-hours'}],original:null,discount:'0',included:false,printDetails:documentTerms('Quotation',{invoiceAddress:'Approved billing location',deliveryAddress:'Approved delivery site',paymentDays:30})};
 const q=issueTrade(db,own,quote),cmd={...quote,requestId:'so',kind:'Sales Order',original:q.id,printDetails:documentTerms('Sales Order',quote.printDetails,{fromQuotation:true})};
 assert.throws(()=>issueTrade(db,own,{...cmd,printDetails:{...cmd.printDetails,deliveryAddress:'Changed without acceptance'}}),/preserve accepted quotation/);
 const so=issueTrade(db,own,cmd);assert.match(workspacePrint(db,own,so.id),/Approved billing location/);assert.match(workspacePrint(db,own,so.id),/Approved delivery site/);
 const ev=(serviceEvent,date,reference,extra={})=>changeServiceOrderLifecycle(db,own,{kind:'Sales Order',order:so.id,requestId:'event-'+serviceEvent+'-'+date,serviceEvent,date,reference,...extra});
 ev('Handover','2026-01-01','CUSTOMER-HANDOVER',{equipmentReference:'CRANE-001'});
 const proof=async(id)=>attachCommercialEvidence(db,own,{requestId:id,order:so.id,flow:'service-progress',purpose:'CustomerTimesheet',name:id+'.xlsx',data:Buffer.from(id).toString('base64')});
 const p1=await proof('jan'),p2=await proof('feb'),m1={from:'2026-01-01',to:'2026-01-31',hours:'271.50',evidenceId:p1.id},m2={from:'2026-02-01',to:'2026-02-28',hours:'260',evidenceId:p2.id};
 const base={requestId:'jan-invoice',order:so.id,date:'2026-01-31',reference:'JAN',lines:[{lineIndex:0,measurement:m1}]},charges=[{item:'DIESEL',netMinor:12500,reference:'CUSTOMER-JAN-DIESEL'},{item:'MOB',netMinor:25000,reference:'CUSTOMER-MOB-1'}];
 assert.throws(()=>issueServiceProgress(db,own,{...base,charges:[{...charges[0],item:'CRANE'}]}),/separate non-stock/);
 assert.throws(()=>issueServiceProgress(db,own,{...base,charges:[{...charges[0],item:'MATERIAL'}]}),/separate non-stock/);
 assert.throws(()=>issueServiceProgress(db,own,{...base,charges:[charges[0],{...charges[1],reference:'customer-jan-diesel'}]}),/already billed/);
 const v={...base,charges},i1=issueServiceProgress(db,own,v);assert.equal(i1.calculation.netMinor,3170192);assert.equal(i1.calculation.taxMinor,475529);assert.equal(i1.calculation.totalMinor,3645721);assert.equal(i1.calculation.lines.length,3);
 assert.equal(issueServiceProgress(db,own,v).replayed,true);assert.throws(()=>issueServiceProgress(db,own,{...v,charges:[{...charges[0],netMinor:13000}]}),/conflict/i);
 const i=workspaceSalesDetailSource(db,own,{id:i1.id}).documents[0];assert.equal(i.lines[0].measurement.hours,'271.5');assert.equal(i.lines[1].name,'Diesel service · CUSTOMER-JAN-DIESEL');assert.equal(i.lines[2].name,'Mobilization · CUSTOMER-MOB-1');assert.match(workspacePrint(db,own,i1.id),/CUSTOMER-JAN-DIESEL/);assert.equal(db.rows('SELECT COUNT(*) n FROM p_stock WHERE tenant=?',own.tenant)[0].n,0);
 ev('Return','2026-02-28','CUSTOMER-RETURN');
 const feb={requestId:'feb-invoice',order:so.id,date:'2026-02-28',reference:'FEB',lines:[{lineIndex:0,measurement:m2}]};
 assert.throws(()=>issueServiceProgress(db,own,{...feb,charges:[{...charges[0],reference:'customer-jan-diesel'}]}),/already billed/);
 issueServiceProgress(db,own,{...feb,charges:[{...charges[0],reference:'CUSTOMER-FEB-DIESEL'}]});ev('Close','2026-02-28','review',{reviewed:true});
 const o=workspaceSalesTradeDetailSource(db,own,{id:so.id,kind:'Sales Order'}).commercial[0];assert.equal(o.serviceLifecycle.status,'Closed');assert.equal(o.progress[0].result.charges.length,2);assert.equal(o.orderProfit.totals.revenueMinor,6182692);assert.equal(o.orderProfit.totals.assignedCostMinor,0);
 assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl WHERE tenant=?',own.tenant)[0].n,0);
 const archive=workspaceExport(db,own);assert.equal(archive.schemaVersion,86);await verifyExpenseArchiveAttachments(archive);restoreWorkspace(db,restore,archive);assert.deepEqual(workspaceOrderProfit(db,restore,{order:so.id}),workspaceOrderProfit(db,own,{order:so.id}));assert.equal(workspacePrint(db,restore,i1.id),workspacePrint(db,own,i1.id));
 // A tenant may contain both v86 measured invoice charges/addresses and v87
 // quotation layout. Highest metadata version must recover both unchanged.
 const equipment=registerWorkspaceRentalUnit(db,own,{requestId:'equipment-source87',number:'EQ-87',name:'Crane',asset:null,serviceItem:'CRANE'});
 const layout=[{kind:'section',text:'Equipment package'},{kind:'line',index:0,equipment:{id:equipment.id,number:'EQ-87',name:'Crane',serviceItem:'CRANE'}},{kind:'note',text:'Customer-facing note'}];
 const q87=issueTrade(db,own,{...quote,requestId:'q87',layout}),so87=issueTrade(db,own,{...cmd,requestId:'so87',original:q87.id,layout});
 const archive87=workspaceExport(db,own);assert.equal(archive87.schemaVersion,87);await verifyExpenseArchiveAttachments(archive87);
 const target87={...restore,tenant:'WS-20000003-0000-4000-8000-000000000000'};restoreWorkspace(db,target87,archive87);
 assert.deepEqual(workspaceSalesTradeDetailSource(db,target87,{id:so87.id,kind:'Sales Order'}).commercial[0].command.layout,layout);assert.deepEqual(workspaceOrderProfit(db,target87,{order:so.id}),workspaceOrderProfit(db,own,{order:so.id}));assert.equal(workspacePrint(db,target87,i1.id),workspacePrint(db,own,i1.id));assert.match(workspacePrint(db,target87,so87.id),/Customer-facing note/);
 }finally{db.close();}
});
