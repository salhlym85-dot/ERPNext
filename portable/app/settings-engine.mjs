import {validatePrintProfile} from './commercial-print-data.mjs';
// Operational preferences, separate from the existing fiscal company
// profile. Revisions are append-only with optimistic concurrency. Company
// owner controls defaults and notification rules; each user owns overrides.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const LANG=['ar','en'],DENSITY=['comfortable','compact'],PAGES=[25,50,100],CATEGORIES=['inventory','pos','messages','notes','system'];
const clone=v=>JSON.parse(JSON.stringify(v));
const defaults={
 company:{language:'ar',density:'comfortable',pageSize:25,displayTimezone:'Asia/Riyadh',alerts:{stockLow:false,stockThreshold:5,drawerVariance:true,staleDraft:false,staleDraftHours:12}},
 user:{language:null,density:null,pageSize:null,mutedCategories:[]}
};
const schema=[
 "CREATE TABLE IF NOT EXISTS z_setting(tenant TEXT NOT NULL,id TEXT NOT NULL,scope TEXT NOT NULL CHECK(scope IN('company','user')),subject TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,scope,subject,revision),UNIQUE(tenant,request),CHECK((scope='company' AND subject='COMPANY') OR (scope='user' AND subject=actor))) STRICT",
 "CREATE INDEX IF NOT EXISTS z_setting_lookup ON z_setting(tenant,scope,subject,revision DESC)",
 "CREATE TRIGGER IF NOT EXISTS z_setting_update BEFORE UPDATE ON z_setting BEGIN SELECT RAISE(ABORT,'Immutable settings revision'); END",
 "CREATE TRIGGER IF NOT EXISTS z_setting_delete BEFORE DELETE ON z_setting BEGIN SELECT RAISE(ABORT,'Immutable settings revision'); END",
 "CREATE TRIGGER IF NOT EXISTS z_setting_revision BEFORE INSERT ON z_setting WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM z_setting s WHERE s.tenant=NEW.tenant AND s.scope=NEW.scope AND s.subject=NEW.subject),0)+1 BEGIN SELECT RAISE(ABORT,'Settings revision conflict'); END"
];
export function initializeSettings(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function authorize(a){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes('settings:read'),'Permission denied');}
function timezone(v){
 ok(typeof v==='string'&&v.length<=64&&/^[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(v),'Invalid display timezone');
 try{new Intl.DateTimeFormat('en',{timeZone:v}).format();}catch{throw Error('Invalid display timezone');}
}
function validate(scope,value){
 if(scope==='company'){
  ok((exact(value,['language','density','pageSize','displayTimezone','alerts'])||exact(value,['language','density','pageSize','displayTimezone','alerts','printing']))&&LANG.includes(value.language)&&DENSITY.includes(value.density)&&PAGES.includes(value.pageSize),'Invalid company preferences');
  timezone(value.displayTimezone);if(Object.hasOwn(value,'printing'))validatePrintProfile(value.printing);const a=value.alerts;
  ok(exact(a,['stockLow','stockThreshold','drawerVariance','staleDraft','staleDraftHours'])&&typeof a.stockLow==='boolean'&&Number.isSafeInteger(a.stockThreshold)&&a.stockThreshold>=0&&a.stockThreshold<=1000000&&typeof a.drawerVariance==='boolean'&&typeof a.staleDraft==='boolean'&&Number.isSafeInteger(a.staleDraftHours)&&a.staleDraftHours>=1&&a.staleDraftHours<=168,'Invalid notification policy');
 }else{
  ok(exact(value,['language','density','pageSize','mutedCategories'])&&(value.language===null||LANG.includes(value.language))&&(value.density===null||DENSITY.includes(value.density))&&(value.pageSize===null||PAGES.includes(value.pageSize))&&Array.isArray(value.mutedCategories)&&value.mutedCategories.every(x=>CATEGORIES.includes(x))&&new Set(value.mutedCategories).size===value.mutedCategories.length,'Invalid user preferences');
 }
}
function latest(db,a,scope,subject){
 const row=db.rows('SELECT * FROM z_setting WHERE tenant=? AND scope=? AND subject=? ORDER BY revision DESC LIMIT 1',a.tenant,scope,subject)[0];
 return {revision:row?.revision??0,value:row?JSON.parse(row.input).value:clone(defaults[scope])};
}
export function settingsState(db,a){
 authorize(a);const company=latest(db,a,'company','COMPANY'),user=latest(db,a,'user',a.login);
 return {company,user,effective:{language:user.value.language??company.value.language,density:user.value.density??company.value.density,pageSize:user.value.pageSize??company.value.pageSize,displayTimezone:company.value.displayTimezone,alerts:company.value.alerts,mutedCategories:user.value.mutedCategories},canEditCompany:a.capabilities.includes('settings:company')};
}
export function saveSettings(db,a,v,created=new Date().toISOString()){
 authorize(a);ok(exact(v,['requestId','scope','expectedRevision','value'])&&key(v.requestId)&&['company','user'].includes(v.scope)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0,'Invalid settings update');
 if(v.scope==='company')ok(a.capabilities.includes('settings:company'),'Permission denied');
 validate(v.scope,v.value);const subject=v.scope==='company'?'COMPANY':a.login;
 return db.transaction(()=>{
  const prior=db.rows('SELECT * FROM z_setting WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];
  if(prior){ok(prior.subject===subject&&prior.scope===v.scope&&prior.actor===a.login&&prior.input===canonical(v),'Settings request conflict');return {...prior,replayed:true};}
  const current=latest(db,a,v.scope,subject);ok(current.revision===v.expectedRevision,'Settings revision conflict');if(v.scope==='company'&&Object.hasOwn(current.value,'printing'))ok(Object.hasOwn(v.value,'printing'),'Company print settings must be preserved');
  const n=db.rows('SELECT COUNT(*) n FROM z_setting WHERE tenant=?',a.tenant)[0].n+1;ok(n<=10000,'Settings revision capacity reached');
  const id='SET-'+String(n).padStart(8,'0');db.run('INSERT INTO z_setting VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,v.scope,subject,current.revision+1,v.requestId,canonical(v),a.login,created);
  return {...db.rows('SELECT * FROM z_setting WHERE tenant=? AND id=?',a.tenant,id)[0],replayed:false};
 });
}
export function settingsHistory(db,a,scope){
 authorize(a);ok(['company','user'].includes(scope),'Invalid settings scope');if(scope==='company')ok(a.capabilities.includes('settings:company'),'Permission denied');
 const subject=scope==='company'?'COMPANY':a.login;
 return db.rows('SELECT id,revision,input,actor,created FROM z_setting WHERE tenant=? AND scope=? AND subject=? ORDER BY revision DESC LIMIT 100',a.tenant,scope,subject);
}
