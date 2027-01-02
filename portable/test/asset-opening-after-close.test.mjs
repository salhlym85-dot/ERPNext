import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,postWorkspaceJournal,registerWorkspaceAsset,depreciateWorkspaceAsset,readWorkspaceAssets,activateWorkspaceFiscalPeriod,previewWorkspaceFiscalClose,closeWorkspaceFiscalPeriod,workspaceExport,restoreWorkspace,workspaceState} from '../app/workspace.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'},third={...owner,tenant:'WS-00000003-0000-4000-8000-000000000000'};
const base={residualMinor:0,expenseAccount:'5301'};
// 2025 holds one managed asset and one opening asset that is not registered yet.
function closedYear(db){
 initializeWorkspace(db);saveCompany(db,owner,{name:'Assets',legalName:'Assets',vat:'',city:'',openFrom:'2025-01-01',openTo:'2025-12-31',taxRateBps:1500});
 for(const [code,name,root] of [['1501','Equipment','Asset'],['1502','Accumulated','Asset'],['1531','Vehicles','Asset'],['1532','Vehicles accumulated','Asset'],['5301','Depreciation','Expense']])createWorkspaceAccount(db,owner,{code,name,root,control:'ordinary'});
 const opening=postWorkspaceJournal(db,owner,{requestId:'open',kind:'Opening Balance',date:'2025-01-01',memo:'Opening',original:null,lines:[{account:'1105',debit:1000000,credit:0},{account:'1531',debit:500000,credit:0},{account:'1532',debit:0,credit:100000},{account:'3100',debit:0,credit:1400000}]});
 registerWorkspaceAsset(db,owner,{...base,requestId:'first',number:'A1',name:'Managed',date:'2025-12-01',startMonth:'2026-01',months:10,costMinor:100000,openingAccumulatedMinor:0,costAccount:'1501',accumulatedAccount:'1502',source:'Paid Acquisition',paymentAccount:'1105',payee:'Vendor',reference:'R1',taxTreatment:'gross-no-input-vat'});
 activateWorkspaceFiscalPeriod(db,owner,{requestId:'year-26',expectedRevision:0,from:'2026-01-01',to:'2026-12-31'});
 const p=previewWorkspaceFiscalClose(db,owner,{period:'FY-2025-01-01'});assert.equal(p.blockers,0,JSON.stringify(p.review.checks.filter(x=>x.status==='BLOCK')));
 assert.equal(p.review.checks.find(x=>x.id==='ASSET_CONTROL').status,'PASS');
 closeWorkspaceFiscalPeriod(db,owner,{requestId:'close-25',expectedRevision:p.revision,period:p.period,expectedPlan:p.expectedPlan,reviewMode:'manual',reportingFramework:'SA_IFRS_SME',expectedChecks:p.expectedChecks,acknowledgements:p.review.checks.filter(x=>x.status==='REVIEW').map(x=>({id:x.id,reason:'Isolated fixture review',evidence:'FIXTURE-'+x.id}))});
 return {...base,requestId:'late',number:'V1',name:'Vehicle',date:'2025-01-01',startMonth:'2026-01',months:40,costMinor:500000,openingAccumulatedMinor:100000,costAccount:'1531',accumulatedAccount:'1532',source:'Existing Opening',sourceJournal:opening.id};
}
test('opening asset adopted after its year was closed keeps the archive restorable',()=>{
 const db=nodeStore();try{const v=closedYear(db);
  restoreWorkspace(db,third,workspaceExport(db,owner));
  const late=registerWorkspaceAsset(db,owner,v);
  depreciateWorkspaceAsset(db,owner,{requestId:'late-1',asset:late.id,period:1,date:'2026-01-31'});
  restoreWorkspace(db,target,workspaceExport(db,owner));
  assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);
  assert.equal(readWorkspaceAssets(db,target).find(r=>r.row.id===late.id).accumulated,110000);
 }finally{db.close();}
});
test('archived close review must still list every asset account managed before the close',()=>{
 const db=nodeStore();try{const v=closedYear(db);registerWorkspaceAsset(db,owner,v);
  const bad=workspaceExport(db,owner),e=bad.data.w_fiscal_event.find(x=>x.kind==='Close'),input=JSON.parse(e.input),report=JSON.parse(input.expectedChecks);
  report.checks.find(x=>x.id==='ASSET_CONTROL').metrics.accounts=[];input.expectedChecks=JSON.stringify(report);e.input=JSON.stringify(input);
  assert.throws(()=>restoreWorkspace(db,target,bad),/Invalid archived asset control parity/);
  assert.equal(workspaceState(db,target).company,null);
 }finally{db.close();}
});
