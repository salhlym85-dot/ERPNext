import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {provisionOwner,registerWorkspace,authenticateWorkspace} from '../app/directory.mjs';
import {savePlatformPlan,savePlatformSubscription,platformManagementView,platformTenantDetail,platformPlanDetail} from '../app/entitlement-engine.mjs';
const dev={role:'developer',login:'platform-developer'},config={developer:true},q={query:'',status:'All',plan:'',page:1,planQuery:'',planPage:1},now='2026-12-31T20:00:00.000Z';
test('developer directory metadata, precise pending/current/scheduled statuses, immutable pinned plan and history, tenant privacy',async()=>{const db=nodeStore();try{
 const active=await provisionOwner(db,{login:'activeowner'}),pending=await provisionOwner(db,{login:'pendingowner'}),future=await provisionOwner(db,{login:'futureowner'}),legacy=await registerWorkspace(db,{login:'legacyowner'}),ordinary=await authenticateWorkspace(db,legacy.session);
 const plan={requestId:'plan',code:'BASIC',expectedRevision:0,nameAr:'أساسية',nameEn:'Basic',modules:['sales'],maxUsers:3,maxBranches:1,annualPriceMinor:120000,enabled:true};
 savePlatformPlan(db,dev,config,plan,now);savePlatformSubscription(db,dev,config,{requestId:'active',tenant:active.tenant,expectedRevision:0,plan:'BASIC',planRevision:1,starts:'2026-01-01',ends:'2026-12-31',status:'Active',reason:'Annual'},now);
 savePlatformSubscription(db,dev,config,{requestId:'future',tenant:future.tenant,expectedRevision:0,plan:'BASIC',planRevision:1,starts:'2027-02-01',ends:'2028-01-31',status:'Trial',reason:'Scheduled trial'},now);
 savePlatformPlan(db,dev,config,{...plan,requestId:'plan2',expectedRevision:1,modules:['sales','accounting'],annualPriceMinor:200000},now);
 const v=platformManagementView(db,dev,config,q,now);assert.equal(v.summary.total,4);assert.equal(v.summary.Active,1);assert.equal(v.summary.AwaitingActivation,1);assert.equal(v.summary.Scheduled,1);assert.equal(v.summary.LegacyPreview,1);assert.equal(v.summary.nominalAnnualMinor,120000);assert.equal(v.plans.rows[0].revision,2);
 const match=platformManagementView(db,dev,config,{...q,query:'pending',status:'AwaitingActivation'},now);assert.equal(match.tenants.count,1);assert.equal(match.tenants.rows[0].tenant,pending.tenant);
 const detail=platformTenantDetail(db,dev,config,{tenant:active.tenant,page:1},now);assert.equal(detail.tenant.planRevision,1);assert.deepEqual(detail.tenant.modules,['sales']);assert.equal(detail.history.rows[0].annualPriceMinor,120000);assert.equal(platformPlanDetail(db,dev,config,{code:'BASIC',page:1}).history.count,2);
 assert.equal(platformManagementView(db,dev,config,q,'2026-12-31T21:00:00.000Z').summary.Expired,1);assert.throws(()=>platformManagementView(db,ordinary,{},q,now),/Permission/);assert.throws(()=>platformTenantDetail(db,ordinary,{}, {tenant:active.tenant,page:1},now),/Permission/);
 assert.ok(!JSON.stringify(v).includes('key_hash'));assert.ok(!JSON.stringify(v).includes(active.key));assert.ok(!JSON.stringify(v).includes(legacy.session));
 }finally{db.close();}});

import {resetPlatformOwnerKey,signInWorkspace} from '../app/directory.mjs';
test('developer recovery rotates only the chosen owner key, revokes sessions, and no key can be replayed',async()=>{const db=nodeStore();try{const owner=await registerWorkspace(db,{login:'recoverowner'}),other=await registerWorkspace(db,{login:'otherowner'}),actor=await authenticateWorkspace(db,other.session);
 const cmd={tenant:owner.tenant,login:owner.login,requestId:'reset-once',expectedRevision:0,reason:'Owner recovery requested'};
 await assert.rejects(resetPlatformOwnerKey(db,actor,cmd),/Permission denied/);
 const r=await resetPlatformOwnerKey(db,dev,cmd);assert.equal(r.revision,1);assert.match(r.key,/^nxk_[a-f0-9]{64}$/);
 assert.equal(await authenticateWorkspace(db,owner.session),null);assert.ok(await authenticateWorkspace(db,other.session));await assert.rejects(signInWorkspace(db,{login:owner.login,key:owner.key}),/Invalid account/);assert.ok(await signInWorkspace(db,{login:owner.login,key:r.key}));
 const replay=await resetPlatformOwnerKey(db,dev,cmd);assert.equal(replay.replayed,true);assert.equal(replay.key,null);await assert.rejects(resetPlatformOwnerKey(db,dev,{...cmd,requestId:'stale'}),/revision conflict/);assert.equal(platformTenantDetail(db,dev,config,{tenant:owner.tenant,page:1},now).tenant.credentialRevision,1);assert.ok(!JSON.stringify(platformTenantDetail(db,dev,config,{tenant:owner.tenant,page:1},now)).includes(r.key));
 }finally{db.close();}});

test('developer management paginates 105 independently provisioned tenants and plan versions, preserves active access during renewal',async()=>{const db=nodeStore();try{
 const base={nameAr:'باقة',nameEn:'Plan',modules:['sales'],maxUsers:3,maxBranches:1,annualPriceMinor:12345,enabled:true};
 const owners=[];
 for(let i=0;i<105;i++){const n=String(i).padStart(3,'0');owners.push(await provisionOwner(db,{login:'tenant'+n},Date.parse(now)+i*3600000));savePlatformPlan(db,dev,config,{...base,code:'PLAN'+n,requestId:'plan-'+n,expectedRevision:0},now);}
 const ids=new Set(),codes=new Set();for(let page=1;page<=6;page++){const x=platformManagementView(db,dev,config,{...q,page,planPage:page},now);assert.equal(x.tenants.count,105);assert.equal(x.plans.count,105);if(page<=5)x.tenants.rows.forEach(t=>ids.add(t.tenant));x.plans.rows.forEach(p=>codes.add(p.code));}assert.equal(ids.size,105);assert.equal(codes.size,105);
 const initial={tenant:owners[0].tenant,plan:'PLAN000',planRevision:1,expectedRevision:0,requestId:'active-original',starts:'2026-01-01',ends:'2027-01-31',status:'Active',reason:'initial'};
 savePlatformSubscription(db,dev,config,initial,now);
 assert.throws(()=>savePlatformSubscription(db,dev,config,{...initial,requestId:'future-bad',expectedRevision:1,starts:'2027-02-01',ends:'2028-01-31'},now),/future start/);
 savePlatformPlan(db,dev,config,{...base,code:'PLAN000',expectedRevision:1,requestId:'retire',enabled:false},now);
 const renewal={...initial,expectedRevision:1,requestId:'renewal',ends:'2028-01-31',reason:'Extend pinned plan'};
 assert.equal(savePlatformSubscription(db,dev,config,renewal,now).revision,2);assert.equal(savePlatformSubscription(db,dev,config,renewal,now).replayed,true);
 const detail=platformTenantDetail(db,dev,config,{tenant:owners[0].tenant,page:1},now);assert.equal(detail.tenant.status,'Active');assert.equal(detail.tenant.planRevision,1);assert.equal(detail.tenant.ends,'2028-01-31');assert.equal(detail.history.count,2);
 assert.equal(platformManagementView(db,dev,config,{...q,query:'tenant000'},now).tenants.count,1);
 }finally{db.close();}});
