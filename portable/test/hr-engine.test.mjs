import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeHR,hireEmployee,updateEmployment,setCompensation,employeeAt,employeeDirectory} from '../app/hr-engine.mjs';
const a={tenant:'HR-test',login:'owner',capabilities:['hr:admin','hr:read']},hire={requestId:'hire',number:'emp-1',name:'Test Employee',department:'Operations',designation:'Coordinator',joined:'2026-01-01'};
test('employment event and compensation history retain actual effective dates, private access and immutable revisions',()=>{
 const db=nodeStore();try{initializeHR(db);
  const h=hireEmployee(db,a,hire);assert.equal(hireEmployee(db,a,hire).replayed,true);assert.throws(()=>hireEmployee(db,a,{...hire,requestId:'duplicate',number:'EMP-1'}),/Duplicate employee/);
  setCompensation(db,a,{requestId:'salary1',employee:h.employee,effective:'2026-01-01',baseMinor:300000,allowancesMinor:50000});
  updateEmployment(db,a,{requestId:'promote',employee:h.employee,effective:'2026-03-01',kind:'Update',name:'Test Employee',department:'Operations',designation:'Manager'});
  setCompensation(db,a,{requestId:'salary2',employee:h.employee,effective:'2026-03-01',baseMinor:400000,allowancesMinor:100000});
  assert.equal(employeeAt(db,a,h.employee,'2026-02-28').designation,'Coordinator');assert.equal(employeeAt(db,a,h.employee,'2026-02-28').compensation.baseMinor,300000);
  assert.equal(employeeAt(db,a,h.employee,'2026-03-01').designation,'Manager');assert.equal(employeeAt(db,a,h.employee,'2026-03-01').compensation.baseMinor,400000);
  updateEmployment(db,a,{requestId:'end',employee:h.employee,effective:'2026-10-01',kind:'End',reason:'Contract ended'});
  assert.equal(employeeAt(db,a,h.employee,'2026-09-30').status,'Active');assert.equal(employeeAt(db,a,h.employee,'2026-10-01').status,'Inactive');assert.equal(employeeAt(db,a,h.employee,'2026-10-01').designation,'Manager');
  assert.throws(()=>setCompensation(db,a,{requestId:'late',employee:h.employee,effective:'2026-10-02',baseMinor:1,allowancesMinor:0}),/not active/);
  assert.throws(()=>updateEmployment(db,a,{requestId:'late',employee:h.employee,effective:'2026-11-01',kind:'Update',name:'Test',department:'Ops',designation:'X'}),/chronology/);
  assert.throws(()=>employeeDirectory(db,{...a,capabilities:[]},'2026-12-31'),/Permission denied/);
  assert.deepEqual(employeeDirectory(db,{...a,tenant:'other'},'2026-12-31'),[]);assert.throws(()=>db.run('DELETE FROM h_profile'),/Immutable/);
 }finally{db.close();}
});

import {initializeWorkspace,saveCompany,hireWorkspaceEmployee,updateWorkspaceEmployment,setWorkspaceCompensation,readWorkspaceHR,workspaceExport,restoreWorkspace,workspaceState} from '../app/workspace.mjs';
test('owner-only HR API domain and chronologically verified encrypted archive payload, no salary in general state',()=>{
 const db=nodeStore(),owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 try{initializeWorkspace(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
  for(const role of ['accountant','viewer','sales','purchasing'])assert.throws(()=>hireWorkspaceEmployee(db,{...owner,role},hire),/Permission denied/);
  const emp=hireWorkspaceEmployee(db,owner,hire);
  setWorkspaceCompensation(db,owner,{requestId:'salary1',employee:emp.employee,effective:'2026-01-01',baseMinor:300000,allowancesMinor:50000});
  updateWorkspaceEmployment(db,owner,{requestId:'promote',employee:emp.employee,effective:'2026-03-01',kind:'Update',name:'Test Employee',department:'Operations',designation:'Manager'});
  const query={date:'2026-04-01'},current=readWorkspaceHR(db,owner,query);assert.equal(current[0].designation,'Manager');assert.equal(current[0].compensation.baseMinor,300000);
  assert.throws(()=>readWorkspaceHR(db,{...owner,role:'accountant'},query),/Permission denied/);assert.ok(!JSON.stringify(workspaceState(db,{...owner,role:'viewer'})).includes('Test Employee'));
  const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,27);const tamper=structuredClone(archive);tamper.data.h_employee[0].number='TAMPER';
  assert.throws(()=>restoreWorkspace(db,target,tamper),/Invalid HR archive parity/);assert.equal(workspaceState(db,target).company,null);
  assert.equal(restoreWorkspace(db,target,archive).restored,0);assert.deepEqual(readWorkspaceHR(db,target,query),current);
 }finally{db.close();}
});
