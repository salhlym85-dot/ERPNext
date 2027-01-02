import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {registerWorkspace,signInWorkspace,authenticateWorkspace,createWorkspaceMember,verifyPOSSupervisor} from '../app/directory.mjs';
const wrong='nxk_'+'0'.repeat(64),now=1798880400000;
const used=(db,key)=>db.rows("SELECT COALESCE(SUM(n),0) n FROM directory_limit WHERE slot LIKE ?",key+':%')[0].n;

test('attempts refused for one login do not use up the sign-in allowance of other workspaces',async()=>{
 const db=nodeStore();try{
  const a=await registerWorkspace(db,{login:'target'},now),b=await registerWorkspace(db,{login:'bystander'},now);
  for(let i=0;i<150;i++)await assert.rejects(signInWorkspace(db,{login:a.login,key:wrong},now),/Invalid account/);
  // The attacked login itself stays limited to 12 attempts, even with its key.
  await assert.rejects(signInWorkspace(db,{login:a.login,key:a.key},now),/Invalid account/);
  assert.equal(used(db,'login-target'),12);assert.equal(used(db,'login-global'),12);
  assert.equal((await signInWorkspace(db,{login:b.login,key:b.key},now)).tenant,b.tenant);
  assert.equal((await signInWorkspace(db,{login:a.login,key:a.key},now+3600000)).tenant,a.tenant);
 }finally{db.close();}
});

test('the overall sign-in cap stays at 120 and refused names add no counter rows',async()=>{
 const db=nodeStore();try{
  const b=await registerWorkspace(db,{login:'bystander'},now);
  for(let i=0;i<140;i++)await assert.rejects(signInWorkspace(db,{login:'guess'+i,key:wrong},now),/Invalid account/);
  assert.equal(used(db,'login-global'),120);
  assert.equal(db.rows("SELECT COUNT(*) n FROM directory_limit WHERE slot LIKE 'login-guess%'")[0].n,120);
  await assert.rejects(signInWorkspace(db,{login:b.login,key:b.key},now),/Invalid account/);
 }finally{db.close();}
});

test('one cashier cannot use up supervisor approvals for other workspaces',async()=>{
 const db=nodeStore();try{
  const a=await registerWorkspace(db,{login:'ownera'},now),b=await registerWorkspace(db,{login:'ownerb'},now);
  const member=async(o,login)=>{const actor=await authenticateWorkspace(db,o.session,now),m=await createWorkspaceMember(db,actor,{login,role:'sales'},now);return {login:m.login,tenant:o.tenant,role:'sales'};};
  const ca=await member(a,'cashiera'),cb=await member(b,'cashierb');
  for(let i=0;i<150;i++)await assert.rejects(verifyPOSSupervisor(db,ca,{login:a.login,key:wrong},now),/Permission denied/);
  await assert.rejects(verifyPOSSupervisor(db,ca,{login:a.login,key:a.key},now),/Permission denied/);
  assert.equal(used(db,'pos-approval-caller-cashiera'),12);assert.equal(used(db,'pos-approval-global'),12);
  assert.equal((await verifyPOSSupervisor(db,cb,{login:b.login,key:b.key},now)).login,b.login);
 }finally{db.close();}
});
