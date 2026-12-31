import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,hireWorkspaceEmployee,issueWorkspaceExpense,workspaceState,postWorkspaceJournal} from '../app/workspace.mjs';
import {initializeClaims,submitEmployeeClaim,decideEmployeeClaim,payEmployeeClaim,voidEmployeeClaim,employeeClaims} from '../app/employee-claim-engine.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},a={...owner,capabilities:['claim:post','journal:post','hr:read'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',hasSourcePostings:()=>false},date='2026-12-31';
function setup(db){initializeWorkspace(db);initializeClaims(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 for(const [code,name,root] of [['5201','Office Expense','Expense'],['2204','Employee Reimbursements','Liability']])createWorkspaceAccount(db,owner,{code,name,root,control:'ordinary'});
 const employee=hireWorkspaceEmployee(db,owner,{requestId:'hire',number:'EMP1',name:'Synthetic Employee',department:'Operations',designation:'Clerk',joined:'2026-01-01'}).employee;
 return {requestId:'claim',employee,date,payee:'Office Store',reference:'R-100',memo:'Office supplies',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:5000}]};}
test('employee-paid claim accrues only on approval, exact partial reimbursement and guards',()=>{
 const db=nodeStore();try{const cmd=setup(db),c=submitEmployeeClaim(db,a,cmd);assert.equal(submitEmployeeClaim(db,a,cmd).replayed,true);assert.equal(workspaceState(db,owner).journals.length,0);
  const {employee,...direct}=cmd;assert.throws(()=>issueWorkspaceExpense(db,owner,{...direct,requestId:'duplicate',account:'1105'}),/Duplicate expense receipt/);
  assert.throws(()=>payEmployeeClaim(db,a,{requestId:'premature',claim:c.id,date,account:'1105',amountMinor:1}),/exceeds/);
  const appr={requestId:'approve',claim:c.id,date,kind:'Approve',payableAccount:'2204',reason:'Receipt reviewed'},d=decideEmployeeClaim(db,a,appr);assert.equal(decideEmployeeClaim(db,a,appr).replayed,true);
  assert.equal(workspaceState(db,owner).ledger.find(l=>l.account.startsWith('2204')).credit,5000);
  assert.throws(()=>postWorkspaceJournal(db,owner,{requestId:'bypass',kind:'Manual Journal',date,memo:'Wrong',original:null,lines:[{account:'2204',debit:1,credit:0},{account:'1102',debit:0,credit:1}]}),/Protected employee reimbursement/);
  const pay={requestId:'pay',claim:c.id,date,account:'1105',amountMinor:2000};payEmployeeClaim(db,a,pay);assert.equal(payEmployeeClaim(db,a,pay).replayed,true);assert.equal(employeeClaims(db,a)[0].remainingMinor,3000);
  assert.throws(()=>payEmployeeClaim(db,a,{...pay,requestId:'too-much',amountMinor:3001}),/exceeds/);assert.throws(()=>voidEmployeeClaim(db,a,{requestId:'void',claim:c.id,date,reason:'Void'}),/Paid claim/);
  payEmployeeClaim(db,a,{...pay,requestId:'last',amountMinor:3000});assert.equal(employeeClaims(db,a)[0].remainingMinor,0);
  const ctl=workspaceState(db,owner).ledger.find(l=>l.account.startsWith('2204'));assert.equal(ctl.credit,ctl.debit);
 }finally{db.close();}
});

import {submitWorkspaceClaim,decideWorkspaceClaim,payWorkspaceClaim,voidWorkspaceClaim,readWorkspaceClaims,workspaceExport,restoreWorkspace,workspacePrint} from '../app/workspace.mjs';
test('owner-only employee expense claims and approval/payment/void replay exact with archive',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 try{const cmd=setup(db);
  assert.throws(()=>submitWorkspaceClaim(db,{...owner,role:'accountant'},cmd),/Permission denied/);
  const c=submitWorkspaceClaim(db,owner,cmd);
  decideWorkspaceClaim(db,owner,{requestId:'approve',claim:c.id,date,kind:'Approve',payableAccount:'2204',reason:'Reviewed'});
  const payment=payWorkspaceClaim(db,owner,{requestId:'partial',claim:c.id,date,account:'1105',amountMinor:2000});assert.match(workspacePrint(db,owner,payment.id),/Employee Reimbursement Voucher/);assert.match(workspacePrint(db,owner,payment.id),/SAR 20.00/);assert.equal(workspacePrint(db,{...owner,role:'viewer'},payment.id),null);
  const c2=submitWorkspaceClaim(db,owner,{...cmd,requestId:'claim2',reference:'R-200'});decideWorkspaceClaim(db,owner,{requestId:'approve2',claim:c2.id,date,kind:'Approve',payableAccount:'2204',reason:'Reviewed'});voidWorkspaceClaim(db,owner,{requestId:'void2',claim:c2.id,date,reason:'Cancelled'});
  const c3=submitWorkspaceClaim(db,owner,{...cmd,requestId:'claim3',reference:'R-300'});decideWorkspaceClaim(db,owner,{requestId:'reject3',claim:c3.id,date,kind:'Reject',reason:'Not reimbursable'});
  assert.throws(()=>readWorkspaceClaims(db,{...owner,role:'viewer'}),/Permission denied/);
  const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,24);
  const bad=structuredClone(archive);bad.data.h_claim_payment[0].amount++;assert.throws(()=>restoreWorkspace(db,target,bad),/Invalid claim archive event parity/);assert.equal(workspaceState(db,target).company,null);
  assert.equal(restoreWorkspace(db,target,archive).restored,0);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);assert.equal(readWorkspaceClaims(db,target).find(r=>r.id===c.id).remainingMinor,3000);
 }finally{db.close();}
});
