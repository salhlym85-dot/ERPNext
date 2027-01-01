import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';import {initializeWorkspace,saveCompany,postWorkspaceJournal,importWorkspaceBank,allocateWorkspaceBank,workspaceBankView,workspaceBankBalance,workspaceExport,restoreWorkspace,workspaceState} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
test('bank boundary balances preserve signed outstanding at historical cutoff despite later match and never create GL',()=>{
const db=nodeStore();try{initializeWorkspace(db);saveCompany(db,a,{name:'A',legalName:'A',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:0});
const j=postWorkspaceJournal(db,a,{requestId:'bank',kind:'Manual Journal',date:'2027-01-30',memo:'Capital',lines:[{account:'1105',debit:10000,credit:0},{account:'3100',debit:0,credit:10000}],original:null});
const statement=importWorkspaceBank(db,a,{requestId:'statement',account:'1105',date:'2027-02-02',direction:'Deposit',amountMinor:10000,reference:'BANK-1',description:'Capital'});
const v=(from,to)=>workspaceBankView(db,a,{account:'1105',from,to}).balance;
assert.equal(v('2027-01-01','2027-01-31').reviewStatus,'MissingEvidence');
const ledger=workspaceState(db,a).ledger;const evidence={requestId:'jan',account:'1105',from:'2027-01-01',to:'2027-01-31',expectedRevision:0,openingMinor:0,closingMinor:0,reference:'January bank statement'};
const ev=workspaceBankBalance(db,a,evidence);assert.equal(workspaceBankBalance(db,a,evidence).replayed,true);assert.throws(()=>workspaceBankBalance(db,a,{...evidence,requestId:'old'}),/revision/);assert.throws(()=>workspaceBankBalance(db,{...a,role:'viewer'},evidence),/Permission/);
const first=v('2027-01-01','2027-01-31');assert.equal(first.closingLedgerOutstanding,10000);assert.equal(first.reviewStatus,'BalancedWithOutstanding');
allocateWorkspaceBank(db,a,{requestId:'match',statement:statement.id,allocations:[{leg:'G:'+j.id+':0',amountMinor:10000}]});
assert.deepEqual(v('2027-01-01','2027-01-31'),first);
workspaceBankBalance(db,a,{...evidence,requestId:'feb',from:'2027-02-01',to:'2027-02-28',openingMinor:0,closingMinor:10000,reference:'February'});
assert.equal(v('2027-02-01','2027-02-28').reviewStatus,'Balanced');
workspaceBankBalance(db,a,{...evidence,requestId:'bad',expectedRevision:1,closingMinor:100,reference:'Revised evidence'});
assert.equal(v('2027-01-01','2027-01-31').reviewStatus,'Difference');assert.equal(v('2027-01-01','2027-01-31').statementRollforwardDifference,100);assert.deepEqual(workspaceState(db,a).ledger,ledger);
const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,48);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceBankView(db,b,{account:'1105',from:'2027-02-01',to:'2027-02-28'}).balance,v('2027-02-01','2027-02-28'));
}finally{db.close();}});

test('contradictory bank boundary evidence blocks fiscal close and selected financial framework must match saved policy',async()=>{const {activateWorkspaceFiscalPeriod,previewWorkspaceFiscalClose,closeWorkspaceFiscalPeriod,workspaceReportingEvent}=await import('../app/workspace.mjs');const db=nodeStore();try{initializeWorkspace(db);saveCompany(db,a,{name:'A',legalName:'A',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:0});postWorkspaceJournal(db,a,{requestId:'bank-old',kind:'Manual Journal',date:'2026-12-31',memo:'Capital',lines:[{account:'1105',debit:10000,credit:0},{account:'3100',debit:0,credit:10000}],original:null});const v={requestId:'bank-bad',account:'1105',from:'2026-01-01',to:'2026-12-31',expectedRevision:0,openingMinor:0,closingMinor:100,reference:'Bank 2026'};workspaceBankBalance(db,a,v);
 workspaceReportingEvent(db,a,{requestId:'basis',kind:'Policy',from:v.from,to:v.to,expectedRevision:0,basis:'IAS1',compareFrom:null,compareTo:null,note:'Evidence'});
 activateWorkspaceFiscalPeriod(db,a,{requestId:'activate',expectedRevision:0,from:'2027-01-01',to:'2027-12-31'});let p=previewWorkspaceFiscalClose(db,a,{period:'FY-2026-01-01'});assert.equal(p.review.checks.find(x=>x.id==='BANK_EXTERNAL').status,'BLOCK');
 workspaceBankBalance(db,a,{...v,requestId:'bank-good',expectedRevision:1,closingMinor:0});p=previewWorkspaceFiscalClose(db,a,{period:p.period});assert.equal(p.blockers,0);
 const request={requestId:'close-bank',expectedRevision:p.revision,period:p.period,expectedPlan:p.expectedPlan,reviewMode:'manual',reportingFramework:'SA_IFRS_SME',expectedChecks:p.expectedChecks,acknowledgements:p.review.checks.filter(x=>x.status==='REVIEW').map(x=>({id:x.id,reason:'isolated test review',evidence:'FIXTURE-'+x.id}))};
 assert.throws(()=>closeWorkspaceFiscalPeriod(db,a,request),/framework differs/);closeWorkspaceFiscalPeriod(db,a,{...request,reportingFramework:'SA_IFRS_FULL'});
 restoreWorkspace(db,b,workspaceExport(db,a));assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);
 }finally{db.close();}});
