import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,saveParty,issueAttributedWorkspaceDocument,issueReceipt,issueReturn,createWorkspaceBranch,workspaceState,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
import {businessDocumentBranches,tradeBranches,enforceBranchScope} from '../app/branch-scope.mjs';
import {serviceBranch} from '../app/service-branch-engine.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},date='2026-12-31';
test('explicit service branch persists atomically, prevents retroactive reassignment and carries order/payment/return scope',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const code of ['EAST','WEST'])createWorkspaceBranch(db,a,{requestId:'branch-'+code,code,nameAr:code,nameEn:code,city:''});
 saveItem(db,a,{code:'SVC',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 saveParty(db,a,{code:'C',kind:'Customer',name:'Buyer',vat:'',city:''});
 const scope={...a,role:'accountant',roleProfile:{branchCodes:['EAST']}};
 const cmd={requestId:'service',kind:'Sales Invoice',date,party:'C',lines:[{item:'SVC',quantity:'1',unitPrice:'100'}],discount:'0',included:false,branch:'EAST'};
 enforceBranchScope(db,scope,'invoice',cmd);
 const invoice=issueAttributedWorkspaceDocument(db,scope,'invoice',cmd);assert.equal(invoice.calculation.totalMinor,11500);assert.deepEqual(businessDocumentBranches(db,a,invoice.id),['EAST']);
 assert.equal(issueAttributedWorkspaceDocument(db,scope,'invoice',cmd).replayed,true);
 assert.throws(()=>issueAttributedWorkspaceDocument(db,a,'invoice',{...cmd,branch:'WEST'}),/branch conflict/);
 assert.throws(()=>issueAttributedWorkspaceDocument(db,scope,'invoice',{...cmd,requestId:'foreign',branch:'WEST'}),/Permission/);
 const {branch,...old}=cmd;const legacy=issueAttributedWorkspaceDocument(db,a,'invoice',{...old,requestId:'legacy'});assert.deepEqual(businessDocumentBranches(db,a,legacy.id),['MAIN']);assert.throws(()=>issueAttributedWorkspaceDocument(db,a,'invoice',{...old,requestId:'legacy',branch:'EAST'}),/branch conflict/);
 const quote=issueAttributedWorkspaceDocument(db,scope,'trade',{...cmd,requestId:'quote',kind:'Quotation',original:null});assert.deepEqual(tradeBranches(db,a,quote.id),['EAST']);
 const orderCmd={...old,requestId:'order',kind:'Sales Order',original:quote.id};enforceBranchScope(db,scope,'trade',orderCmd);
 const order=issueAttributedWorkspaceDocument(db,scope,'trade',orderCmd);assert.equal(serviceBranch(db,a,'Trade',order.id).origin,'Quotation');assert.deepEqual(tradeBranches(db,a,order.id),['EAST']);
 const converted=issueAttributedWorkspaceDocument(db,scope,'trade-invoice',{requestId:'convert',order:order.id,date});assert.equal(serviceBranch(db,a,'Document',converted.id).origin,'Order');assert.deepEqual(businessDocumentBranches(db,a,converted.id),['EAST']);
 const receipt=issueReceipt(db,scope,{requestId:'receipt',invoice:converted.id,date,amountMinor:1000});assert.deepEqual(businessDocumentBranches(db,a,receipt.id),['EAST']);
 const returned=issueReturn(db,scope,{requestId:'return',original:converted.id,date,lines:[{originalLineIndex:0,quantity:'1'}]});assert.deepEqual(businessDocumentBranches(db,a,returned.id),['EAST']);
 assert.equal(workspaceState(db,a).ledger.reduce((n,r)=>n+r.debit-r.credit,0),0);
 const archive=workspaceExport(db,a),target={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 const tamper=structuredClone(archive);tamper.data.w_service_branch[0].branch='WEST';assert.throws(()=>restoreWorkspace(db,target,tamper),/service branch audit witness/);assert.equal(workspaceState(db,target).company,null);
 restoreWorkspace(db,target,archive);assert.deepEqual(businessDocumentBranches(db,target,converted.id),['EAST']);assert.deepEqual(businessDocumentBranches(db,target,returned.id),['EAST']);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,a).ledger);
 assert.throws(()=>db.run("UPDATE w_service_branch SET branch='WEST'"),/Immutable/);
 }finally{db.close();}
});
