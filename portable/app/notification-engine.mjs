// Internal, durable notification inbox. Application services generate the
// source facts; never accept notification content or recipients directly
// from public endpoints. No external messaging or fabricated push receipt.
import {settingsState} from './settings-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const schema=[
 "CREATE TABLE IF NOT EXISTS z_notice(tenant TEXT NOT NULL,id TEXT NOT NULL,recipient TEXT NOT NULL,category TEXT NOT NULL,source_type TEXT NOT NULL,source_id TEXT NOT NULL,event_key TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,recipient,source_type,source_id,event_key)) STRICT",
 "CREATE INDEX IF NOT EXISTS z_notice_inbox ON z_notice(tenant,recipient,id)",
 "CREATE TABLE IF NOT EXISTS z_notice_state(tenant TEXT NOT NULL,id TEXT NOT NULL,notice TEXT NOT NULL,recipient TEXT NOT NULL,request TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN('Read','Unread','Dismissed')),input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,notice) REFERENCES z_notice(tenant,id),CHECK(actor=recipient)) STRICT",
 "CREATE INDEX IF NOT EXISTS z_notice_state_lookup ON z_notice_state(tenant,notice,id)",
 ...['z_notice','z_notice_state'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable notification history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable notification history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS z_notice_state_recipient BEFORE INSERT ON z_notice_state WHEN NOT EXISTS(SELECT 1 FROM z_notice n WHERE n.tenant=NEW.tenant AND n.id=NEW.notice AND n.recipient=NEW.recipient) BEGIN SELECT RAISE(ABORT,'Invalid notification recipient'); END"
];
export function initializeNotifications(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function authorize(a,cap){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes(cap),'Permission denied');}
// Immutable, fixed-width identifiers are allocated inside the same transaction.
// The primary-key maximum avoids counting the entire historical table per event.
export function nextNotificationId(db,tenant,table){
 const prefixes={z_notice:'NT-',z_notice_state:'NS-',z_alert:'AL-'};ok(Object.hasOwn(prefixes,table),'Invalid notification sequence');const prefix=prefixes[table];
 const last=db.rows('SELECT MAX(id) id FROM '+table+' WHERE tenant=?',tenant)[0].id;
 const n=last===null?1:Number(last.slice(prefix.length))+1;
 ok(last===null||new RegExp('^'+prefix+'[0-9]{8}$').test(last),'Invalid notification sequence history');
 ok(Number.isSafeInteger(n)&&n>=1&&n<=20000,table==='z_alert'?'Alert history capacity reached':'Notification capacity reached');
 return prefix+String(n).padStart(8,'0');
}
export function emitNotification(db,a,v,created=new Date().toISOString()){
 authorize(a,'notice:emit');ok(exact(v,['recipient','category','sourceType','sourceId','eventKey','priority','titleAr','titleEn'])&&key(v.recipient)&&['inventory','pos','messages','notes','system'].includes(v.category)&&key(v.sourceType)&&key(v.sourceId)&&key(v.eventKey)&&['Info','Warning','Urgent'].includes(v.priority)&&txt(v.titleAr,180)&&txt(v.titleEn,180),'Invalid notification evidence');
 return db.transaction(()=>{const prior=db.rows('SELECT * FROM z_notice WHERE tenant=? AND recipient=? AND source_type=? AND source_id=? AND event_key=?',a.tenant,v.recipient,v.sourceType,v.sourceId,v.eventKey)[0];
  if(prior){ok(prior.input===canonical(v),'Notification evidence conflict');return {...prior,replayed:true};}
  const id=nextNotificationId(db,a.tenant,'z_notice');db.run('INSERT INTO z_notice VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.recipient,v.category,v.sourceType,v.sourceId,v.eventKey,canonical(v),a.login,created);return {...db.rows('SELECT * FROM z_notice WHERE tenant=? AND id=?',a.tenant,id)[0],replayed:false};
 });
}
export function markNotification(db,a,v,created=new Date().toISOString()){
 authorize(a,'notice:read');ok(exact(v,['requestId','notice','state'])&&key(v.requestId)&&key(v.notice)&&['Read','Unread','Dismissed'].includes(v.state),'Invalid notification update');
 return db.transaction(()=>{const old=db.rows('SELECT * FROM z_notice_state WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.actor===a.login&&old.input===canonical(v),'Notification request conflict');return {...old,replayed:true};}
  ok(db.rows('SELECT 1 FROM z_notice WHERE tenant=? AND id=? AND recipient=?',a.tenant,v.notice,a.login).length,'Permission denied');
  const id=nextNotificationId(db,a.tenant,'z_notice_state');db.run('INSERT INTO z_notice_state VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,v.notice,a.login,v.requestId,v.state,canonical(v),a.login,created);return {...db.rows('SELECT * FROM z_notice_state WHERE tenant=? AND id=?',a.tenant,id)[0],replayed:false};
 });
}
export function validateNotificationQuery(v){
 ok(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['includeMuted','includeDismissed','includeResolved','limit','before'].includes(k))&&typeof v.includeMuted==='boolean'&&typeof v.includeDismissed==='boolean'&&(v.includeResolved===undefined||typeof v.includeResolved==='boolean')&&(v.limit===undefined||Number.isSafeInteger(v.limit)&&v.limit>=1&&v.limit<=100)&&(v.before===undefined||v.before===null||key(v.before)),'Invalid notification query');
}
export function notificationInbox(db,a,v){
 authorize(a,'notice:read');validateNotificationQuery(v);
 const muted=settingsState(db,{...a,capabilities:[...a.capabilities,'settings:read']}).effective.mutedCategories;
 const query="SELECT n.*,COALESCE((SELECT s.state FROM z_notice_state s WHERE s.tenant=n.tenant AND s.notice=n.id ORDER BY s.id DESC LIMIT 1),'Unread') status,EXISTS(SELECT 1 FROM z_alert a WHERE a.tenant=n.tenant AND a.notice=n.id AND a.kind='Resolve') resolved,(SELECT a.input FROM z_alert a WHERE a.tenant=n.tenant AND a.notice=n.id AND a.kind='Open') business_fact FROM z_notice n WHERE n.tenant=? AND n.recipient=?";
 let conditions=" WHERE category IN(SELECT value FROM json_each(?)) AND (? OR json_extract(input,'$.priority') IN('Warning','Urgent') OR category NOT IN(SELECT value FROM json_each(?))) AND (? OR status<>'Dismissed') AND (? OR NOT resolved)";
 const args=[a.tenant,a.login,JSON.stringify(a.allowedNoticeCategories??['inventory','pos','messages','notes','system']),Number(v.includeMuted),JSON.stringify(muted),Number(v.includeDismissed),Number(v.includeResolved??false)];
 if(Array.isArray(a.roleProfile?.branchCodes)){
  const branch=JSON.stringify(a.roleProfile.branchCodes);
  conditions+=" AND (q.source_type='Message' OR (q.source_type='StockLow' AND EXISTS(SELECT 1 FROM w_warehouse w LEFT JOIN w_branch_warehouse b ON b.tenant=w.tenant AND b.warehouse=w.code WHERE w.tenant=q.tenant AND w.code=json_extract(q.business_fact,'$.target.warehouse') AND COALESCE(b.branch,'MAIN') IN(SELECT value FROM json_each(?)))) OR (q.source_type='POSClose' AND EXISTS(SELECT 1 FROM ps_close c JOIN ps_shift s ON s.tenant=c.tenant AND s.id=c.shift JOIN ps_terminal t ON t.tenant=s.tenant AND t.id=s.terminal JOIN w_warehouse w ON w.tenant=t.tenant AND w.code=json_extract(t.input,'$.warehouse') LEFT JOIN w_branch_warehouse b ON b.tenant=w.tenant AND b.warehouse=w.code WHERE c.tenant=q.tenant AND c.id=q.source_id AND COALESCE(b.branch,'MAIN') IN(SELECT value FROM json_each(?)))) OR (q.source_type='StaleCart' AND EXISTS(SELECT 1 FROM ps_cart c JOIN ps_shift s ON s.tenant=c.tenant AND s.id=c.shift JOIN ps_terminal t ON t.tenant=s.tenant AND t.id=s.terminal JOIN w_warehouse w ON w.tenant=t.tenant AND w.code=json_extract(t.input,'$.warehouse') LEFT JOIN w_branch_warehouse b ON b.tenant=w.tenant AND b.warehouse=w.code WHERE c.tenant=q.tenant AND c.id=q.source_id AND COALESCE(b.branch,'MAIN') IN(SELECT value FROM json_each(?)))))";
  args.push(branch,branch,branch);
 }
 const unread=db.rows("SELECT COUNT(*) n FROM ("+query+") q"+conditions+" AND status='Unread'",...args)[0].n;
 const limit=v.limit??100,page=db.rows("SELECT * FROM ("+query+") q"+conditions+" AND (? IS NULL OR id<?) ORDER BY id DESC LIMIT ?",...args,v.before??null,v.before??null,limit+1);
 const rows=page.slice(0,limit);
 return {unread,entries:rows.map(r=>({id:r.id,category:r.category,sourceType:r.source_type,sourceId:r.source_id,created:r.created,status:r.status,resolved:!!r.resolved,...JSON.parse(r.input),...(r.business_fact?{business:JSON.parse(r.business_fact)}:{})})),nextBefore:page.length>limit?rows.at(-1).id:null};
}
