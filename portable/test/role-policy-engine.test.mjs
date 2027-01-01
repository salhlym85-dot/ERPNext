import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {registerWorkspace,authenticateWorkspace,createWorkspaceMember,signInWorkspace} from '../app/directory.mjs';
import {saveRoleProfile,assignRoleProfile,effectiveRoleProfile,roleProfileCatalog} from '../app/role-policy-engine.mjs';
test('tenant role profiles are pinned, versioned and cannot elevate or cross tenants',async()=>{
 const db=nodeStore();try{
 const ar=await registerWorkspace(db,{login:'owner1'}),br=await registerWorkspace(db,{login:'owner2'}),a=await authenticateWorkspace(db,ar.session),b=await authenticateWorkspace(db,br.session);
 const member=await createWorkspaceMember(db,a,{login:'salesperson',role:'sales'}),other=await createWorkspaceMember(db,b,{login:'otherperson',role:'sales'}),mk=await signInWorkspace(db,{login:member.login,key:member.key}),m=await authenticateWorkspace(db,mk.session);
 const p={requestId:'profile',code:'SALES-LIMITED',expectedRevision:0,nameAr:'موظف مبيعات',nameEn:'Sales clerk',baseRole:'sales',viewModules:['sales'],operations:['state','invoice','print'],discounts:false,costs:false,profits:false,enabled:true};
 assert.throws(()=>saveRoleProfile(db,m,p),/Permission/);assert.throws(()=>saveRoleProfile(db,a,{...p,baseRole:'owner'}),/Invalid role/);
 assert.throws(()=>saveRoleProfile(db,a,{...p,profits:true}),/Invalid role profit/);
 assert.equal(saveRoleProfile(db,a,p).revision,1);assert.equal(saveRoleProfile(db,a,p).replayed,true);
 assert.throws(()=>saveRoleProfile(db,a,{...p,requestId:'stale'}),/revision conflict/);
 const v={requestId:'assign',login:member.login,expectedRevision:0,profile:p.code,profileRevision:1};
 assert.throws(()=>assignRoleProfile(db,a,{...v,login:other.login}),/Permission/);assert.throws(()=>assignRoleProfile(db,b,v),/Permission/);
 assert.equal(assignRoleProfile(db,a,v).revision,1);assert.equal(assignRoleProfile(db,a,v).replayed,true);
 const base=effectiveRoleProfile(db,m);assert.deepEqual(base.operations,['state','invoice','print']);
 saveRoleProfile(db,a,{...p,requestId:'rev2',expectedRevision:1,operations:['state']});
 assert.deepEqual(effectiveRoleProfile(db,m),base);
 assignRoleProfile(db,a,{...v,requestId:'change',expectedRevision:1,profileRevision:2});assert.deepEqual(effectiveRoleProfile(db,m).operations,['state']);
 saveRoleProfile(db,a,{...p,requestId:'disable',expectedRevision:2,enabled:false});
 assert.equal(effectiveRoleProfile(db,m).disabled,true);assert.deepEqual(effectiveRoleProfile(db,m).operations,['state']);assert.deepEqual(effectiveRoleProfile(db,m).viewModules,[]);
 saveRoleProfile(db,a,{...p,requestId:'re-enable',expectedRevision:3,enabled:true});
 assert.equal(effectiveRoleProfile(db,m).disabled,true);
 assert.throws(()=>assignRoleProfile(db,a,{...v,requestId:'revoked-old',expectedRevision:2,profileRevision:2}),/Invalid role assignment/);
 assignRoleProfile(db,a,{...v,requestId:'explicit-regrant',expectedRevision:2,profileRevision:4});assert.equal(effectiveRoleProfile(db,m).profileRevision,4);assert.equal(effectiveRoleProfile(db,m).disabled,undefined);
 assignRoleProfile(db,a,{...v,requestId:'clear',expectedRevision:3,profile:null,profileRevision:null});assert.equal(effectiveRoleProfile(db,m),null);
 assert.equal(roleProfileCatalog(db,a).members.length,1);assert.equal(roleProfileCatalog(db,b).profiles.length,0);assert.equal(roleProfileCatalog(db,b).members[0].login,other.login);
 assert.throws(()=>db.run("DELETE FROM directory_role_profile"),/Immutable/);
 }finally{db.close();}
});
