import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueTrade,invoiceTrade,issueServiceProgress,workspaceState,workspacePrint,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
import {businessDocumentBranches} from '../app/branch-scope.mjs';
const a={tenant:'WS-00000110-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000111-0000-4000-8000-000000000000'},date='2026-12-31';
function fixture(){
 const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,{name:'Contract',legalName:'شركة مقاولات',vat:'312345678901233',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'S',name:'Contract works',stock:false,wholeUnit:false,warehouse:''});
 const order=issueTrade(db,a,{requestId:'contract',kind:'Sales Order',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'85000'}],discount:'0',included:false,original:null});
 return {db,order};
}
test('service milestones against 85,000 SAR order, two independent invoices exact 97,750, no stock or duplicate',()=>{
 const {db,order}=fixture();
 try{
  const cmd={requestId:'stage1',order:order.id,date,reference:'Milestone 1',lines:[{lineIndex:0,netMinor:4000000}]};
  const first=issueServiceProgress(db,a,cmd);assert.equal(first.calculation.totalMinor,4600000);
  assert.equal(issueServiceProgress(db,a,cmd).replayed,true);assert.throws(()=>issueServiceProgress(db,a,{...cmd,reference:'Changed'}),/conflict/);
  assert.throws(()=>invoiceTrade(db,a,{requestId:'full',order:order.id,date}),/linked partial/);
  assert.throws(()=>issueServiceProgress(db,a,{...cmd,requestId:'excess',lines:[{lineIndex:0,netMinor:4500001}]}),/exceeds/);
  const second=issueServiceProgress(db,a,{...cmd,requestId:'stage2',reference:'Milestone 2',lines:[{lineIndex:0,netMinor:4500000}]});
  assert.equal(second.calculation.totalMinor,5175000);assert.equal(first.calculation.totalMinor+second.calculation.totalMinor,9775000);
  assert.deepEqual(businessDocumentBranches(db,a,first.id),['MAIN']);
  const s=workspaceState(db,a);assert.equal(s.stocks.length,0);assert.equal(s.documents.length,2);assert.equal(s.commercial[0].progress.length,2);assert.equal(s.commercial[0].progress[1].result.remaining[0],0);
  assert.match(workspacePrint(db,a,second.id),/Milestone 2/);assert.match(workspacePrint(db,a,second.id),/NOT A TAX INVOICE/);
  const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,37);assert.equal(restoreWorkspace(db,b,archive).restored,2);
  assert.deepEqual(workspaceState(db,b).ledger,s.ledger);assert.deepEqual(workspaceState(db,b).commercial[0].progress,s.commercial[0].progress);
 }finally{db.close();}
});
test('service progress archive tampering is rejected and rolls back all target rows',()=>{
 const {db,order}=fixture();try{
 const cmd={requestId:'stage1',order:order.id,date,reference:'Milestone',lines:[{lineIndex:0,netMinor:10000}]};
 issueServiceProgress(db,a,cmd);const bad=workspaceExport(db,a);bad.data.w_service_progress[0].reference='Different';assert.throws(()=>restoreWorkspace(db,b,bad),/progress/);assert.equal(workspaceState(db,b).company,null);
 assert.throws(()=>issueServiceProgress(db,{...a,role:'viewer'},{...cmd,requestId:'bad'}),/Permission/);
 }finally{db.close();}
});
import {createWorkspaceBranch,issueAttributedWorkspaceDocument,issueWorkspacePriceNote,workspaceSalesFormSource,workspaceCreateConfirmation,workspaceListConfirmations} from '../app/workspace.mjs';
test('progress and price note inherit the exact original service branch, including after replay; sales staff see only permitted branch choices',()=>{
 const {db}=fixture();try{
  for(const c of ['EAST','WEST'])createWorkspaceBranch(db,a,{requestId:'branch-'+c,code:c,nameAr:c,nameEn:c,city:''});
  const branchActor={...a,role:'accountant',roleProfile:{branchCodes:['EAST'],viewModules:['sales','accounting'],costs:true,profits:true,operations:['service-progress','price-note','state']}};
  const order=issueAttributedWorkspaceDocument(db,a,'trade',{requestId:'east-contract',kind:'Sales Order',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'1000'}],discount:'0',included:false,original:null,branch:'EAST'});
  const cmd={requestId:'east-progress',order:order.id,date,reference:'East stage',lines:[{lineIndex:0,netMinor:10000}]};
  const p=issueServiceProgress(db,branchActor,cmd);
  assert.deepEqual(businessDocumentBranches(db,a,p.id),['EAST']);
  const credit=issueWorkspacePriceNote(db,branchActor,{requestId:'east-credit',original:p.id,date,direction:'Credit',lines:[{originalLineIndex:0,netMinor:1000}],reason:'East adjustment'});
  assert.deepEqual(businessDocumentBranches(db,a,credit.id),['EAST']);
  const west={...branchActor,roleProfile:{...branchActor.roleProfile,branchCodes:['WEST']}};
  assert.throws(()=>issueServiceProgress(db,west,{...cmd,requestId:'west'}),/Permission/);
  assert.throws(()=>issueWorkspacePriceNote(db,west,{requestId:'west-credit',original:p.id,date,direction:'Credit',lines:[{originalLineIndex:0,netMinor:100}],reason:'West'}),/Permission/);
  const staff={...branchActor,role:'sales'};assert.deepEqual(workspaceSalesFormSource(db,staff).salesBranches,[{code:'EAST',name:'EAST'}]);
  const archive=workspaceExport(db,a);restoreWorkspace(db,b,archive);assert.deepEqual(businessDocumentBranches(db,b,credit.id),['EAST']);
 }finally{db.close();}
});
test('historical signed balance confirmation includes new service progress and price adjustment audit events',()=>{
 const {db,order}=fixture();try{
  const p=issueServiceProgress(db,a,{requestId:'confirm-progress',order:order.id,date,reference:'Stage',lines:[{lineIndex:0,netMinor:10000}]});
  issueWorkspacePriceNote(db,a,{requestId:'confirm-credit',original:p.id,date,direction:'Credit',lines:[{originalLineIndex:0,netMinor:1000}],reason:'Reduction'});
  const request={requestId:'confirm-balance',code:'C',kind:'Customer',asOf:date,attention:'Accounts',returnTo:'accounts@example.invalid',language:'both'};
  const letter=workspaceCreateConfirmation(db,a,request);assert.equal(letter.balanceMinor,10350);
  const archive=workspaceExport(db,a);restoreWorkspace(db,b,archive);assert.equal(workspaceListConfirmations(db,b,{code:'C',kind:'Customer',page:1}).rows[0].balanceMinor,10350);
 }finally{db.close();}
});
import {issueFulfillment,issueStockEntry,workspaceSalesTradeSource} from '../app/workspace.mjs';
test('mixed material/service order bills independently across milestones and deliveries, exact VAT, FIFO and restoration',()=>{
 const {db}=fixture();try{
  saveItem(db,a,{code:'G',name:'Goods',stock:true,wholeUnit:true,warehouse:'MAIN'});
  issueStockEntry(db,a,{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Fixture',lines:[{item:'G',warehouse:'MAIN',quantity:'5',rateMinor:4000}]});
  const order=issueTrade(db,a,{requestId:'mixed',kind:'Sales Order',date,party:'C',lines:[{item:'G',warehouse:'MAIN',quantity:'2',unitPrice:'100'},{item:'S',quantity:'1',unitPrice:'1000'}],discount:'0',included:false,original:null});
  const sp={requestId:'service1',order:order.id,date,reference:'Service stage one',lines:[{lineIndex:1,netMinor:50000}]};
  const first=issueServiceProgress(db,a,sp);assert.equal(first.calculation.totalMinor,57500);
  assert.throws(()=>issueServiceProgress(db,a,{...sp,requestId:'bad-stock',lines:[{lineIndex:0,netMinor:100}]}),/Invalid/);
  assert.throws(()=>invoiceTrade(db,a,{requestId:'duplicate',order:order.id,date}),/requires/);
  const physical={requestId:'deliver',order:order.id,date,event:'Deliver',lines:[{lineIndex:0,quantity:1}]};
  const d=issueFulfillment(db,a,physical);assert.equal(d.kind,'Delivery Note');assert.throws(()=>issueFulfillment(db,a,{...physical,requestId:'bad-service',lines:[{lineIndex:1,quantity:1}]}),/physical/);
  const one=issueFulfillment(db,a,{...physical,requestId:'bill',event:'Bill'});assert.equal(one.calculation.totalMinor,11500);
  issueServiceProgress(db,a,{...sp,requestId:'service2',reference:'Service stage two'});
  const mid=workspaceSalesTradeSource(db,a,'Sales Order').commercial.find(x=>x.id===order.id);assert.equal(mid.billingComplete,false);assert.equal(mid.progressStatus,'ServiceComplete');
  issueFulfillment(db,a,{...physical,requestId:'deliver2'});const two=issueFulfillment(db,a,{...physical,requestId:'bill2',event:'Bill'});assert.equal(two.calculation.totalMinor,11500);
  const after=workspaceState(db,a);assert.equal(after.stocks[0].qty,3);assert.equal(after.stocks[0].value,12000);
  assert.equal(after.commercial.find(x=>x.id===order.id).billingComplete,true);
  assert.equal(workspaceSalesTradeSource(db,a,'Sales Order').commercial.find(x=>x.id===order.id).billingComplete,true);
  assert.equal(after.documents.filter(d=>d.kind==='Sales Invoice').reduce((n,d)=>n+d.calculation.totalMinor,0),138000);
  assert.equal(after.ledger.reduce((n,x)=>n+x.debit-x.credit,0),0);
  const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,38);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceState(db,b).ledger,after.ledger);assert.deepEqual(workspaceState(db,b).stocks,after.stocks);
 }finally{db.close();}
});
