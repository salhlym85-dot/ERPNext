import {HARD_BRANCH_LIMIT} from './branch-engine.mjs';
import {BUSINESS_ACTIVITIES,activityModules} from './web/business-activity.mjs';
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
 "CREATE TABLE IF NOT EXISTS directory_private_lab(id INTEGER PRIMARY KEY CHECK(id=1),tenant TEXT NOT NULL UNIQUE,login TEXT NOT NULL UNIQUE,created INTEGER NOT NULL) STRICT",
 "CREATE TRIGGER IF NOT EXISTS private_lab_immutable_update BEFORE UPDATE ON directory_private_lab BEGIN SELECT RAISE(ABORT,'Immutable private lab'); END",
 "CREATE TRIGGER IF NOT EXISTS private_lab_immutable_delete BEFORE DELETE ON directory_private_lab BEGIN SELECT RAISE(ABORT,'Immutable private lab'); END",
 "CREATE TABLE IF NOT EXISTS platform_plan( code TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), request TEXT NOT NULL UNIQUE,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(code,revision)) STRICT",
 "CREATE TABLE IF NOT EXISTS platform_subscription(tenant TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL UNIQUE,plan TEXT NOT NULL,plan_revision INTEGER NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,revision),FOREIGN KEY(plan,plan_revision) REFERENCES platform_plan(code,revision)) STRICT",
 // One customer, one activity. 'All' (no separation) exists for the lab only.
 "CREATE TABLE IF NOT EXISTS platform_activity(tenant TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL UNIQUE,activity TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,revision)) STRICT",
 ...['platform_plan','platform_subscription','platform_activity'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable platform history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable platform history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS platform_plan_seq BEFORE INSERT ON platform_plan WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM platform_plan WHERE code=NEW.code),0)+1 BEGIN SELECT RAISE(ABORT,'Plan revision conflict'); END",
 "CREATE TRIGGER IF NOT EXISTS platform_activity_seq BEFORE INSERT ON platform_activity WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM platform_activity WHERE tenant=NEW.tenant),0)+1 BEGIN SELECT RAISE(ABORT,'Activity revision conflict'); END",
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
  ok(db.rows("SELECT 1 FROM directory_user WHERE tenant=? AND role='owner' AND active=1",v.tenant).length&&!db.rows('SELECT 1 FROM directory_private_lab WHERE tenant=?',v.tenant).length,'Unknown tenant');
  const p=db.rows('SELECT * FROM platform_plan WHERE code=? AND revision=?',v.plan,v.planRevision)[0];
  const current=latestSubscription(db,v.tenant);ok((current?.revision??0)===v.expectedRevision,'Subscription revision conflict');
  // An existing subscription can be suspended or renewed on its pinned
  // plan even when new enrollments are disabled; no historical data purged.
  ok(p&&(JSON.parse(p.input).enabled||current?.plan===v.plan&&current.plan_revision===v.planRevision),'Invalid plan revision');
  // A future revision must not prematurely revoke an active entitlement.
  if(current&&v.status!=='Suspended'){const c=JSON.parse(current.input),day=platformDay(now);ok(!(['Active','Trial'].includes(c.status)&&c.starts<=day&&day<=c.ends&&day<v.starts),'Active subscription cannot be replaced by future start');}
  const live=latestPlan(db,v.plan);ok(p&&(JSON.parse(live.input).enabled||current?.plan===v.plan&&current.plan_revision===v.planRevision),'Plan unavailable for new subscriptions');
  ok(db.rows('SELECT COUNT(*) n FROM platform_subscription')[0].n<100000,'Subscription history capacity reached');
  const revision=(current?.revision??0)+1;
  db.run('INSERT INTO platform_subscription VALUES(?,?,?,?,?,?,?,?)',v.tenant,revision,v.requestId,v.plan,v.planRevision,canonical(v),a.login,now);
  return {...latestSubscription(db,v.tenant),replayed:false};
 });
}
// The developer's own lab is named by alias: its identifier is never listed.
export const LAB_ALIAS='private-lab';
const latestActivity=(db,t)=>db.rows('SELECT * FROM platform_activity WHERE tenant=? ORDER BY revision DESC LIMIT 1',t)[0];
const labActivity=db=>{const lab=db.rows('SELECT tenant FROM directory_private_lab LIMIT 1')[0];if(!lab)return null;const r=latestActivity(db,lab.tenant);return {activity:r&&r.activity!=='All'?r.activity:null,activityRevision:r?.revision??0};};
export function savePlatformActivity(db,a,config,v,now=new Date().toISOString()){
 initializeEntitlements(db);admin(db,a,config);
 ok(exact(v,['requestId','tenant','expectedRevision','activity','reason'])&&key(v.requestId)&&(v.tenant===LAB_ALIAS||tenant(v.tenant))&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&label(v.reason)&&(Object.hasOwn(BUSINESS_ACTIVITIES,v.activity)||v.activity==='All'&&v.tenant===LAB_ALIAS),'Invalid business activity');
 return db.transaction(()=>{
  const old=db.rows('SELECT * FROM platform_activity WHERE request=?',v.requestId)[0];if(old){ok(old.actor===a.login&&old.input===canonical(v),'Activity request conflict');return {tenant:v.tenant,revision:old.revision,activity:old.activity,replayed:true};}
  const lab=db.rows('SELECT tenant FROM directory_private_lab LIMIT 1')[0]?.tenant,target=v.tenant===LAB_ALIAS?lab:v.tenant;
  ok(target&&(v.tenant===LAB_ALIAS||target!==lab&&db.rows("SELECT 1 FROM directory_user WHERE tenant=? AND role='owner' AND active=1",target).length),'Unknown tenant');
  const current=latestActivity(db,target);ok((current?.revision??0)===v.expectedRevision,'Activity revision conflict');
  ok(db.rows('SELECT COUNT(*) n FROM platform_activity')[0].n<100000,'Activity history capacity reached');
  const revision=(current?.revision??0)+1;db.run('INSERT INTO platform_activity VALUES(?,?,?,?,?,?,?)',target,revision,v.requestId,v.activity,canonical(v),a.login,now);
  return {tenant:v.tenant,revision,activity:v.activity,replayed:false};
 });
}
// A plan says what was bought; the activity says which of it applies here.
export function workspaceEntitlement(db,t,now=new Date().toISOString()){
 const e=planEntitlement(db,t,now),r=latestActivity(db,t);if(!r)return e;
 return r.activity==='All'?{...e,activityRevision:r.revision}:{...e,modules:activityModules(e.modules,r.activity),activity:r.activity,activityRevision:r.revision};
}
function planEntitlement(db,t,now){
 ok(tenant(t)&&typeof now==='string'&&Number.isFinite(Date.parse(now))&&new Date(now).toISOString()===now,'Invalid entitlement context');initializeEntitlements(db);
 if(db.rows('SELECT 1 FROM directory_private_lab WHERE tenant=?',t).length)return {managed:false,status:'PrivateLab',modules:[...MODULES],maxUsers:HARD_MEMBER_LIMIT,maxBranches:HARD_BRANCH_LIMIT,canWrite:true,revision:0};
 const sub=latestSubscription(db,t);
 // Existing development tenants were created before plans and must remain
 // usable. This is an explicit legacy policy, not a billable subscription.
 if(!sub&&db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='directory_admission'").length&&db.rows('SELECT requires_subscription FROM directory_admission WHERE tenant=?',t)[0]?.requires_subscription===1)return {managed:true,status:'AwaitingActivation',modules:[],maxUsers:0,maxBranches:0,canWrite:false,revision:0};
 if(!sub)return {managed:false,status:'LegacyPreview',modules:[...MODULES],maxUsers:HARD_MEMBER_LIMIT,maxBranches:HARD_BRANCH_LIMIT,canWrite:true,revision:0};
 const plan=db.rows('SELECT * FROM platform_plan WHERE code=? AND revision=?',sub.plan,sub.plan_revision)[0];ok(plan,'Missing subscribed plan');
 const v=JSON.parse(sub.input),p=JSON.parse(plan.input),day=new Date(Date.parse(now)+3*3600000).toISOString().slice(0,10);
 const status=v.status==='Suspended'?'Suspended':day<v.starts?'Scheduled':day>v.ends?'Expired':v.status;
 return {managed:true,status,modules:[...p.modules],maxUsers:p.maxUsers??HARD_MEMBER_LIMIT,maxBranches:p.maxBranches??HARD_BRANCH_LIMIT,canWrite:status==='Trial'||status==='Active',revision:sub.revision,plan:sub.plan,planRevision:sub.plan_revision,starts:v.starts,ends:v.ends};
}
export function platformCatalog(db,a,config,v){
 initializeEntitlements(db);admin(db,a,config);
 ok(exact(v,['before','limit'])&&(v.before===null||tenant(v.before))&&Number.isSafeInteger(v.limit)&&v.limit>=1&&v.limit<=100,'Invalid platform catalog query');
 const tenants=db.rows("SELECT tenant,login,created,(SELECT COUNT(*) FROM directory_user m WHERE m.tenant=u.tenant AND m.active=1) activeUsers FROM directory_user u WHERE role='owner' AND NOT EXISTS(SELECT 1 FROM directory_private_lab lab WHERE lab.tenant=u.tenant) AND (? IS NULL OR tenant>?) ORDER BY tenant LIMIT ?",v.before,v.before,v.limit+1);
 const page=tenants.slice(0,v.limit);
 return {plans:db.rows('SELECT p.* FROM platform_plan p WHERE p.revision=(SELECT MAX(x.revision) FROM platform_plan x WHERE x.code=p.code) ORDER BY p.code LIMIT 100').map(p=>({revision:p.revision,...JSON.parse(p.input)})),tenants:page.map(r=>({...r,entitlement:workspaceEntitlement(db,r.tenant)})),nextBefore:tenants.length>v.limit?page.at(-1).tenant:null};
}

// Developer management reads only directory/subscription metadata, never
// customer invoices, accounts, attachments, key hashes or sessions.
const PLATFORM_STATES=['AwaitingActivation','LegacyPreview','Scheduled','Trial','Active','Expired','Suspended'];
const platformSearch=x=>typeof x==='string'&&x.length<=120;
const platformPage=n=>Number.isSafeInteger(n)&&n>=1&&n<=100000;
const platformDay=now=>new Date(Date.parse(now)+10800000).toISOString().slice(0,10);
const managementCTE=`WITH last_sub AS (SELECT s.* FROM platform_subscription s WHERE s.revision=(SELECT MAX(x.revision) FROM platform_subscription x WHERE x.tenant=s.tenant)),
 roster AS (SELECT u.tenant,u.login,u.created,u.active,COALESCE(ad.requires_subscription,0) requiresSubscription,
 (SELECT COUNT(*) FROM directory_user m WHERE m.tenant=u.tenant AND m.active=1) activeUsers,COALESCE((SELECT MAX(k.revision) FROM directory_owner_key_event k WHERE k.tenant=u.tenant),0) credentialRevision,
 (SELECT x.activity FROM platform_activity x WHERE x.tenant=u.tenant ORDER BY x.revision DESC LIMIT 1) activity,COALESCE((SELECT MAX(x.revision) FROM platform_activity x WHERE x.tenant=u.tenant),0) activityRevision,
 s.revision,s.plan,s.plan_revision planRevision,json_extract(s.input,'$.starts') starts,json_extract(s.input,'$.ends') ends,
 json_extract(s.input,'$.status') storedStatus,json_extract(p.input,'$.nameAr') planName,json_extract(p.input,'$.nameEn') planNameEn,
 json_extract(p.input,'$.annualPriceMinor') annualPriceMinor,json_extract(p.input,'$.maxUsers') maxUsers,json_extract(p.input,'$.maxBranches') maxBranches,json_extract(p.input,'$.modules') modules,
 CASE WHEN s.revision IS NULL THEN CASE WHEN ad.requires_subscription=1 THEN 'AwaitingActivation' ELSE 'LegacyPreview' END
 WHEN json_extract(s.input,'$.status')='Suspended' THEN 'Suspended' WHEN ?<json_extract(s.input,'$.starts') THEN 'Scheduled' WHEN ?>json_extract(s.input,'$.ends') THEN 'Expired' ELSE json_extract(s.input,'$.status') END status
 FROM directory_user u LEFT JOIN directory_admission ad ON ad.tenant=u.tenant LEFT JOIN last_sub s ON s.tenant=u.tenant
 LEFT JOIN platform_plan p ON p.code=s.plan AND p.revision=s.plan_revision WHERE u.role='owner' AND NOT EXISTS(SELECT 1 FROM directory_private_lab lab WHERE lab.tenant=u.tenant))`;
const planCTE=`WITH latest AS (SELECT p.* FROM platform_plan p WHERE p.revision=(SELECT MAX(x.revision) FROM platform_plan x WHERE x.code=p.code))`;
function managementPage(db,sql,args,page,size=25){
 const count=db.rows('SELECT COUNT(*) n FROM ('+sql+')',...args)[0].n,pages=Math.max(1,Math.ceil(count/size)),current=Math.min(page,pages);
 return {count,pages,page:current,rows:db.rows(sql+' LIMIT ? OFFSET ?',...args,size,(current-1)*size)};
}
function rosterView(r){return {...r,modules:r.modules?JSON.parse(r.modules):[],revision:r.revision??0,planRevision:r.planRevision??0,maxUsers:r.maxUsers??HARD_MEMBER_LIMIT,maxBranches:r.maxBranches??HARD_BRANCH_LIMIT,canWrite:['Active','Trial','LegacyPreview'].includes(r.status)};}
function planPublic(r){const v=JSON.parse(r.input);return {code:r.code,revision:r.revision,nameAr:v.nameAr,nameEn:v.nameEn,modules:v.modules,maxUsers:v.maxUsers??HARD_MEMBER_LIMIT,maxBranches:v.maxBranches??HARD_BRANCH_LIMIT,annualPriceMinor:v.annualPriceMinor,enabled:v.enabled,created:r.created,actor:r.actor,subscriptions:r.subscriptions??null};}
export function platformManagementView(db,a,config,v,now=new Date().toISOString()){
 initializeEntitlements(db);admin(db,a,config);
 ok(exact(v,['query','status','plan','page','planQuery','planPage'])&&platformSearch(v.query)&&platformSearch(v.planQuery)&&['All',...PLATFORM_STATES].includes(v.status)&&(v.plan===''||key(v.plan))&&platformPage(v.page)&&platformPage(v.planPage),'Invalid platform management query');
 const day=platformDay(now),q=v.query.trim(),pq=v.planQuery.trim();
 const args=[day,day,v.status,v.status,v.plan,v.plan,q,q,q,q,q],sql=managementCTE+` SELECT * FROM roster WHERE (?='All' OR status=?) AND (?='' OR plan=?) AND (?='' OR instr(lower(login),lower(?))>0 OR instr(lower(tenant),lower(?))>0 OR instr(lower(COALESCE(planName,'')),lower(?))>0 OR instr(lower(COALESCE(planNameEn,'')),lower(?))>0) ORDER BY created DESC,tenant`;
 // Counts and pages use the same filtered roster. The summary is global.
 const page=managementPage(db,sql,args,v.page);
 const summaryRows=db.rows(managementCTE+' SELECT status,COUNT(*) n,COALESCE(SUM(CASE WHEN status=\'Active\' THEN annualPriceMinor ELSE 0 END),0) nominal FROM roster GROUP BY status',day,day),summary=Object.fromEntries(PLATFORM_STATES.map(s=>[s,0]));
 let nominalAnnualMinor=0;for(const x of summaryRows){summary[x.status]=x.n;nominalAnnualMinor+=x.nominal;}
 summary.total=Object.values(summary).reduce((n,x)=>n+x,0);summary.nominalAnnualMinor=Number.isSafeInteger(nominalAnnualMinor)?nominalAnnualMinor:null;
 const planSql=planCTE+` SELECT p.*,(SELECT COUNT(*) FROM platform_subscription s WHERE s.plan=p.code AND s.revision=(SELECT MAX(x.revision) FROM platform_subscription x WHERE x.tenant=s.tenant)) subscriptions FROM latest p WHERE (?='' OR instr(lower(p.code),lower(?))>0 OR instr(lower(json_extract(p.input,'$.nameAr')),lower(?))>0 OR instr(lower(json_extract(p.input,'$.nameEn')),lower(?))>0) ORDER BY p.code`;
 const plans=managementPage(db,planSql,[pq,pq,pq,pq],v.planPage,20),planStats=db.rows(planCTE+" SELECT COUNT(*) total,COALESCE(SUM(json_extract(input,'$.enabled')=1),0) enabled FROM latest")[0];
 return {day,summary,planStats,lab:labActivity(db),tenants:{...page,rows:page.rows.map(rosterView)},plans:{...plans,rows:plans.rows.map(planPublic)}};
}
export function platformTenantDetail(db,a,config,v,now=new Date().toISOString()){
 initializeEntitlements(db);admin(db,a,config);ok(exact(v,['tenant','page'])&&tenant(v.tenant)&&platformPage(v.page),'Invalid tenant detail');
 const day=platformDay(now),raw=db.rows(managementCTE+' SELECT * FROM roster WHERE tenant=?',day,day,v.tenant)[0];ok(raw,'Unknown tenant');
 const history=managementPage(db,'SELECT s.tenant,s.revision,s.plan,s.plan_revision planRevision,s.input,s.created,s.actor,p.input planInput FROM platform_subscription s JOIN platform_plan p ON p.code=s.plan AND p.revision=s.plan_revision WHERE s.tenant=? ORDER BY s.revision DESC',[v.tenant],v.page);
 const rows=history.rows.map(x=>{const p=JSON.parse(x.planInput),s=JSON.parse(x.input);return {revision:x.revision,plan:x.plan,planRevision:x.planRevision,planName:p.nameAr,annualPriceMinor:p.annualPriceMinor,modules:p.modules,maxUsers:p.maxUsers??HARD_MEMBER_LIMIT,maxBranches:p.maxBranches??HARD_BRANCH_LIMIT,starts:s.starts,ends:s.ends,status:s.status,reason:s.reason,created:x.created,actor:x.actor};});
 const credentialHistory=managementPage(db,'SELECT revision,login,actor,reason,created FROM directory_owner_key_event WHERE tenant=? ORDER BY revision DESC',[v.tenant],v.page);
 const activityHistory=managementPage(db,"SELECT revision,activity,json_extract(input,'$.reason') reason,actor,created FROM platform_activity WHERE tenant=? ORDER BY revision DESC",[v.tenant],v.page);return {tenant:rosterView(raw),history:{...history,rows},credentialHistory,activityHistory};
}
export function platformPlanDetail(db,a,config,v){
 initializeEntitlements(db);admin(db,a,config);ok(exact(v,['code','page'])&&key(v.code)&&platformPage(v.page),'Invalid plan detail');const p=latestPlan(db,v.code);ok(p,'Unknown plan');
 const history=managementPage(db,'SELECT * FROM platform_plan WHERE code=? ORDER BY revision DESC',[v.code],v.page);
 return {plan:planPublic(p),history:{...history,rows:history.rows.map(planPublic)}};
}
