import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {registerWorkspace,authenticateWorkspace} from '../app/directory.mjs';
import {savePlatformPlan,savePlatformSubscription,workspaceEntitlement,platformCatalog,isPlatformAdmin} from '../app/entitlement-engine.mjs';
test('platform owner is explicitly bound to authenticated identity; immutable plan versions and subscriptions are independent of tenant data',async()=>{
 const db=nodeStore();try{
 const owner=await registerWorkspace(db,{login:'platformowner'}),customer=await registerWorkspace(db,{login:'customer1'}),a=await authenticateWorkspace(db,owner.session),b=await authenticateWorkspace(db,customer.session),config={login:a.login,tenant:a.tenant};
 assert.equal(isPlatformAdmin(a,{}),false);assert.equal(isPlatformAdmin(b,config),false);assert.equal(isPlatformAdmin({...b,login:a.login},config),false);
 const p={requestId:'plan1',code:'POS',expectedRevision:0,nameAr:'نقاط البيع',nameEn:'POS',modules:['pos'],maxUsers:3,annualPriceMinor:120000,enabled:true};
 assert.throws(()=>savePlatformPlan(db,b,config,p),/Permission/);
 assert.equal(savePlatformPlan(db,a,config,p).revision,1);assert.equal(savePlatformPlan(db,a,config,p).replayed,true);
 assert.throws(()=>savePlatformPlan(db,a,config,{...p,requestId:'stale'}),/revision conflict/);
 assert.throws(()=>savePlatformPlan(db,a,config,{...p,requestId:'bad',expectedRevision:1,modules:['pos','fake']}),/Invalid plan/);
 assert.equal(workspaceEntitlement(db,b.tenant).managed,false);
 const s={requestId:'subscription1',tenant:b.tenant,expectedRevision:0,plan:'POS',planRevision:1,starts:'2026-01-01',ends:'2026-12-31',status:'Active',reason:'Annual plan'};
 assert.throws(()=>savePlatformSubscription(db,b,config,s),/Permission/);assert.equal(savePlatformSubscription(db,a,config,s).revision,1);assert.equal(savePlatformSubscription(db,a,config,s).replayed,true);
 let e=workspaceEntitlement(db,b.tenant,'2026-12-30T00:00:00.000Z');assert.deepEqual(e.modules,['pos']);assert.equal(e.maxUsers,3);assert.equal(e.canWrite,true);
 assert.equal(workspaceEntitlement(db,b.tenant,'2026-12-31T20:59:59.999Z').status,'Active');assert.equal(workspaceEntitlement(db,b.tenant,'2026-12-31T21:00:00.000Z').status,'Expired');assert.equal(workspaceEntitlement(db,b.tenant,'2025-12-31T00:00:00.000Z').canWrite,false);
 savePlatformPlan(db,a,config,{...p,requestId:'plan2',expectedRevision:1,modules:['pos','accounting'],maxUsers:10});
 assert.deepEqual(workspaceEntitlement(db,b.tenant,'2026-12-30T00:00:00.000Z'),e);
 savePlatformSubscription(db,a,config,{...s,requestId:'upgrade',expectedRevision:1,planRevision:2});
 assert.deepEqual(workspaceEntitlement(db,b.tenant,'2026-12-30T00:00:00.000Z').modules,['pos','accounting']);
 savePlatformSubscription(db,a,config,{...s,requestId:'suspend',expectedRevision:2,planRevision:2,status:'Suspended'});
 assert.equal(workspaceEntitlement(db,b.tenant,'2026-12-30T00:00:00.000Z').canWrite,false);
 const list=platformCatalog(db,a,config,{before:null,limit:100});assert.equal(list.tenants.length,2);assert.ok(!JSON.stringify(list).includes('key_hash'));assert.ok(!JSON.stringify(list).includes(owner.key));
 assert.throws(()=>platformCatalog(db,b,config,{before:null,limit:100}),/Permission/);
 assert.throws(()=>db.run("UPDATE platform_plan SET input='{}' WHERE code='POS'"),/Immutable/);
 }finally{db.close();}
});
