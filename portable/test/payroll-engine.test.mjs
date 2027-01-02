import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,hireWorkspaceEmployee,setWorkspaceCompensation,batchWorkspaceAttendance,recordWorkspaceAttendance,postWorkspaceJournal,workspaceState,workspacePrint} from '../app/workspace.mjs';
import {initializePayroll,postPayrollRun,postPayrollPayment,payrollState,previewPayroll} from '../app/payroll-engine.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},authority={...owner,capabilities:['payroll:post','journal:post'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',hasSourcePostings:()=>false};
function setup(db){
 initializeWorkspace(db);initializePayroll(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const [code,name,root] of [['5201','Salary Expense','Expense'],['2201','Payroll Payable','Liability'],['2202','Deduction Payable','Liability'],['2203','Employer Contribution','Liability']])createWorkspaceAccount(db,owner,{code,name,root,control:'ordinary'});
 const em=hireWorkspaceEmployee(db,owner,{requestId:'hire',number:'E1',name:'Synthetic',department:'Office',designation:'Employee',joined:'2026-02-01'}).employee;
 setWorkspaceCompensation(db,owner,{requestId:'salary',employee:em,effective:'2026-02-01',baseMinor:280000,allowancesMinor:28000});
 const entries=Array.from({length:28},(_,i)=>({requestId:'attendance-'+i,employee:em,date:'2026-02-'+String(i+1).padStart(2,'0'),expectedRevision:0,status:'Present',workMinutes:480,overtimeMinutes:i===0?60:0,reason:''}));
 batchWorkspaceAttendance(db,owner,{entries});
 return {em,entries,cmd:{requestId:'payroll-feb',month:'2026-02',date:'2026-02-28',expenseAccount:'5201',payableAccount:'2201',policy:'calendar-day-v1',employees:[{employee:em,overtimeHourlyMinor:3000,bonusMinor:10000,deductions:[{account:'2202',amountMinor:5000,reason:'Approved withholding'}],employerContributions:[{account:'2203',amountMinor:2000,reason:'Approved contribution'}]}]}};
}
test('payroll accrual, sealed aggregate journal, partial cash settlement, lock attendance and reject generic payable posting',()=>{
 const db=nodeStore();try{const {cmd,em,entries}=setup(db);const plan=previewPayroll(db,authority,cmd);assert.deepEqual(plan.totals,{grossMinor:321000,deductionMinor:5000,netMinor:316000,employerMinor:2000});
  assert.equal(db.rows('SELECT COUNT(*) n FROM g_journal')[0].n,0);
  const run=postPayrollRun(db,authority,cmd);assert.equal(postPayrollRun(db,authority,cmd).replayed,true);assert.throws(()=>postPayrollRun(db,authority,{...cmd,requestId:'new'}),/month already posted/);
  const ledger=workspaceState(db,owner).ledger;assert.equal(ledger.find(l=>l.account.startsWith('5201')).debit,323000);assert.equal(ledger.find(l=>l.account.startsWith('2201')).credit,316000);
  assert.throws(()=>postWorkspaceJournal(db,owner,{requestId:'manual',kind:'Manual Journal',date:'2026-03-01',memo:'Unauthorized',lines:[{account:'2201',debit:1,credit:0},{account:'1102',debit:0,credit:1}],original:null}),/Protected payroll/);
  assert.throws(()=>postWorkspaceJournal(db,owner,{requestId:'reverse',kind:'Reversal',date:'2026-03-01',memo:'Unauthorized',lines:[],original:run.id}),/Payroll reversal/);
  assert.throws(()=>recordWorkspaceAttendance(db,owner,{...entries[0],requestId:'correction',expectedRevision:1,reason:'Correction'}),/Payroll history locked/);
  assert.throws(()=>setWorkspaceCompensation(db,owner,{requestId:'late-salary',employee:em,effective:'2026-02-14',baseMinor:1,allowancesMinor:0}),/Payroll history locked/);
  const pay={requestId:'pay1',run:run.id,date:'2026-03-01',account:'1105',allocations:[{employee:em,amountMinor:100000}]};postPayrollPayment(db,authority,pay);assert.equal(postPayrollPayment(db,authority,pay).replayed,true);
  assert.equal(payrollState(db,authority)[0].slips[0].remainingMinor,216000);
  assert.throws(()=>postPayrollPayment(db,authority,{...pay,requestId:'too-much',allocations:[{employee:em,amountMinor:216001}]}),/exceeds outstanding/);
  postPayrollPayment(db,authority,{...pay,requestId:'pay2',allocations:[{employee:em,amountMinor:216000}]});assert.equal(payrollState(db,authority)[0].slips[0].remainingMinor,0);
  const closed=workspaceState(db,owner).ledger.find(l=>l.account.startsWith('2201'));assert.equal(closed.debit,closed.credit);
 }finally{db.close();}
});

import {postWorkspacePayroll,payWorkspacePayroll,previewWorkspacePayroll,readWorkspacePayroll,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
test('private payroll aggregate accrual/payment with exact chronological archive recovery',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 try{const {cmd,em}=setup(db);
  assert.throws(()=>previewWorkspacePayroll(db,{...owner,role:'accountant'},cmd),/Permission denied/);
  const preview=previewWorkspacePayroll(db,owner,cmd);assert.equal(preview.totals.netMinor,316000);
  const run=postWorkspacePayroll(db,owner,{...cmd,previewToken:preview.previewToken});const slip=workspacePrint(db,owner,'SLIP:'+run.id+':'+em);assert.match(slip,/Salary Statement/);assert.match(slip,/SAR 3,160.00/);assert.equal(workspacePrint(db,{...owner,role:'accountant'},'SLIP:'+run.id+':'+em),null);payWorkspacePayroll(db,owner,{requestId:'pay1',run:run.id,date:'2026-03-01',account:'1105',allocations:[{employee:em,amountMinor:100000}]});
  assert.throws(()=>readWorkspacePayroll(db,{...owner,role:'viewer'}),/Permission denied/);assert.ok(!JSON.stringify(workspaceState(db,{...owner,role:'accountant'})).includes('Synthetic'));
  const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,32);
  const tamper=structuredClone(archive);tamper.data.h_payroll_slip[0].net++;assert.throws(()=>restoreWorkspace(db,target,tamper),/Invalid HR archive parity/);assert.equal(workspaceState(db,target).company,null);
  assert.equal(restoreWorkspace(db,target,archive).restored,0);
  assert.equal(readWorkspacePayroll(db,target)[0].slips[0].remainingMinor,216000);assert.equal(workspacePrint(db,target,'SLIP:'+run.id+':'+em),slip);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);
 }finally{db.close();}
});

import {voidWorkspacePayroll} from '../app/workspace.mjs';
test('unpaid payroll void preserves original slips, unlocks revisions and permits corrected run; paid payroll cannot be voided',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 try{const {cmd,em,entries}=setup(db);
  const first=postWorkspacePayroll(db,owner,{...cmd,previewToken:previewWorkspacePayroll(db,owner,cmd).previewToken});
  const reverse={requestId:'void',original:first.id,date:'2026-02-28',reason:'Correct attendance'};
  const voided=voidWorkspacePayroll(db,owner,reverse);assert.equal(voidWorkspacePayroll(db,owner,reverse).replayed,true);
  assert.ok(workspaceState(db,owner).ledger.every(l=>l.debit===l.credit));assert.equal(readWorkspacePayroll(db,owner)[0].voided.id,voided.id);
  recordWorkspaceAttendance(db,owner,{...entries[0],requestId:'correct',expectedRevision:1,status:'Paid Leave',workMinutes:0,overtimeMinutes:0,reason:'Corrected'});
  const corrected={...cmd,requestId:'revision2'},second=postWorkspacePayroll(db,owner,{...corrected,previewToken:previewWorkspacePayroll(db,owner,corrected).previewToken});assert.equal(second.revision,2);
  const runs=readWorkspacePayroll(db,owner);assert.equal(runs[1].slips[0].details.records[0].status,'Present');assert.equal(runs[0].slips[0].details.records[0].status,'Paid Leave');
  payWorkspacePayroll(db,owner,{requestId:'settle',run:second.id,date:'2026-03-01',account:'1105',allocations:[{employee:em,amountMinor:1}]});
  assert.throws(()=>voidWorkspacePayroll(db,owner,{...reverse,requestId:'void-paid',original:second.id}),/Paid payroll/);
  const archive=workspaceExport(db,owner);assert.equal(restoreWorkspace(db,target,archive).restored,0);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);assert.equal(readWorkspacePayroll(db,target)[0].revision,2);
 }finally{db.close();}
});

test('a stale payroll preview cannot post changed attendance or a different request',()=>{
 const db=nodeStore();try{const {cmd,entries}=setup(db);
  const p=previewWorkspacePayroll(db,owner,cmd);
  recordWorkspaceAttendance(db,owner,{...entries[0],requestId:'correct-before-pay',expectedRevision:1,status:'Unpaid Leave',workMinutes:0,overtimeMinutes:0,reason:'Corrected'});
  assert.throws(()=>postWorkspacePayroll(db,owner,{...cmd,previewToken:p.previewToken}),/preview changed/);
  assert.equal(workspaceState(db,owner).journals.length,0);const p2=previewWorkspacePayroll(db,owner,cmd);
  assert.throws(()=>postWorkspacePayroll(db,owner,{...cmd,requestId:'other',previewToken:p2.previewToken}),/Invalid or expired/);
  const r=postWorkspacePayroll(db,owner,{...cmd,previewToken:p2.previewToken});
  assert.equal(postWorkspacePayroll(db,owner,{...cmd,previewToken:p2.previewToken}).id,r.id);
 }finally{db.close();}
});

import {closingPreflight} from '../app/close-preflight.mjs';
import {reverseWorkspacePayrollPayment,workspaceHRDetail} from '../app/workspace.mjs';
test('payroll payment reversal reopens exact salary, blocks duplicate and backdated correction, supports linked repayment and v58 recovery',()=>{const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};try{const {cmd,em}=setup(db),run=postWorkspacePayroll(db,owner,{...cmd,previewToken:previewWorkspacePayroll(db,owner,cmd).previewToken});
 const pay={requestId:'pay-original',run:run.id,date:'2026-03-01',account:'1105',allocations:[{employee:em,amountMinor:100000}]},original=payWorkspacePayroll(db,owner,pay);assert.equal(readWorkspacePayroll(db,owner)[0].slips[0].remainingMinor,216000);
 const correction={requestId:'pay-reverse',original:original.id,date:'2026-03-02',reason:'Bank payment cancelled'};assert.throws(()=>reverseWorkspacePayrollPayment(db,{...owner,role:'accountant'},correction),/Permission denied/);assert.throws(()=>reverseWorkspacePayrollPayment(db,owner,{...correction,date:'2026-02-28'}),/predates/);const rev=reverseWorkspacePayrollPayment(db,owner,correction);assert.equal(reverseWorkspacePayrollPayment(db,owner,correction).replayed,true);assert.throws(()=>reverseWorkspacePayrollPayment(db,owner,{...correction,requestId:'again'}),/already reversed/);assert.equal(readWorkspacePayroll(db,owner)[0].slips[0].remainingMinor,316000);assert.equal(workspaceHRDetail(db,owner,{id:em,date:'2026-03-02'}).payroll[0].paid,0);const before=closingPreflight(db,owner,{open_from:'2026-01-01',open_to:'2026-03-01'}).checks.find(c=>c.id==='PAYROLL_CONTROL'),after=closingPreflight(db,owner,{open_from:'2026-01-01',open_to:'2026-03-02'}).checks.find(c=>c.id==='PAYROLL_CONTROL');assert.equal(before.status,'PASS');assert.equal(before.metrics.subledgerMinor,216000);assert.equal(after.status,'PASS');assert.equal(after.metrics.subledgerMinor,316000);assert.throws(()=>payWorkspacePayroll(db,owner,{...pay,requestId:'backdated-repay'}),/predates/);
 const replacement=payWorkspacePayroll(db,owner,{...pay,requestId:'repaid',date:'2026-03-03',allocations:[{employee:em,amountMinor:316000}]});assert.equal(readWorkspacePayroll(db,owner)[0].slips[0].remainingMinor,0);assert.equal(workspaceHRDetail(db,owner,{id:em,date:'2026-03-03'}).payroll[0].paid,316000);assert.throws(()=>voidWorkspacePayroll(db,owner,{requestId:'void-while-paid',original:run.id,date:'2026-03-03',reason:'Review'}),/Paid payroll/);
 reverseWorkspacePayrollPayment(db,owner,{requestId:'reverse-repaid',original:replacement.id,date:'2026-03-04',reason:'Wrong settlement'});voidWorkspacePayroll(db,owner,{requestId:'void-after-correction',original:run.id,date:'2026-03-04',reason:'Correct payroll'});assert.ok(workspaceState(db,owner).ledger.every(l=>l.debit===l.credit));const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,58);assert.equal(archive.data.h_payroll_payment_reversal.length,2);const bad=structuredClone(archive);bad.data.h_payroll_payment_reversal[0].original=replacement.id;assert.throws(()=>restoreWorkspace(db,target,bad),/payroll|journal|parity/i);restoreWorkspace(db,target,archive);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);assert.deepEqual(readWorkspacePayroll(db,target)[0].paymentReversals.map(r=>r.id),[rev.id,archive.data.h_payroll_payment_reversal[1].id]);
}finally{db.close();}});

test('prepared payroll is no longer arbitrarily limited to 100 employees; split witnesses preserve exact amounts',()=>{const db=nodeStore();try{const {cmd}=setup(db),employees=cmd.employees.slice();for(let i=2;i<=101;i++){const em=hireWorkspaceEmployee(db,owner,{requestId:'hire-large-'+i,number:'L'+i,name:'Synthetic '+i,department:'Office',designation:'Employee',joined:'2026-02-28'}).employee;setWorkspaceCompensation(db,owner,{requestId:'salary-large-'+i,employee:em,effective:'2026-02-28',baseMinor:280000,allowancesMinor:0});recordWorkspaceAttendance(db,owner,{requestId:'attendance-large-'+i,employee:em,date:'2026-02-28',expectedRevision:0,status:'Present',workMinutes:480,overtimeMinutes:0,reason:''});employees.push({employee:em,overtimeHourlyMinor:0,bonusMinor:0,deductions:[],employerContributions:[]});}
 const input={...cmd,employees},preview=previewWorkspacePayroll(db,owner,input);assert.equal(preview.slips.length,101);assert.equal(preview.totals.netMinor,1316000);assert.equal(db.rows('SELECT count(*) n FROM h_payroll_preview_slip')[0].n,101);const run=postWorkspacePayroll(db,owner,{...input,previewToken:preview.previewToken});assert.equal(readWorkspacePayroll(db,owner)[0].slips.length,101);assert.equal(readWorkspacePayroll(db,owner)[0].id,run.id);assert.equal(db.rows('SELECT count(*) n FROM h_payroll_preview_slip')[0].n,0);assert.equal(workspaceState(db,owner).ledger.find(r=>r.account.startsWith('2201')).credit,1316000);
}finally{db.close();}});

import {workspacePayrollPrepare,workspacePayrollQueue,workspacePayrollPreviewPage,workspacePayrollStage,workspacePayrollExecute,workspacePayrollCancelCommand,workspacePayrollCommandStatus,workspacePayrollDetail} from '../app/workspace.mjs';
test('payroll preparer and approver are independently authorized; staged recovery and immutable approval survive archive v59',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};try{const {cmd,em}=setup(db),role=operations=>({viewModules:['payroll'],operations,costs:true,profits:false}),preparer={...owner,login:'prepare-user',role:'accountant',roleProfile:role(['payroll-read','payroll-preview'])},approver={...owner,login:'approve-user',role:'accountant',roleProfile:role(['payroll-read','payroll-post','payroll-pay'])};
 const p=workspacePayrollPrepare(db,preparer,{requestId:cmd.requestId,month:cmd.month,expenseAccount:cmd.expenseAccount,payableAccount:cmd.payableAccount,defaultOvertimeHourlyMinor:3000,overrides:cmd.employees});assert.equal(p.preparer,'prepare-user');assert.throws(()=>workspacePayrollStage(db,preparer,{path:'payroll-confirm',input:{token:p.token,requestId:p.requestId}}),/Permission denied/);assert.throws(()=>workspacePayrollQueue(db,preparer,{page:1}),/Permission denied/);
 assert.equal(workspacePayrollQueue(db,approver,{page:1}).rows[0].preparer,'prepare-user');assert.equal(workspacePayrollPreviewPage(db,approver,{token:p.token,page:1}).totals.netMinor,316000);
 const v={path:'payroll-confirm',requestId:p.requestId};workspacePayrollStage(db,approver,{path:v.path,input:{requestId:v.requestId,token:p.token}});assert.equal(workspacePayrollCommandStatus(db,approver,v).status,'staged');const r=workspacePayrollExecute(db,approver,v);assert.equal(workspacePayrollExecute(db,approver,v).replayed,true);assert.equal(workspacePayrollCommandStatus(db,approver,v).status,'posted');assert.deepEqual(workspacePayrollDetail(db,approver,{run:r.id,slipPage:1,paymentPage:1}).run.approval,{preparer:'prepare-user',approver:'approve-user',created:db.rows('SELECT created FROM h_payroll_run WHERE id=?',r.id)[0].created});
 const pending={path:'payroll-pay',requestId:'cancelled-pay'},payment={requestId:pending.requestId,run:r.id,date:'2026-02-28',account:'1105',allocations:[{employee:em,amountMinor:2000}]};workspacePayrollStage(db,approver,{path:pending.path,input:payment});workspacePayrollCancelCommand(db,approver,pending);assert.throws(()=>workspacePayrollExecute(db,approver,pending),/No staged payroll/);assert.throws(()=>workspacePayrollStage(db,approver,{path:pending.path,input:payment}),/conflict/);
 const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,59);const bad=structuredClone(archive);bad.data.h_payroll_approval[0].preparer='changed';assert.throws(()=>restoreWorkspace(db,target,bad),/approval evidence/);restoreWorkspace(db,target,archive);assert.equal(workspacePayrollDetail(db,target,{run:r.id,slipPage:1,paymentPage:1}).run.approval.preparer,'prepare-user');
 }finally{db.close();}
});

import {activateWorkspaceFiscalPeriod,previewWorkspaceFiscalClose,closeWorkspaceFiscalPeriod,readWorkspaceFiscalBalance} from '../app/workspace.mjs';
test('current-year payroll payment correction preserves prior closed fiscal balance and reconciles current liability',()=>{const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};try{const {cmd,em}=setup(db),p=previewWorkspacePayroll(db,owner,cmd),run=postWorkspacePayroll(db,owner,{...cmd,previewToken:p.previewToken}),pay=payWorkspacePayroll(db,owner,{requestId:'prior-pay',run:run.id,date:'2026-12-31',account:'1105',allocations:[{employee:em,amountMinor:100000}]});
 activateWorkspaceFiscalPeriod(db,owner,{requestId:'activate-27',expectedRevision:0,from:'2027-01-01',to:'2027-12-31'});const q=previewWorkspaceFiscalClose(db,owner,{period:'FY-2026-01-01'});assert.equal(q.blockers,0,JSON.stringify(q.review.checks.filter(x=>x.status==='BLOCK')));closeWorkspaceFiscalPeriod(db,owner,{requestId:'close-26',expectedRevision:q.revision,period:q.period,expectedPlan:q.expectedPlan,reviewMode:'manual',reportingFramework:'SA_IFRS_SME',expectedChecks:q.expectedChecks,acknowledgements:q.review.checks.filter(x=>x.status==='REVIEW').map(x=>({id:x.id,reason:'مراجعة اختبار معزول',evidence:'TEST-'+x.id}))});
 const opening=readWorkspaceFiscalBalance(db,owner,{period:'FY-2027-01-01'}).rows.find(x=>x.account.startsWith('2201'));assert.equal(opening.openingCredit,216000);assert.throws(()=>reverseWorkspacePayrollPayment(db,owner,{requestId:'invalid-old-correction',original:pay.id,date:'2026-12-31',reason:'Closed fiscal period'}),/period|date/i);
 reverseWorkspacePayrollPayment(db,owner,{requestId:'new-year-correction',original:pay.id,date:'2027-01-02',reason:'Returned transfer'});const after=readWorkspaceFiscalBalance(db,owner,{period:'FY-2027-01-01'}).rows.find(x=>x.account.startsWith('2201'));assert.equal(after.openingCredit,216000);
 const old=closingPreflight(db,owner,{open_from:'2026-01-01',open_to:'2026-12-31'}).checks.find(x=>x.id==='PAYROLL_CONTROL'),current=closingPreflight(db,owner,{open_from:'2027-01-01',open_to:'2027-01-02'}).checks.find(x=>x.id==='PAYROLL_CONTROL');assert.equal(old.metrics.subledgerMinor,216000);assert.equal(current.metrics.subledgerMinor,316000);assert.equal(current.status,'PASS');const archive=workspaceExport(db,owner);restoreWorkspace(db,target,archive);assert.deepEqual(readWorkspaceFiscalBalance(db,target,{period:'FY-2027-01-01'}),readWorkspaceFiscalBalance(db,owner,{period:'FY-2027-01-01'}));
 }finally{db.close();}});

import {workspaceExpenseView} from '../app/workspace.mjs';
test('employee expense cost center references posted payroll gross and employer cost without duplicate recognition',()=>{
 const db=nodeStore();try{const {em,cmd}=setup(db),run=postPayrollRun(db,authority,cmd);
 const view=workspaceExpenseView(db,owner,{tab:'costs',from:'2026-01-01',to:'2026-12-31'}).expenses;assert.deepEqual(view.employeeCosts.rows,[{employee:em,directMinor:0,claimMinor:0,payrollMinor:323000}]);assert.equal(view.summary.expenseNet,0);
 const limited={...owner,entitlement:{managed:true,modules:['expenses'],canWrite:true}};assert.equal(workspaceExpenseView(db,limited,{tab:'costs',from:'2026-01-01',to:'2026-12-31'}).expenses.employeeCosts.payrollVisible,false);
 assert.equal(db.rows('SELECT COUNT(*) n FROM g_journal')[0].n,1);
 }finally{db.close();}
});
