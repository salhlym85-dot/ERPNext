import {workspaceEntitlement,HARD_MEMBER_LIMIT,initializeEntitlements} from './entitlement-engine.mjs';
// Persistent tenant directory. Generated 256-bit login keys (not user-chosen
// passwords) are hashed, never stored or logged. Each session is independent.
const ok=(v,msg)=>{if(!v)throw Error(msg);};
const validLogin=v=>typeof v==='string'&&/^[a-z][a-z0-9_.-]{2,39}$/.test(v);
const validToken=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const validKey=v=>typeof v==='string'&&/^nxk_[a-f0-9]{64}$/.test(v);
const validRole=v=>['owner','accountant','sales','purchasing','viewer'].includes(v);
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
async function digest(v){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}
const hour=3600000,SESSION_TTL=12*hour;
const schemas=[
 "CREATE TABLE IF NOT EXISTS directory_expense_member(tenant TEXT NOT NULL,login TEXT NOT NULL,employee TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN(0,1)),PRIMARY KEY(tenant,login),UNIQUE(tenant,employee),FOREIGN KEY(login) REFERENCES directory_user(login)) STRICT",
 "CREATE TABLE IF NOT EXISTS directory_expense_member_event(id INTEGER PRIMARY KEY,tenant TEXT NOT NULL,login TEXT NOT NULL,employee TEXT NOT NULL,actor TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN(0,1)),created INTEGER NOT NULL) STRICT",
 "CREATE TRIGGER IF NOT EXISTS directory_expense_member_event_update BEFORE UPDATE ON directory_expense_member_event BEGIN SELECT RAISE(ABORT,'Immutable claim member event'); END",
 "CREATE TRIGGER IF NOT EXISTS directory_expense_member_event_delete BEFORE DELETE ON directory_expense_member_event BEGIN SELECT RAISE(ABORT,'Immutable claim member event'); END",
 "CREATE TRIGGER IF NOT EXISTS directory_expense_member_identity BEFORE UPDATE ON directory_expense_member WHEN OLD.tenant<>NEW.tenant OR OLD.login<>NEW.login OR OLD.employee<>NEW.employee BEGIN SELECT RAISE(ABORT,'Immutable employee identity'); END",

 'CREATE TABLE IF NOT EXISTS directory_user(login TEXT PRIMARY KEY,tenant TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN (\'owner\',\'accountant\',\'sales\',\'purchasing\',\'viewer\')),key_hash TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN(0,1)),created INTEGER NOT NULL) STRICT',
 'CREATE TABLE IF NOT EXISTS directory_session(token_hash TEXT PRIMARY KEY,login TEXT NOT NULL,expires INTEGER NOT NULL,FOREIGN KEY(login) REFERENCES directory_user(login)) STRICT',
 'CREATE INDEX IF NOT EXISTS directory_session_login ON directory_session(login)',
 'CREATE TABLE IF NOT EXISTS directory_limit(slot TEXT PRIMARY KEY,hour INTEGER NOT NULL,n INTEGER NOT NULL) STRICT',
 'CREATE TABLE IF NOT EXISTS directory_member_event(id INTEGER PRIMARY KEY,tenant TEXT NOT NULL,actor TEXT NOT NULL,member TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN (\'create\',\'deactivate\',\'reset-key\',\'reactivate\')),created INTEGER NOT NULL) STRICT',
 'CREATE INDEX IF NOT EXISTS directory_member_event_tenant ON directory_member_event(tenant,id DESC)',
 "CREATE TRIGGER IF NOT EXISTS directory_member_event_update BEFORE UPDATE ON directory_member_event BEGIN SELECT RAISE(ABORT,'Immutable member event'); END",
 "CREATE TRIGGER IF NOT EXISTS directory_member_event_delete BEFORE DELETE ON directory_member_event BEGIN SELECT RAISE(ABORT,'Immutable member event'); END",
 "CREATE TABLE IF NOT EXISTS directory_owner_key_event(tenant TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL UNIQUE,login TEXT NOT NULL,actor TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(tenant,revision)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS owner_key_event_update BEFORE UPDATE ON directory_owner_key_event BEGIN SELECT RAISE(ABORT,'Immutable owner key event'); END",
 "CREATE TRIGGER IF NOT EXISTS owner_key_event_delete BEFORE DELETE ON directory_owner_key_event BEGIN SELECT RAISE(ABORT,'Immutable owner key event'); END",
 "CREATE TRIGGER IF NOT EXISTS owner_key_event_seq BEFORE INSERT ON directory_owner_key_event WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM directory_owner_key_event WHERE tenant=NEW.tenant),0)+1 BEGIN SELECT RAISE(ABORT,'Owner key revision conflict'); END"

];
function init(db){db.transaction(()=>{for(const q of schemas)db.run(q);});}
function reserve(db,key,now,limit){
 const window=Math.floor(now/hour),slot=key+':'+window;
 const n=db.rows('SELECT n FROM directory_limit WHERE slot=?',slot)[0]?.n??0;
 if(n>=limit)return false;
 db.run('INSERT INTO directory_limit VALUES(?,?,1) ON CONFLICT(slot) DO UPDATE SET n=n+1',slot,window);
 db.run('DELETE FROM directory_limit WHERE hour<?',window-1);
 return true;
}
// Check every limit before counting: an attempt refused by one limit must not
// use up another, or one blocked caller could exhaust the shared allowance.
function reserveAll(db,limits,now){
 const window=Math.floor(now/hour);
 if(limits.some(([key,limit])=>(db.rows('SELECT n FROM directory_limit WHERE slot=?',key+':'+window)[0]?.n??0)>=limit))return false;
 return limits.every(([key,limit])=>reserve(db,key,now,limit));
}
function sessionRecord(db,login,hash,now){
 db.run('DELETE FROM directory_session WHERE expires<=?',now);
 const active=db.rows('SELECT token_hash FROM directory_session WHERE login=? ORDER BY expires',login);
 if(active.length>=10)db.run('DELETE FROM directory_session WHERE token_hash=?',active[0].token_hash);
 db.run('INSERT INTO directory_session VALUES(?,?,?)',hash,login,now+SESSION_TTL);
}
const rowUser=r=>r?{login:r.login,tenant:r.tenant,role:r.role}:null;
// Provisioning never signs an administrator into a customer's workspace.
export async function provisionOwner(db,input,now=Date.now()){
 return createWorkspace(db,input,now,false);
}
export async function registerWorkspace(db,input,now=Date.now()){
 return createWorkspace(db,input,now,true);
}
async function createWorkspace(db,input,now,signIn){
 init(db);ok(input&&Object.keys(input).every(k=>k==='login')&&validLogin(input.login),'Invalid account name');
 const login=input.login,key='nxk_'+token(),tenant='WS-'+crypto.randomUUID(),session=token(),keyHash=await digest(key),hash=await digest(session);
 const result=db.transaction(()=>{
  if(!reserve(db,'register',now,20))return {failure:'Registration limit reached'};
  if(db.rows('SELECT 1 FROM directory_user WHERE login=?',login).length)return {failure:'Account name unavailable'};
  db.run('CREATE TABLE IF NOT EXISTS directory_admission(tenant TEXT PRIMARY KEY, requires_subscription INTEGER NOT NULL CHECK(requires_subscription IN(0,1))) STRICT');
  db.run('INSERT INTO directory_admission VALUES(?,?)',tenant,signIn?0:1);
  db.run('INSERT INTO directory_user VALUES(?,?,?,?,1,?)',login,tenant,'owner',keyHash,now);
  if(!signIn)return {login,tenant,role:'owner',key};
  sessionRecord(db,login,hash,now);
  return {login,tenant,role:'owner',key,session,expires:now+SESSION_TTL};
 });
 ok(!result.failure,result.failure);return result;
}
function approved(db,tenant,now,inTransaction=false){const r=db.rows('SELECT requires_subscription FROM directory_admission WHERE tenant=?',tenant)[0];if(!r)return false;if(!r.requires_subscription)return true;const e=workspaceEntitlement(inTransaction?{...db,transaction:op=>op()}:db,tenant,new Date(now).toISOString());return e.managed&&e.canWrite;}
// Single persistent private developer lab. The login secret is generated and discarded;
 // normal account login is blocked for this tenant, including any test members.
export async function openDeveloperLab(db,now=Date.now()){
 init(db);initializeEntitlements(db);
 const session=token(),hash=await digest(session),discardedHash=await digest('nxk_'+token()),candidate='WS-'+crypto.randomUUID(),candidateLogin='next-lab-'+token().slice(0,18);
 return db.transaction(()=>{
  let lab=db.rows('SELECT tenant,login FROM directory_private_lab WHERE id=1')[0];
  if(!lab){
   db.run('CREATE TABLE IF NOT EXISTS directory_admission(tenant TEXT PRIMARY KEY, requires_subscription INTEGER NOT NULL CHECK(requires_subscription IN(0,1))) STRICT');
   db.run('INSERT INTO directory_admission VALUES(?,0)',candidate);
   db.run('INSERT INTO directory_user VALUES(?,?,?,?,1,?)',candidateLogin,candidate,'owner',discardedHash,now);
   db.run('INSERT INTO directory_private_lab VALUES(1,?,?,?)',candidate,candidateLogin,now);
   lab={tenant:candidate,login:candidateLogin};
  }
  ok(db.rows("SELECT 1 FROM directory_user WHERE tenant=? AND login=? AND role='owner' AND active=1",lab.tenant,lab.login).length,'Permission denied');
  sessionRecord(db,lab.login,hash,now);
  return {session,actor:{...lab,role:'owner',privateLab:true,entitlement:workspaceEntitlement({...db,transaction:fn=>fn()},lab.tenant,new Date(now).toISOString())}};
 });
}
export async function signInWorkspace(db,input,now=Date.now(),enforceAdmission=false){
 init(db);if(enforceAdmission)initializeEntitlements(db);ok(input&&Object.keys(input).every(k=>['login','key'].includes(k))&&validLogin(input.login)&&validKey(input.key),'Invalid account or access key');
 const login=input.login,keyHash=await digest(input.key),session=token(),hash=await digest(session);
 const result=db.transaction(()=>{
  if(!reserveAll(db,[['login-global',120],['login-'+login,12]],now))return null;
  const r=db.rows('SELECT login,tenant,role,key_hash,active FROM directory_user WHERE login=?',login)[0];
  const expected=r?.key_hash??'0'.repeat(64);
  let delta=0;for(let i=0;i<64;i++)delta|=expected.charCodeAt(i)^keyHash.charCodeAt(i);
  // Commit attempt counters even on failure; do not throw inside transaction.
  if(delta!==0||!r?.active||enforceAdmission&&(!approved(db,r.tenant,now,true)||db.rows('SELECT 1 FROM directory_private_lab WHERE tenant=?',r.tenant).length))return null;
  sessionRecord(db,login,hash,now);
  return {...rowUser(r),session,expires:now+SESSION_TTL};
 });
 ok(result,'Invalid account or access key, or too many attempts');
 return result;
}
// A supervisor key is checked only for this operation. No new session,
// reusable approval token or credential is returned to the cashier.
export async function verifyPOSSupervisor(db,caller,input,now=Date.now()){
 init(db);ok(caller&&input&&Object.keys(input).length===2&&validLogin(input.login)&&validKey(input.key),'Permission denied');
 const hash=await digest(input.key);
 const approvedActor=db.transaction(()=>{
  if(!reserveAll(db,[['pos-approval-global',120],['pos-approval-caller-'+caller.login,12],['pos-approval-target-'+input.login,12]],now))return null;
  const r=db.rows('SELECT login,tenant,role,key_hash,active FROM directory_user WHERE login=?',input.login)[0],expected=r?.key_hash??'0'.repeat(64);
  let diff=0;for(let i=0;i<64;i++)diff|=expected.charCodeAt(i)^hash.charCodeAt(i);
  if(diff!==0||r?.active!==1||r.tenant!==caller.tenant||!['owner','accountant'].includes(r.role))return null;
  return rowUser(r);
 });
 ok(approvedActor,'Permission denied');return approvedActor;
}
export async function authenticateWorkspace(db,session,now=Date.now(),enforceAdmission=false){
 init(db);if(!validToken(session))return null;
 const hash=await digest(session);
 const row=db.rows('SELECT u.login,u.tenant,u.role FROM directory_session s JOIN directory_user u ON u.login=s.login WHERE s.token_hash=? AND s.expires>? AND u.active=1',hash,now)[0];
 return row&&(!enforceAdmission||approved(db,row.tenant,now))?rowUser(row):null;
}
export async function signOutWorkspace(db,session){
 init(db);if(validToken(session))db.run('DELETE FROM directory_session WHERE token_hash=?',await digest(session));return {ok:true};
}
function memberEvent(db,a,login,action,now){db.run('INSERT INTO directory_member_event(tenant,actor,member,action,created) VALUES(?,?,?,?,?)',a.tenant,a.login,login,action,now);}
export async function createWorkspaceMember(db,actor,input,now=Date.now()){
 init(db);ok(actor?.role==='owner','Permission denied');
 ok(input&&Object.keys(input).every(k=>['login','role'].includes(k))&&validLogin(input.login)&&validRole(input.role)&&input.role!=='owner','Invalid member policy');
 const key='nxk_'+token(),hash=await digest(key);
 const entitlement=workspaceEntitlement(db,actor.tenant,new Date(now).toISOString());
 ok(entitlement.canWrite,'Permission denied');
 return db.transaction(()=>{
  const owner=db.rows('SELECT role,tenant,active FROM directory_user WHERE login=?',actor.login)[0];
  ok(owner?.active===1&&owner.role==='owner'&&owner.tenant===actor.tenant,'Permission denied');
  ok(db.rows('SELECT COUNT(*) n FROM directory_user WHERE tenant=?',actor.tenant)[0].n<HARD_MEMBER_LIMIT&&db.rows('SELECT COUNT(*) n FROM directory_user WHERE tenant=? AND active=1',actor.tenant)[0].n<entitlement.maxUsers,'Member limit reached');
  ok(!db.rows('SELECT 1 FROM directory_user WHERE login=?',input.login).length,'Account name unavailable');
  db.run('INSERT INTO directory_user VALUES(?,?,?,?,1,?)',input.login,actor.tenant,input.role,hash,now);memberEvent(db,actor,input.login,'create',now);
  return {login:input.login,role:input.role,key};
 });
}
export function listWorkspaceMembers(db,actor){
 init(db);ok(actor?.role==='owner','Permission denied');
 return db.rows('SELECT login,role,active,created FROM directory_user WHERE tenant=? ORDER BY created,login',actor.tenant);
}
export function deactivateWorkspaceMember(db,actor,input,now=Date.now()){
 init(db);ok(actor?.role==='owner'&&validLogin(input?.login)&&input.login!==actor.login,'Permission denied');
 return db.transaction(()=>{
  const member=db.rows('SELECT tenant,role,active FROM directory_user WHERE login=?',input.login)[0];
  ok(member?.tenant===actor.tenant&&member.role!=='owner','Unknown member');
  if(member.active){db.run('UPDATE directory_user SET active=0 WHERE login=?',input.login);memberEvent(db,actor,input.login,'deactivate',now);}db.run('DELETE FROM directory_session WHERE login=?',input.login);
  return {ok:true};
 });
}

// No existing access secret is ever retrievable. A deliberate reset issues a
// new one and invalidates every old session. Reactivation keeps the same actor
// identity and immutable document/role history, subject to the active quota.
export async function resetWorkspaceMemberKey(db,actor,input,reactivate=false,now=Date.now()){
 init(db);ok(actor?.role==='owner'&&input&&Object.keys(input).length===1&&validLogin(input.login)&&input.login!==actor.login,'Permission denied');
 const key='nxk_'+token(),hash=await digest(key),entitlement=workspaceEntitlement(db,actor.tenant,new Date(now).toISOString());ok(entitlement.canWrite,'Permission denied');
 return db.transaction(()=>{
  const owner=db.rows("SELECT 1 FROM directory_user WHERE login=? AND tenant=? AND active=1 AND role='owner'",actor.login,actor.tenant)[0];ok(owner,'Permission denied');
  const member=db.rows('SELECT tenant,role,active FROM directory_user WHERE login=?',input.login)[0];ok(member?.tenant===actor.tenant&&member.role!=='owner','Unknown member');
  ok(reactivate?!member.active:!!member.active,reactivate?'Member already active':'Member inactive');
  if(reactivate)ok(db.rows('SELECT COUNT(*) n FROM directory_user WHERE tenant=? AND active=1',actor.tenant)[0].n<entitlement.maxUsers,'Member limit reached');
  db.run('UPDATE directory_user SET key_hash=?,active=1 WHERE login=?',hash,input.login);db.run('DELETE FROM directory_session WHERE login=?',input.login);
  memberEvent(db,actor,input.login,reactivate?'reactivate':'reset-key',now);return {login:input.login,role:member.role,key};
 });
}

// This recovery action is reachable only through the independently verified
// developer session. A fresh key is returned once, never persisted in plaintext.
// Retrying a lost response acknowledges the change without disclosing a key.
export async function resetPlatformOwnerKey(db,actor,input,now=Date.now()){
 init(db);initializeEntitlements(db);const keys=['tenant','login','requestId','expectedRevision','reason'];
 ok(actor?.role==='developer'&&actor.login==='platform-developer'&&input&&Object.keys(input).length===keys.length&&keys.every(k=>Object.hasOwn(input,k))&&/^WS-[a-f0-9-]{36}$/.test(input.tenant)&&validLogin(input.login)&&typeof input.requestId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(input.requestId)&&Number.isSafeInteger(input.expectedRevision)&&input.expectedRevision>=0&&typeof input.reason==='string'&&input.reason.trim().length>=3&&input.reason.length<=120&&!/[\u0000-\u001f\u007f]/.test(input.reason),'Permission denied');
 const key='nxk_'+token(),hash=await digest(key),reason=input.reason.trim();
 return db.transaction(()=>{
  const old=db.rows('SELECT * FROM directory_owner_key_event WHERE request=?',input.requestId)[0];
  if(old){ok(old.tenant===input.tenant&&old.login===input.login&&old.reason===reason&&old.revision===input.expectedRevision+1,'Owner key request conflict');return {tenant:old.tenant,login:old.login,revision:old.revision,replayed:true,key:null};}
  const owner=db.rows("SELECT 1 FROM directory_user WHERE tenant=? AND login=? AND role='owner' AND active=1",input.tenant,input.login)[0];ok(owner&&!db.rows('SELECT 1 FROM directory_private_lab WHERE tenant=?',input.tenant).length,'Unknown owner');
  const revision=db.rows('SELECT COALESCE(MAX(revision),0) n FROM directory_owner_key_event WHERE tenant=?',input.tenant)[0].n;ok(revision===input.expectedRevision,'Owner key revision conflict');
  ok(reserve(db,'developer-owner-key-'+input.tenant,now,3),'Owner key recovery limit reached');
  db.run("UPDATE directory_user SET key_hash=? WHERE tenant=? AND login=? AND role='owner'",hash,input.tenant,input.login);
  db.run('DELETE FROM directory_session WHERE login=?',input.login);
  db.run('INSERT INTO directory_owner_key_event VALUES(?,?,?,?,?,?,?)',input.tenant,revision+1,input.requestId,input.login,actor.login,reason,now);
  return {tenant:input.tenant,login:input.login,revision:revision+1,replayed:false,key};
 });
}

export function workspaceMemberHistory(db,actor,input={}){
 init(db);ok(actor?.role==='owner'&&input&&Object.keys(input).every(x=>['before','limit'].includes(x)),'Permission denied');const before=input.before??null,limit=input.limit??50;ok((before===null||Number.isSafeInteger(before)&&before>0)&&Number.isSafeInteger(limit)&&limit>=1&&limit<=100,'Invalid member history');
 const rows=db.rows('SELECT id,actor,member,action,created FROM directory_member_event WHERE tenant=? AND (? IS NULL OR id<?) ORDER BY id DESC LIMIT ?',actor.tenant,before,before,limit+1);return {events:rows.slice(0,limit),next:rows.length>limit?rows[limit-1].id:null};
}

// Directory proof is scoped to the authenticated tenant. Return only the
// active recipient identity, never credentials or session information.
export function verifyMessageRecipient(db,a,v){
 init(db);ok(a&&validLogin(a.login)&&validLogin(v?.recipient)&&v.recipient!==a.login,'Permission denied');
 const row=db.rows('SELECT login,tenant,active FROM directory_user WHERE login=? AND tenant=? AND active=1',v.recipient,a.tenant)[0];
 ok(row,'Permission denied');return {login:row.login,tenant:row.tenant,active:true};
}
export function listMessageRecipients(db,a){
 init(db);ok(a&&validLogin(a.login),'Permission denied');
 return db.rows('SELECT login,role FROM directory_user WHERE tenant=? AND active=1 AND login<>? ORDER BY login',a.tenant,a.login);
}

// Safe additive upgrade. The previous explicitly authorized preview cleanup
// must NEVER be replayed against a newly bound or restored directory. Preserve
// accounts, sessions, role history and admissions. Unknown historical public
// accounts remain recoverable by the platform owner, but cannot bypass plans.
export function initializeDirectoryProtection(db,now=Date.now()){
 init(db);initializeEntitlements(db);return db.transaction(()=>{
  db.run('CREATE TABLE IF NOT EXISTS directory_admission(tenant TEXT PRIMARY KEY, requires_subscription INTEGER NOT NULL CHECK(requires_subscription IN(0,1))) STRICT');
  db.run('CREATE TABLE IF NOT EXISTS directory_security_migration(id TEXT PRIMARY KEY, accounts INTEGER NOT NULL,sessions INTEGER NOT NULL,created INTEGER NOT NULL) STRICT');
  const historical=db.rows("SELECT accounts,sessions,created FROM directory_security_migration WHERE id='private-platform-20270101'")[0];
  db.run("CREATE TRIGGER IF NOT EXISTS directory_owner_admitted BEFORE INSERT ON directory_user WHEN NEW.role='owner' AND NOT EXISTS(SELECT 1 FROM directory_admission WHERE tenant=NEW.tenant) BEGIN SELECT RAISE(ABORT,'Owner provisioning required'); END");
  if(historical)return {accountProtection:true,previousCleanupRecorded:historical.accounts>0||historical.sessions>0};
  // Do not grant an unrestricted subscription exemption to a legacy owner
  // whose admission predates the controlled provisioning process. Valid
  // subscribed customers and the private developer lab retain their access.
  db.run("INSERT OR IGNORE INTO directory_admission SELECT tenant,1 FROM directory_user WHERE role='owner' AND NOT EXISTS(SELECT 1 FROM directory_private_lab lab WHERE lab.tenant=directory_user.tenant)");
  db.run("UPDATE directory_admission SET requires_subscription=1 WHERE requires_subscription=0 AND NOT EXISTS(SELECT 1 FROM directory_private_lab lab WHERE lab.tenant=directory_admission.tenant)");
  // The original marker also prevents an older rolled-back application from
  // rerunning the historical DELETE migration. No accounts or sessions removed.
  db.run("INSERT INTO directory_security_migration VALUES('private-platform-20270101',0,0,?)",now);
  return {accountProtection:true,previousCleanupRecorded:false};
 });
}

export function expenseMember(db,a){return db.rows('SELECT employee FROM directory_expense_member WHERE tenant=? AND login=? AND active=1',a.tenant,a.login)[0]?.employee??null;}
export function expenseMembers(db,a){init(db);ok(a.role==='owner','Permission denied');return db.rows('SELECT login,employee,active FROM directory_expense_member WHERE tenant=? ORDER BY login',a.tenant);}
export function bindExpenseMember(db,a,v,verifiedEmployee,now=Date.now()){
 init(db);ok(a.role==='owner'&&workspaceEntitlement(db,a.tenant).canWrite,'Permission denied');
 ok(v&&Object.keys(v).sort().join(',')==='active,employee,login'&&validLogin(v.login)&&typeof v.employee==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v.employee)&&typeof v.active==='boolean','Invalid employee member binding');
 return db.transaction(()=>{const member=db.rows('SELECT tenant,role,active FROM directory_user WHERE login=?',v.login)[0];ok(member?.tenant===a.tenant&&member.role!=='owner'&&(!v.active||member.active===1),'Unknown member');
 const existing=db.rows('SELECT employee,active FROM directory_expense_member WHERE tenant=? AND login=?',a.tenant,v.login)[0];ok(!existing||existing.employee===v.employee,'Employee identity is immutable');if(v.active)ok(verifiedEmployee===v.employee,'Employee identity not verified');else ok(existing,'Unknown binding');
 if(existing?.active===Number(v.active))return {ok:true,replayed:true};if(existing)db.run('UPDATE directory_expense_member SET active=? WHERE tenant=? AND login=?',Number(v.active),a.tenant,v.login);else db.run('INSERT INTO directory_expense_member VALUES(?,?,?,1)',a.tenant,v.login,v.employee);
 db.run('INSERT INTO directory_expense_member_event(tenant,login,employee,actor,active,created) VALUES(?,?,?,?,?,?)',a.tenant,v.login,v.employee,a.login,Number(v.active),now);return {ok:true,replayed:false};});
}
