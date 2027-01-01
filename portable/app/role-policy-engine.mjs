// Granular tenant roles are immutable, versioned restrictions on the
// existing base role. A role profile never grants the owner role or bypasses
// the underlying server-side domain checks. Enforcement is at API entry,
// not the internal financial side-effect engines.
import {BRANCH_SCOPE_ROUTES} from './branch-scope.mjs';
import {MODULES} from './entitlement-engine.mjs';
import {WORKSPACE_ROUTES} from './entitlement-policy.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const login=v=>typeof v==='string'&&/^[a-z][a-z0-9_.-]{2,39}$/.test(v);
const tenant=v=>typeof v==='string'&&/^WS-[a-f0-9-]{36}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const label=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
const roles=['accountant','sales','purchasing','viewer'];
const schema=[
 'CREATE TABLE IF NOT EXISTS directory_role_profile(tenant TEXT NOT NULL, code TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,code,revision),UNIQUE(tenant,request)) STRICT',
 'CREATE TABLE IF NOT EXISTS directory_role_assignment(tenant TEXT NOT NULL, login TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), request TEXT NOT NULL,profile TEXT,profile_revision INTEGER,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,login,revision),UNIQUE(tenant,request),FOREIGN KEY(login) REFERENCES directory_user(login),FOREIGN KEY(tenant,profile,profile_revision) REFERENCES directory_role_profile(tenant,code,revision),CHECK((profile IS NULL)=(profile_revision IS NULL))) STRICT',
 ...['directory_role_profile','directory_role_assignment'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable role policy history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable role policy history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS directory_role_profile_seq BEFORE INSERT ON directory_role_profile WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM directory_role_profile WHERE tenant=NEW.tenant AND code=NEW.code),0)+1 BEGIN SELECT RAISE(ABORT,'Role revision conflict'); END",
 "CREATE TRIGGER IF NOT EXISTS directory_role_assignment_seq BEFORE INSERT ON directory_role_assignment WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM directory_role_assignment WHERE tenant=NEW.tenant AND login=NEW.login),0)+1 OR NOT EXISTS(SELECT 1 FROM directory_user WHERE tenant=NEW.tenant AND login=NEW.login AND role<>'owner') BEGIN SELECT RAISE(ABORT,'Invalid role assignment'); END"
];
export function initializeRolePolicies(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function owner(db,a){ok(a?.role==='owner'&&tenant(a.tenant)&&login(a.login)&&db.rows("SELECT 1 FROM directory_user WHERE tenant=? AND login=? AND role='owner' AND active=1",a.tenant,a.login).length,'Permission denied');}
const latestProfile=(db,t,c)=>db.rows('SELECT * FROM directory_role_profile WHERE tenant=? AND code=? ORDER BY revision DESC LIMIT 1',t,c)[0];
// A disabled role revokes historical grants; re-enabling requires the owner
// to assign a revision created after the disabled revision.
const revokedAfter=(db,t,c,r)=>!!db.rows("SELECT 1 FROM directory_role_profile WHERE tenant=? AND code=? AND revision>=? AND json_extract(input,'$.enabled')=0 LIMIT 1",t,c,r).length;
const latestAssignment=(db,t,l)=>db.rows('SELECT * FROM directory_role_assignment WHERE tenant=? AND login=? ORDER BY revision DESC LIMIT 1',t,l)[0];
const list=(v,values)=>Array.isArray(v)&&v.length<=values.length&&v.every(x=>values.includes(x))&&new Set(v).size===v.length;
export function saveRoleProfile(db,a,v,now=new Date().toISOString(),proof=null){
 initializeRolePolicies(db);owner(db,a);
 ok((exact(v,['requestId','code','expectedRevision','nameAr','nameEn','baseRole','viewModules','operations','discounts','costs','profits','enabled'])||exact(v,['requestId','code','expectedRevision','nameAr','nameEn','baseRole','viewModules','operations','discounts','costs','profits','enabled','branchCodes']))&&key(v.requestId)&&key(v.code)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&label(v.nameAr)&&label(v.nameEn)&&roles.includes(v.baseRole)&&list(v.viewModules,MODULES)&&list(v.operations,WORKSPACE_ROUTES)&&['discounts','costs','profits','enabled'].every(k=>typeof v[k]==='boolean'),'Invalid role policy');
 // A profit view necessarily exposes cost information.
 ok(!v.profits||v.costs,'Invalid role profit policy');
 if(v.branchCodes!==undefined&&v.branchCodes!==null){
  ok(Array.isArray(v.branchCodes)&&v.branchCodes.length>=1&&v.branchCodes.length<=20&&v.branchCodes.every(key)&&new Set(v.branchCodes).size===v.branchCodes.length&&proof?.tenant===a.tenant&&canonical(proof.branchCodes)===canonical(v.branchCodes),'Invalid branch grant');
  ok(v.viewModules.every(m=>['sales','purchasing','inventory','pos'].includes(m))&&!v.profits&&list(v.operations,BRANCH_SCOPE_ROUTES),'Branch-limited profile requires attributed sales, purchase, stock or POS scope');
 }
 ok(v.costs||v.viewModules.every(m=>['sales','pos','inventory','projects'].includes(m)),'Cost-free profile requires a supported commercial or quantity-only view');
 return db.transaction(()=>{
  const old=db.rows('SELECT * FROM directory_role_profile WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.actor===a.login&&old.input===canonical(v),'Role request conflict');return {...old,replayed:true};}
  const prev=latestProfile(db,a.tenant,v.code);ok((prev?.revision??0)===v.expectedRevision,'Role revision conflict');
  ok(!prev||JSON.parse(prev.input).baseRole===v.baseRole,'Role base cannot change');
  ok(db.rows('SELECT COUNT(*) n FROM directory_role_profile WHERE tenant=?',a.tenant)[0].n<10000,'Role history capacity reached');
  const revision=(prev?.revision??0)+1;db.run('INSERT INTO directory_role_profile VALUES(?,?,?,?,?,?,?)',a.tenant,v.code,revision,v.requestId,canonical(v),a.login,now);return {...latestProfile(db,a.tenant,v.code),replayed:false};
 });
}
export function assignRoleProfile(db,a,v,now=new Date().toISOString()){
 initializeRolePolicies(db);owner(db,a);
 ok(exact(v,['requestId','login','expectedRevision','profile','profileRevision'])&&key(v.requestId)&&login(v.login)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&(v.profile===null&&v.profileRevision===null||key(v.profile)&&Number.isSafeInteger(v.profileRevision)&&v.profileRevision>0),'Invalid role assignment');
 return db.transaction(()=>{
  const old=db.rows('SELECT * FROM directory_role_assignment WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.actor===a.login&&old.input===canonical(v),'Role request conflict');return {...old,replayed:true};}
  const member=db.rows("SELECT role FROM directory_user WHERE tenant=? AND login=? AND active=1 AND role<>'owner'",a.tenant,v.login)[0];ok(member,'Permission denied');
  const prior=latestAssignment(db,a.tenant,v.login);ok((prior?.revision??0)===v.expectedRevision,'Role assignment revision conflict');
  if(v.profile!==null){
   const row=db.rows('SELECT * FROM directory_role_profile WHERE tenant=? AND code=? AND revision=?',a.tenant,v.profile,v.profileRevision)[0],latest=latestProfile(db,a.tenant,v.profile);
   ok(row&&latest&&JSON.parse(row.input).enabled&&JSON.parse(latest.input).enabled&&JSON.parse(row.input).baseRole===member.role&&!revokedAfter(db,a.tenant,v.profile,v.profileRevision),'Invalid role assignment');
  }
  const revision=(prior?.revision??0)+1;
  db.run('INSERT INTO directory_role_assignment VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,v.login,revision,v.requestId,v.profile,v.profileRevision,canonical(v),a.login,now);
  return {...latestAssignment(db,a.tenant,v.login),replayed:false};
 });
}
export function effectiveRoleProfile(db,a){
 initializeRolePolicies(db);
 ok(a&&tenant(a.tenant)&&login(a.login),'Permission denied');
 if(a.role==='owner')return null;
 const assigned=latestAssignment(db,a.tenant,a.login);if(!assigned||assigned.profile===null)return null;
 const row=db.rows('SELECT * FROM directory_role_profile WHERE tenant=? AND code=? AND revision=?',a.tenant,assigned.profile,assigned.profile_revision)[0];ok(row,'Missing role profile');
 const v=JSON.parse(row.input);ok(v.baseRole===a.role,'Invalid assigned base role');
 if(revokedAfter(db,a.tenant,row.code,row.revision))return {profile:row.code,profileRevision:row.revision,assignmentRevision:assigned.revision,disabled:true,viewModules:[],operations:['state'],discounts:false,costs:false,profits:false};
 return {profile:row.code,profileRevision:row.revision,assignmentRevision:assigned.revision,viewModules:v.viewModules,operations:v.operations,discounts:v.discounts,costs:v.costs,profits:v.profits,...(v.branchCodes!==undefined?{branchCodes:v.branchCodes}:{})};
}
export function roleProfileCatalog(db,a,v={}){
 initializeRolePolicies(db);owner(db,a);
 const limit=v.limit??100,before=v.before??null;ok(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['limit','before'].includes(k))&&Number.isSafeInteger(limit)&&limit>=1&&limit<=100&&(before===null||key(before)),'Invalid role catalog query');
 const rows=db.rows('SELECT p.* FROM directory_role_profile p WHERE p.tenant=? AND (? IS NULL OR p.code>?) AND p.revision=(SELECT MAX(x.revision) FROM directory_role_profile x WHERE x.tenant=p.tenant AND x.code=p.code) ORDER BY p.code LIMIT ?',a.tenant,before,before,limit+1),profiles=rows.slice(0,limit);
 const members=db.rows("SELECT login,role,active FROM directory_user WHERE tenant=? AND role<>'owner' ORDER BY login",a.tenant).map(r=>({...r,assignment:latestAssignment(db,a.tenant,r.login)??null}));
 return {profiles,members,available:{modules:MODULES,operations:WORKSPACE_ROUTES,branchOperations:BRANCH_SCOPE_ROUTES,baseRoles:roles},nextBefore:rows.length>limit?profiles.at(-1).code:null};
}
