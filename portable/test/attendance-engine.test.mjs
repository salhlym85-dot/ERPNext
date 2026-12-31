import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeHR,hireEmployee,updateEmployment} from '../app/hr-engine.mjs';
import {initializeAttendance,recordAttendance,recordAttendanceBatch,attendanceAt,attendancePeriod} from '../app/attendance-engine.mjs';
const a={tenant:'HR-test',login:'owner',capabilities:['hr:admin','hr:read']};
function setup(db){initializeHR(db);initializeAttendance(db);return hireEmployee(db,a,{requestId:'hire',number:'EMP1',name:'Synthetic',department:'Operations',designation:'Clerk',joined:'2026-01-01'}).employee;}
const day=(employee,date='2026-01-01',requestId='day1')=>({employee,date,requestId,expectedRevision:0,status:'Present',workMinutes:480,overtimeMinutes:60,reason:''});
test('attendance and leave revisions preserve history; stale, wrong tenant, inactive and invalid minute inputs rejected',()=>{
 const db=nodeStore();try{const e=setup(db),d=day(e);const first=recordAttendance(db,a,d);assert.equal(first.revision,1);assert.equal(recordAttendance(db,a,d).replayed,true);
  assert.throws(()=>recordAttendance(db,a,{...d,requestId:'stale'}),/Stale/);
  const correction={...d,requestId:'correct',expectedRevision:1,status:'Paid Leave',workMinutes:0,overtimeMinutes:0,reason:'Approved leave'};
  assert.equal(recordAttendance(db,a,correction).revision,2);assert.equal(JSON.parse(attendanceAt(db,a,e,d.date).input).status,'Paid Leave');assert.equal(db.rows('SELECT COUNT(*) n FROM h_day')[0].n,2);
  for(const c of [{workMinutes:1441},{overtimeMinutes:481},{status:'Absent'},{workMinutes:0},{date:'2026-02-30'}])assert.throws(()=>recordAttendance(db,a,{...d,requestId:'invalid',...c}),/Invalid attendance/);
  assert.throws(()=>recordAttendance(db,{...a,tenant:'foreign'},d),/not active/);
  assert.throws(()=>updateEmployment(db,a,{requestId:'end',employee:e,effective:'2026-01-01',kind:'End',reason:'End'}),/chronology/);
  recordAttendance(db,a,day(e,'2026-02-02','day2'));
  assert.throws(()=>updateEmployment(db,a,{requestId:'end',employee:e,effective:'2026-02-01',kind:'End',reason:'End'}),/attendance history/);
  updateEmployment(db,a,{requestId:'end',employee:e,effective:'2026-03-01',kind:'End',reason:'End'});assert.throws(()=>recordAttendance(db,a,day(e,'2026-03-01','after')),/not active/);
  assert.throws(()=>attendancePeriod(db,{...a,capabilities:[]},'2026-01-01','2026-02-28'),/Permission denied/);
 }finally{db.close();}
});
test('batch import is atomic and repeated same-day rows are rejected',()=>{
 const db=nodeStore();try{const e=setup(db),one=day(e),two=day(e,'2026-01-02','day2');
  assert.throws(()=>recordAttendanceBatch(db,a,[one,{...two,employee:'unknown'}]),/not active/);assert.equal(db.rows('SELECT COUNT(*) n FROM h_day')[0].n,0);
  assert.throws(()=>recordAttendanceBatch(db,a,[one,{...one,requestId:'duplicate'}]),/Duplicate attendance/);
  assert.equal(recordAttendanceBatch(db,a,[one,two]).length,2);assert.equal(attendancePeriod(db,a,'2026-01-01','2026-01-31').length,2);
 }finally{db.close();}
});

import {initializeWorkspace,saveCompany,hireWorkspaceEmployee,batchWorkspaceAttendance,recordWorkspaceAttendance,readWorkspaceAttendance,workspaceExport,restoreWorkspace,workspaceState} from '../app/workspace.mjs';
test('workspace attendance archive preserves corrections and rejects altered history, private owner access',()=>{
 const db=nodeStore(),owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 try{initializeWorkspace(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
  const e=hireWorkspaceEmployee(db,owner,{requestId:'hire',number:'EMP1',name:'Synthetic',department:'Operations',designation:'Clerk',joined:'2026-01-01'}).employee;
  const d=day(e),two=day(e,'2026-01-02','day2');assert.throws(()=>recordWorkspaceAttendance(db,{...owner,role:'accountant'},d),/Permission denied/);
  batchWorkspaceAttendance(db,owner,{entries:[d,two]});
  recordWorkspaceAttendance(db,owner,{...d,requestId:'correct',expectedRevision:1,status:'Unpaid Leave',workMinutes:0,overtimeMinutes:0,reason:'Approved'});
  const q={from:'2026-01-01',to:'2026-01-31',employee:null},before=readWorkspaceAttendance(db,owner,q);
  assert.equal(before[0].details.status,'Unpaid Leave');assert.equal(before[0].revision,2);assert.throws(()=>readWorkspaceAttendance(db,{...owner,role:'viewer'},q),/Permission denied/);
  const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,32);
  const bad=structuredClone(archive);bad.data.h_day[0].revision=99;assert.throws(()=>restoreWorkspace(db,target,bad),/Invalid HR archive row/);assert.equal(workspaceState(db,target).company,null);
  assert.equal(restoreWorkspace(db,target,archive).restored,0);assert.deepEqual(readWorkspaceAttendance(db,target,q).map(({tenant,...r})=>r),before.map(({tenant,...r})=>r));
 }finally{db.close();}
});
