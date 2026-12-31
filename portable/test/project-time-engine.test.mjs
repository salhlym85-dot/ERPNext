import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,hireWorkspaceEmployee,updateWorkspaceEmployment} from '../app/workspace.mjs';
import {createProject,setProjectStatus} from '../app/project-engine.mjs';
import {initializeProjectTime,createProjectTask,setTaskStatus,recordProjectTime,voidProjectTime,projectTimes} from '../app/project-time-engine.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},a={...owner,capabilities:['project:post','project:read','project:time','hr:read']};
const day='2026-12-31';
function setup(db){initializeWorkspace(db);initializeProjectTime(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:day,taxRateBps:1500});
 const employee=hireWorkspaceEmployee(db,owner,{requestId:'hire',number:'E1',name:'Synthetic',department:'Operations',designation:'Technician',joined:'2026-01-01'}).employee;
 const p=createProject(db,a,{requestId:'p1',number:'P1',name:'Project',customer:'',start:'2026-01-01',end:day,budgetMinor:100000}),q=createProject(db,a,{requestId:'p2',number:'P2',name:'Project2',customer:'',start:'2026-01-01',end:day,budgetMinor:200000});
 const t=createProjectTask(db,a,{requestId:'t1',project:p.id,name:'Task',dueDate:day,estimateMinutes:480}),u=createProjectTask(db,a,{requestId:'t2',project:q.id,name:'Task2',dueDate:day,estimateMinutes:480});
 return {employee,p,q,t,u};}
test('project time prevents cross-project employee overlaps, exact estimates no GL and explicit void',()=>{
 const db=nodeStore();try{const {employee,p,q,t,u}=setup(db);
  const v={requestId:'time1',employee,project:p.id,task:t.id,date:day,startMinute:480,endMinute:600,billableMinutes:90,billingHourlyMinor:10000,memo:'Work'};
  const time=recordProjectTime(db,a,v);assert.equal(recordProjectTime(db,a,v).replayed,true);
  assert.throws(()=>recordProjectTime(db,a,{...v,requestId:'overlap',project:q.id,task:u.id,startMinute:550,endMinute:650}),/overlaps/);
  const adjacent=recordProjectTime(db,a,{...v,requestId:'adjacent',project:q.id,task:u.id,startMinute:600,endMinute:700});
  assert.deepEqual(projectTimes(db,a,{project:p.id,from:day,to:day}).totals,{minutes:120,billableMinutes:90,estimatedBillableMinor:15000});
  assert.throws(()=>setProjectStatus(db,a,{requestId:'close',project:p.id,status:'Closed',reason:'Done'}),/Finish project tasks/);
  voidProjectTime(db,a,{requestId:'void',original:time.id,reason:'Correction'});assert.equal(projectTimes(db,a,{project:p.id,from:day,to:day}).totals.minutes,0);
  setTaskStatus(db,a,{requestId:'done',task:t.id,status:'Complete',reason:'Done'});setProjectStatus(db,a,{requestId:'close',project:p.id,status:'Closed',reason:'Done'});
  assert.throws(()=>recordProjectTime(db,a,{...v,requestId:'after'}),/unavailable/);
  assert.throws(()=>updateWorkspaceEmployment(db,owner,{requestId:'end',employee,effective:day,kind:'End',reason:'End'}),/project time history/);
  assert.equal(db.rows('SELECT COUNT(*) n FROM g_journal')[0].n,0);assert.ok(adjacent.id);
 }finally{db.close();}
});

import {createWorkspaceProject,createWorkspaceTask,recordWorkspaceTime,voidWorkspaceTime,readWorkspaceTime,workspaceExport,restoreWorkspace,workspaceState} from '../app/workspace.mjs';
test('private project time archive exact even when an earlier recorded time is voided before retroactive employee end',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};try{initializeWorkspace(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:day,taxRateBps:1500});
 const employee=hireWorkspaceEmployee(db,owner,{requestId:'hire',number:'EMP',name:'Synthetic',department:'Operations',designation:'Clerk',joined:'2026-01-01'}).employee;
 const p=createWorkspaceProject(db,owner,{requestId:'p1',number:'P1',name:'Project',customer:'',start:'2026-01-01',end:day,budgetMinor:100000}),t=createWorkspaceTask(db,owner,{requestId:'t1',project:p.id,name:'Task',dueDate:day,estimateMinutes:480});
 const v={requestId:'time',project:p.id,task:t.id,employee,date:day,startMinute:480,endMinute:600,billableMinutes:90,billingHourlyMinor:10000,memo:'Work'};
 assert.throws(()=>recordWorkspaceTime(db,{...owner,role:'accountant'},v),/Permission denied/);
 const time=recordWorkspaceTime(db,owner,v);voidWorkspaceTime(db,owner,{requestId:'void',original:time.id,reason:'Correction'});
 updateWorkspaceEmployment(db,owner,{requestId:'end',employee,effective:day,kind:'End',reason:'Contract ended'});
 const q={project:p.id,from:day,to:day},report=readWorkspaceTime(db,owner,q),archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,30);
 const bad=structuredClone(archive);bad.data.x_time[0].result='{}';assert.throws(()=>restoreWorkspace(db,target,bad),/Invalid project archive event parity/);assert.equal(workspaceState(db,target).company,null);
 assert.equal(restoreWorkspace(db,target,archive).restored,0);assert.deepEqual(readWorkspaceTime(db,target,q).totals,report.totals);assert.equal(readWorkspaceTime(db,target,q).rows[0].void_id,report.rows[0].void_id);
 }finally{db.close();}
});
