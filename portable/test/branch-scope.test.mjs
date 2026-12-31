import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,saveParty,issueStockEntry,issueInvoice,issueReceipt,issueTrade,workspaceState,createWorkspaceBranch,createWorkspaceBranchWarehouse} from '../app/workspace.mjs';
import {businessDocumentBranches,tradeBranches,branchesForWarehouseInput,branchScopeAllows,projectBranchState} from '../app/branch-scope.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},date='2026-12-31';
test('branch source evidence uses both warehouse legs, actual linked invoices and explicit MAIN services',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 createWorkspaceBranch(db,a,{requestId:'branch',code:'EAST',nameAr:'الشرق',nameEn:'East',city:''});
 createWorkspaceBranchWarehouse(db,a,{requestId:'warehouse',branch:'EAST',warehouse:'EAST-W',name:'East warehouse'});
 saveItem(db,a,{code:'A',name:'Goods',stock:true,wholeUnit:true,warehouse:'MAIN'});
 saveItem(db,a,{code:'SVC',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 saveParty(db,a,{code:'C',kind:'Customer',name:'Buyer',vat:'',city:''});
 issueStockEntry(db,a,{requestId:'initial',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Opening',lines:[{item:'A',warehouse:'MAIN',quantity:'5',rateMinor:4321}]});
 const transfer={requestId:'transfer',date,purpose:'Material Transfer',differenceAccount:null,memo:'Transfer',lines:[{item:'A',fromWarehouse:'MAIN',toWarehouse:'EAST-W',quantity:'3'}]};
 const t=issueStockEntry(db,a,transfer);assert.deepEqual(businessDocumentBranches(db,a,t.id),['EAST','MAIN']);assert.deepEqual(branchesForWarehouseInput(db,a,transfer),['EAST','MAIN']);
 const invoice={requestId:'east-invoice',kind:'Sales Invoice',date,party:'C',lines:[{item:'A',quantity:'1',unitPrice:'100',warehouse:'EAST-W'}],discount:'0',included:false};
 const sold=issueInvoice(db,a,invoice);assert.deepEqual(businessDocumentBranches(db,a,sold.id),['EAST']);
 const receipt=issueReceipt(db,a,{requestId:'receipt',date,invoice:sold.id,amountMinor:11500});assert.deepEqual(businessDocumentBranches(db,a,receipt.id),['EAST']);
 const order=issueTrade(db,a,{...invoice,requestId:'order',kind:'Sales Order',original:null});assert.deepEqual(tradeBranches(db,a,order.id),['EAST']);
 const service=issueInvoice(db,a,{...invoice,requestId:'service',lines:[{item:'SVC',quantity:'1',unitPrice:'100'}]});assert.deepEqual(businessDocumentBranches(db,a,service.id),['MAIN']);
 const scoped={...a,roleProfile:{branchCodes:['EAST']}};
 assert.equal(branchScopeAllows(scoped,businessDocumentBranches(db,a,sold.id)),true);
 assert.equal(branchScopeAllows(scoped,businessDocumentBranches(db,a,t.id)),false);
 assert.equal(branchScopeAllows(scoped,businessDocumentBranches(db,a,service.id)),false);
 assert.equal(branchScopeAllows(scoped,businessDocumentBranches(db,{...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},sold.id)),false);
 assert.equal(branchScopeAllows(scoped,branchesForWarehouseInput(db,a,{lines:[{warehouse:'MISSING'}]})),false);
 }finally{db.close();}
});

test('large branch state projection uses a bounded source snapshot and retains only authorized real documents',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 createWorkspaceBranch(db,a,{requestId:'branch',code:'EAST',nameAr:'الشرق',nameEn:'East',city:''});
 createWorkspaceBranchWarehouse(db,a,{requestId:'warehouse',branch:'EAST',warehouse:'EAST-W',name:'East warehouse'});
 saveItem(db,a,{code:'A',name:'Goods',stock:true,wholeUnit:true,warehouse:'EAST-W'});
 saveItem(db,a,{code:'SVC',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 saveParty(db,a,{code:'C',kind:'Customer',name:'Buyer',vat:'',city:''});
 issueStockEntry(db,a,{requestId:'initial',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Opening',lines:[{item:'A',warehouse:'EAST-W',quantity:'250',rateMinor:4321}]});
 const eastIds=new Set();
 for(let i=0;i<200;i++){
  const east=i%2===0;
  const r=issueInvoice(db,a,{requestId:'sale-'+i,kind:'Sales Invoice',date,party:'C',lines:[{item:east?'A':'SVC',quantity:'1',unitPrice:'100',...(east?{warehouse:'EAST-W'}:{})}],discount:'0',included:false});
  if(east)eastIds.add(r.id);
 }
 const st=workspaceState(db,a),scoped={...a,role:'accountant',roleProfile:{branchCodes:['EAST']}};
 let calls=0;const counted={...db,rows:(...x)=>{calls++;return db.rows(...x);}};
 const filtered=projectBranchState(counted,scoped,st);
 assert.equal(filtered.documents.filter(d=>d.kind==='Sales Invoice').length,100);
 assert.ok(filtered.documents.filter(d=>d.kind==='Sales Invoice').every(d=>eastIds.has(d.id)));
 assert.equal(filtered.stocks[0].qty,150);assert.equal(filtered.ledger.length,0);
 assert.ok(calls<=20,'Source/boundary projection must not make per-document SQL queries: '+calls);
 }finally{db.close();}
});
