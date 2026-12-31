import {HARD_BRANCH_LIMIT} from './branch-engine.mjs';
// Platform administration lives in the directory, not in the financial
// workspace. A platform administrator is a separately configured identity;
// an ordinary tenant owner is never implicitly a platform administrator.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const tenant=v=>typeof v==='string'&&/^WS-[a-f0-9-]{36}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const label=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export const MODULES=Object.freeze(['sales','purchasing','inventory','accounting','bank','expenses','hr','payroll','projects','rental','manufacturing','pos','assets']);
export const HARD_MEMBER_LIMIT=30;
const schema=[
 "CREATE TABLE IF NOT EXISTS platform_plan( code TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), request TEXT NOT NULL UNIQUE,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(code,revision)) STRICT",
 "CREATE TABLE IF NOT EXISTS platform_subscription(tenant TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL UNIQUE,plan TEXT NOT NULL,plan_revision INTEGER NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,revision),FOREIGN KEY(plan,plan_revision) REFERENCES platform_plan(code,revision)) STRICT",
 ...['platform_plan','platform_subscription'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable platform history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable platform history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS platform_plan_seq BEFORE INSERT ON platform_plan WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM platform_plan WHERE code=NEW.code),0)+1 BEGIN SELECT RAISE(ABORT,'Plan revision conflict'); END",
 "CREATE TRIGGER IF NOT EXISTS platform_subscription_seq BEFORE INSERT ON platform_subscription WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM platform_subscription WHERE tenant=NEW.tenant),0)+1 BEGIN SELECT RAISE(ABORT,'Subscription revision conflict'); END"
];
export function initializeEntitlements(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
export function isPlatformAdmin(a,config){
 return !!(a?.role==='developer'&&a.login==='platform-developer'&&config?.developer===true||a&&a.role==='owner'&&tenant(config?.tenant)&&key(config?.login)&&a.tenant===config.tenant&&a.login===config.login);
}
function admin(db,a,config){
 ok(isPlatformAdmin(a,config)&&(a.role==='developer'||db.rows("SELECT 1 FROM directory_user WHERE login=? AND tenant=? AND role='owner' AND active=1",a.login,a.tenant).length),'Permission denied');
}
function latestPlan(db,code){return db.rows('SELECT * FROM platform_plan WHERE code=? ORDER BY revision DESC LIMIT 1',code)[0];}
function latestSubscription(db,tenant){return db.rows('SELECT * FROM platform_subscription WHERE tenant=? ORDER BY revision DESC LIMIT 1',tenant)[0];}
function validatePlan(v){
 ok((exact(v,['requestId','code','expectedRevision','nameAr','nameEn','modules','maxUsers','annualPriceMinor','enabled'])||exact(v,['requestId','code','expectedRevision','nameAr','nameEn','modules','maxUsers','maxBranches','annualPriceMinor','enabled']))&&key(v.requestId)&&key(v.code)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&label(v.nameAr)&&label(v.nameEn)&&Array.isArray(v.modules)&&v.modules.length>0&&v.modules.every(x=>MODULES.includes(x))&&new Set(v.modules).size===v.modules.length&&(v.maxUsers===null||Number.isSafeInteger(v.maxUsers)&&v.maxUsers>=1&&v.maxUsers<=HARD_MEMBER_LIMIT)&&(v.maxBranches===undefined||v.maxBranches===null||Number.isSafeInteger(v.maxBranches)&&v.maxBranches>=1&&v.maxBranches<=HARD_BRANCH_LIMIT)&&Number.isSafeInteger(v.annualPriceMinor)&&v.annualPriceMinor>=0&&v.annualPriceMinor<=100000000&&typeof v.enabled==='boolean','Invalid plan');
}
export function savePlatformPlan(db,a,config,v,now=new Date().toISOString()){
 initializeEntitlements(db);admin(db,a,config);validatePlan(v);
 return db.transaction(()=>{
  const old=db.rows('SELECT * FROM platform_plan WHERE request=?',v.requestId)[0];if(old){ok(old.actor===a.login&&old.input===canonical(v),'Plan request conflict');return {...old,replayed:true};}
  const p=latestPlan(db,v.code);ok((p?.revision??0)===v.expectedRevision,'Plan revision conflict');
  ok(db.rows('SELECT COUNT(*) n FROM platform_plan')[0].n<10000,'Plan history capacity reached');
  const revision=(p?.revision??0)+1;db.run('INSERT INTO platform_plan VALUES(?,?,?,?,?,?)',v.code,revision,v.requestId,canonical(v),a.login,now);
  return {...latestPlan(db,v.code),replayed:false};
 });
}
export function savePlatformSubscription(db,a,config,v,now=new Date().toISOString()){
 initializeEntitlements(db);admin(db,a,config);
 ok(exact(v,['requestId','tenant','expectedRevision','plan','planRevision','starts','ends','status','reason'])&&key(v.requestId)&&tenant(v.tenant)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&key(v.plan)&&Number.isSafeInteger(v.planRevision)&&v.planRevision>0&&date(v.starts)&&date(v.ends)&&v.starts<=v.ends&&['Trial','Active','Suspended'].includes(v.status)&&label(v.reason),'Invalid subscription');
 return db.transaction(()=>{
  const old=db.rows('SELECT * FROM platform_subscription WHERE request=?',v.requestId)[0];if(old){ok(old.actor===a.login&&old.input===canonical(v),'Subscription request conflict');return {...old,replayed:true};}
  ok(db.rows("SELECT 1 FROM directory_user WHERE tenant=? AND role='owner' AND active=1",v.tenant).length,'Unknown tenant');
  const p=db.rows('SELECT * FROM platform_plan WHERE code=? AND revision=?',v.plan,v.planRevision)[0];
  const current=latestSubscription(db,v.tenant);ok((current?.revision??0)===v.expectedRevision,'Subscription revision conflict');
  // An existing subscription can be suspended or renewed on its pinned
  // plan even when new enrollments are disabled; no historical data purged.
  ok(p&&(JSON.parse(p.input).enabled||current?.plan===v.plan&&current.plan_revision===v.planRevision),'Invalid plan revision');
  const live=latestPlan(db,v.plan);ok(p&&(JSON.parse(live.input).enabled||current?.plan===v.plan&&current.plan_revision===v.planRevision),'Plan unavailable for new subscriptions');
  ok(db.rows('SELECT COUNT(*) n FROM platform_subscription')[0].n<100000,'Subscription history capacity reached');
  const revision=(current?.revision??0)+1;
  db.run('INSERT INTO platform_subscription VALUES(?,?,?,?,?,?,?,?)',v.tenant,revision,v.requestId,v.plan,v.planRevision,canonical(v),a.login,now);
  return {...latestSubscription(db,v.tenant),replayed:false};
 });
}
export function workspaceEntitlement(db,t,now=new Date().toISOString()){
 ok(tenant(t)&&typeof now==='string'&&Number.isFinite(Date.parse(now))&&new Date(now).toISOString()===now,'Invalid entitlement context');initializeEntitlements(db);
 const sub=latestSubscription(db,t);
 // Existing development tenants were created before plans and must remain
 // usable. This is an explicit legacy policy, not a billable subscription.
 if(!sub)return {managed:false,status:'LegacyPreview',modules:[...MODULES],maxUsers:HARD_MEMBER_LIMIT,maxBranches:HARD_BRANCH_LIMIT,canWrite:true,revision:0};
 const plan=db.rows('SELECT * FROM platform_plan WHERE code=? AND revision=?',sub.plan,sub.plan_revision)[0];ok(plan,'Missing subscribed plan');
 const v=JSON.parse(sub.input),p=JSON.parse(plan.input),day=new Date(Date.parse(now)+3*3600000).toISOString().slice(0,10);
 const status=v.status==='Suspended'?'Suspended':day<v.starts?'Scheduled':day>v.ends?'Expired':v.status;
 return {managed:true,status,modules:[...p.modules],maxUsers:p.maxUsers??HARD_MEMBER_LIMIT,maxBranches:p.maxBranches??HARD_BRANCH_LIMIT,canWrite:status==='Trial'||status==='Active',revision:sub.revision,plan:sub.plan,planRevision:sub.plan_revision,starts:v.starts,ends:v.ends};
}
export function platformCatalog(db,a,config,v){
 initializeEntitlements(db);admin(db,a,config);
 ok(exact(v,['before','limit'])&&(v.before===null||tenant(v.before))&&Number.isSafeInteger(v.limit)&&v.limit>=1&&v.limit<=100,'Invalid platform catalog query');
 const tenants=db.rows("SELECT tenant,login,created,(SELECT COUNT(*) FROM directory_user m WHERE m.tenant=u.tenant AND m.active=1) activeUsers FROM directory_user u WHERE role='owner' AND (? IS NULL OR tenant>?) ORDER BY tenant LIMIT ?",v.before,v.before,v.limit+1);
 const page=tenants.slice(0,v.limit);
 return {plans:db.rows('SELECT p.* FROM platform_plan p WHERE p.revision=(SELECT MAX(x.revision) FROM platform_plan x WHERE x.code=p.code) ORDER BY p.code LIMIT 100').map(p=>({revision:p.revision,...JSON.parse(p.input)})),tenants:page.map(r=>({...r,entitlement:workspaceEntitlement(db,r.tenant)})),nextBefore:tenants.length>v.limit?page.at(-1).tenant:null};
}
