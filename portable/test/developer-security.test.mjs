import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {registerWorkspace,provisionOwner,initializeDirectoryProtection,openDeveloperLab,signInWorkspace,authenticateWorkspace,createWorkspaceMember} from '../app/directory.mjs';
import {developerLogin,developerSession,developerLogout} from '../app/developer-auth.mjs';
import {saveRoleProfile,assignRoleProfile} from '../app/role-policy-engine.mjs';
import {savePlatformPlan,savePlatformSubscription,workspaceEntitlement} from '../app/entitlement-engine.mjs';
test('non-destructive directory upgrade preserves users, role history, sessions and approved customer access, locks unapproved legacy owners',async()=>{
 const db=nodeStore();try{
  const old=await registerWorkspace(db,{login:'oldowner'});
  await createWorkspaceMember(db,{login:old.login,role:'owner',tenant:old.tenant},{login:'oldmember',role:'sales'});
  const owner={login:old.login,tenant:old.tenant,role:'owner'};
  saveRoleProfile(db,owner,{requestId:'legacy-profile',code:'LEGACY',expectedRevision:0,nameAr:'مبيعات',nameEn:'Sales',baseRole:'sales',viewModules:['sales'],operations:['state'],discounts:false,costs:false,profits:false,enabled:true});
  assignRoleProfile(db,owner,{requestId:'legacy-assign',login:'oldmember',expectedRevision:0,profile:'LEGACY',profileRevision:1});
  db.run('CREATE TABLE independent_business(value TEXT)');db.run("INSERT INTO independent_business VALUES('preserved')");
  const created=await provisionOwner(db,{login:'subscriber'});
  await assert.rejects(()=>signInWorkspace(db,{login:created.login,key:created.key},Date.now(),true));
  const a={role:'developer',login:'platform-developer'},c={developer:true},today=new Date(Date.now()+10800000).toISOString().slice(0,10);
  savePlatformPlan(db,a,c,{requestId:'p',code:'Basic',expectedRevision:0,nameAr:'أساسي',nameEn:'Basic',modules:['sales'],maxUsers:3,annualPriceMinor:0,enabled:true});
  savePlatformSubscription(db,a,c,{requestId:'s',tenant:created.tenant,expectedRevision:0,plan:'Basic',planRevision:1,starts:today,ends:today,status:'Active',reason:'Fixture'});
  const login=await signInWorkspace(db,{login:created.login,key:created.key},Date.now(),true);
  const beforeUsers=db.rows('SELECT * FROM directory_user ORDER BY login'),beforeSessions=db.rows('SELECT * FROM directory_session ORDER BY token_hash'),beforeAssignments=db.rows('SELECT * FROM directory_role_assignment');
  assert.deepEqual(initializeDirectoryProtection(db),{accountProtection:true,previousCleanupRecorded:false});
  assert.deepEqual(db.rows('SELECT * FROM directory_user ORDER BY login'),beforeUsers);
  assert.deepEqual(db.rows('SELECT * FROM directory_session ORDER BY token_hash'),beforeSessions);
  assert.deepEqual(db.rows('SELECT * FROM directory_role_assignment'),beforeAssignments);
  assert.equal(await authenticateWorkspace(db,old.session,Date.now(),true),null);
  assert.equal(workspaceEntitlement(db,old.tenant).status,'AwaitingActivation');
  assert.equal(workspaceEntitlement(db,old.tenant).canWrite,false);
  await assert.rejects(()=>signInWorkspace(db,{login:old.login,key:old.key},Date.now(),true));
  assert.equal((await authenticateWorkspace(db,login.session,Date.now(),true)).tenant,created.tenant);
  assert.equal((await signInWorkspace(db,{login:created.login,key:created.key},Date.now(),true)).tenant,created.tenant);
  assert.throws(()=>db.run("INSERT INTO directory_user VALUES('obsolete','WS-00000000-0000-4000-8000-000000000001','owner','x',1,0)"),/Owner provisioning required/);
  assert.deepEqual(initializeDirectoryProtection(db),{accountProtection:true,previousCleanupRecorded:false});
  assert.equal(db.rows('SELECT COUNT(*) n FROM directory_user')[0].n,3);
  assert.equal(db.rows('SELECT value FROM independent_business')[0].value,'preserved');
  savePlatformSubscription(db,a,c,{requestId:'stop',tenant:created.tenant,expectedRevision:1,plan:'Basic',planRevision:1,starts:today,ends:today,status:'Suspended',reason:'Fixture'});
  assert.equal(await authenticateWorkspace(db,login.session,Date.now(),true),null);
 }finally{db.close();}
});

test('separate developer key fails closed, rate bounded, rotation and logout invalidate sessions',async()=>{const db=nodeStore();try{const k='a'.repeat(64),wrong='b'.repeat(64),now=Date.now();assert.equal(await developerLogin(db,null,{key:k},now),null);assert.equal(await developerLogin(db,k,{key:wrong},now),null);const token=await developerLogin(db,k,{key:k},now);assert.match(token,/^[a-f0-9]{64}$/);assert.equal(await developerSession(db,k,token,now),true);assert.equal(await developerSession(db,wrong,token,now),false);assert.equal(await developerSession(db,k,token,now+7200001),false);await developerLogout(db,token);assert.equal(await developerSession(db,k,token,now),false);for(let i=0;i<8;i++)assert.equal(await developerLogin(db,k,{key:wrong},now),null);assert.match(await developerLogin(db,k,{key:k},now),/^[a-f0-9]{64}$/);}finally{db.close();}});

test('pre-existing private lab, old cleanup marker and legacy owner records are never deleted',async()=>{
 const db=nodeStore();try{
  const lab=await openDeveloperLab(db),owner=await provisionOwner(db,{login:'recoverable'});
  // Historical schema without a corresponding admission: do not fabricate
  // an active plan, but preserve identity and allow explicit recovery.
  db.run('DELETE FROM directory_admission WHERE tenant=?',owner.tenant);
  initializeDirectoryProtection(db);
  const counts=db.rows('SELECT COUNT(*) n FROM directory_user')[0].n;
  assert.equal(counts,2);
  assert.equal(db.rows('SELECT requires_subscription FROM directory_admission WHERE tenant=?',lab.actor.tenant)[0].requires_subscription,0);
  assert.equal(db.rows('SELECT requires_subscription FROM directory_admission WHERE tenant=?',owner.tenant)[0].requires_subscription,1);
  assert.equal((await openDeveloperLab(db)).actor.tenant,lab.actor.tenant);
  await assert.rejects(()=>signInWorkspace(db,{login:owner.login,key:owner.key},Date.now(),true));
  initializeDirectoryProtection(db);
  assert.equal(db.rows('SELECT COUNT(*) n FROM directory_user')[0].n,counts);
  assert.equal(db.rows("SELECT accounts,sessions FROM directory_security_migration WHERE id='private-platform-20270101'")[0].accounts,0);
 }finally{db.close();}
});
