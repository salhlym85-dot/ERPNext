import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,hireWorkspaceEmployee,setWorkspaceCompensation,batchWorkspaceAttendance,previewWorkspacePayroll,postWorkspacePayroll,payWorkspacePayroll,reverseWorkspacePayrollPayment,workspacePayrollDetail,workspacePayrollBalances,workspacePayrollView} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'};
test('reading or settling one salary never scans the salary payments of every other month',()=>{const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const [code,name,root] of [['5201','Salary','Expense'],['2201','Payable','Liability']])createWorkspaceAccount(db,a,{code,name,root,control:'ordinary'});
 const ids=[1,2,3].map(i=>{const employee=hireWorkspaceEmployee(db,a,{requestId:'h'+i,number:'E'+i,name:'N'+i,department:'D',designation:'J',joined:'2026-02-28'}).employee;setWorkspaceCompensation(db,a,{requestId:'c'+i,employee,effective:'2026-02-28',baseMinor:280000,allowancesMinor:0});return employee;});
 batchWorkspaceAttendance(db,a,{entries:ids.map((employee,i)=>({requestId:'d'+i,employee,date:'2026-02-28',expectedRevision:0,status:'Present',workMinutes:480,overtimeMinutes:0,reason:''}))});
 const cmd={requestId:'feb',month:'2026-02',date:'2026-02-28',expenseAccount:'5201',payableAccount:'2201',policy:'calendar-day-v1',employees:ids.map(employee=>({employee,overtimeHourlyMinor:0,bonusMinor:0,deductions:[],employerContributions:[]}))};
 const run=postWorkspacePayroll(db,a,{...cmd,previewToken:previewWorkspacePayroll(db,a,cmd).previewToken}).id,scans=[];let seen=0;
 const watched={...db,rows(sql,...p){if(/h_payroll_allocation x/.test(sql)){seen++;for(const r of db.rows('EXPLAIN QUERY PLAN '+sql,...p))if(/^(SCAN|SEARCH) x\b/.test(r.detail)&&!/tenant=\? AND run=\?/.test(r.detail))scans.push(r.detail);}return db.rows(sql,...p);}};
 const pay=(requestId,date,amountMinor)=>payWorkspacePayroll(watched,a,{requestId,run,date,account:'1105',allocations:ids.map(employee=>({employee,amountMinor}))});
 const first=pay('p1','2026-03-01',4000);assert.throws(()=>pay('over','2026-03-01',6001),/exceeds outstanding/);
 reverseWorkspacePayrollPayment(watched,a,{requestId:'z1',original:first.id,date:'2026-03-02',reason:'Bank return'});pay('p2','2026-03-03',10000);assert.throws(()=>pay('again','2026-03-03',1),/exceeds outstanding/);
 assert.deepEqual(workspacePayrollBalances(watched,a,{run,page:1}).rows,[]);assert.deepEqual(workspacePayrollDetail(watched,a,{run,slipPage:1,paymentPage:1}).slips.rows.map(r=>r.remainingMinor),[0,0,0]);assert.equal(workspacePayrollView(watched,a,{page:1,month:''}).payroll.summary.remainingMinor,0);
 assert.ok(seen>=10);assert.deepEqual([...new Set(scans)],[]);
}finally{db.close();}});
