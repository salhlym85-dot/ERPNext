// Tenant business communications. Text only, no external delivery. The
// directory-verified recipient is supplied by the trusted Worker. Notes
// have immutable visibility, creator and reference; revisions are auditable.
import {emitNotification,markNotification} from './notification-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const login=v=>typeof v==='string'&&/^[a-z][a-z0-9_.-]{2,39}$/.test(v);
const txt=(v,n)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const schema=[
 "CREATE TABLE IF NOT EXISTS z_message(tenant TEXT NOT NULL,id TEXT NOT NULL,sender TEXT NOT NULL,recipient TEXT NOT NULL,parent TEXT,request TEXT NOT NULL,input TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,parent) REFERENCES z_message(tenant,id),CHECK(sender<>recipient)) STRICT",
 "CREATE INDEX IF NOT EXISTS z_message_recipient ON z_message(tenant,recipient,id)",
 "CREATE INDEX IF NOT EXISTS z_message_sender ON z_message(tenant,sender,id)",
 "CREATE TABLE IF NOT EXISTS z_message_state(tenant TEXT NOT NULL,id TEXT NOT NULL,message TEXT NOT NULL,actor TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN('Read','Unread','Archived')),request TEXT NOT NULL,input TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,message) REFERENCES z_message(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS z_message_state_lookup ON z_message_state(tenant,message,actor,id)",
 "CREATE TABLE IF NOT EXISTS z_note(tenant TEXT NOT NULL,id TEXT NOT NULL,author TEXT NOT NULL,visibility TEXT NOT NULL CHECK(visibility IN('Private','Team')),reference_type TEXT NOT NULL CHECK(reference_type IN('Workspace','Document')),reference_id TEXT,request TEXT NOT NULL,input TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),CHECK((reference_type='Workspace')=(reference_id IS NULL))) STRICT",
 "CREATE TABLE IF NOT EXISTS z_note_rev(tenant TEXT NOT NULL,id TEXT NOT NULL,note TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=2),actor TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,note,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,note) REFERENCES z_note(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS z_note_rev_lookup ON z_note_rev(tenant,note,revision DESC)",
 ...['z_message','z_message_state','z_note','z_note_rev'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable collaboration history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable collaboration history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS z_message_state_participant BEFORE INSERT ON z_message_state WHEN NOT EXISTS(SELECT 1 FROM z_message m WHERE m.tenant=NEW.tenant AND m.id=NEW.message AND (m.recipient=NEW.actor OR m.sender=NEW.actor AND NEW.state='Archived')) BEGIN SELECT RAISE(ABORT,'Invalid message participant'); END",
 "CREATE TRIGGER IF NOT EXISTS z_note_rev_owner BEFORE INSERT ON z_note_rev WHEN NOT EXISTS(SELECT 1 FROM z_note n WHERE n.tenant=NEW.tenant AND n.id=NEW.note AND n.author=NEW.actor) OR NEW.revision<>COALESCE((SELECT MAX(revision) FROM z_note_rev r WHERE r.tenant=NEW.tenant AND r.note=NEW.note),1)+1 BEGIN SELECT RAISE(ABORT,'Invalid note revision'); END"
];
export function initializeCollaboration(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function auth(a){ok(a&&key(a.tenant)&&login(a.login)&&a.capabilities?.includes('collaboration:use'),'Permission denied');}
function read(db,a,t,k,v){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,v)[0];}
function prior(db,a,t,v,actorField){const r=read(db,a,t,'request',v.requestId);if(r){ok(r[actorField]===a.login&&r.input===canonical(v),'Collaboration request conflict');return {...r,replayed:true};}return null;}
function next(db,a,t,prefix){const n=db.rows('SELECT COUNT(*) n FROM '+t+' WHERE tenant=?',a.tenant)[0].n+1;ok(n<=10000,'Collaboration capacity reached');return prefix+String(n).padStart(8,'0');}
export function sendInternalMessage(db,a,v,verifiedRecipient,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','recipient','parent','subject','body'])&&key(v.requestId)&&login(v.recipient)&&v.recipient!==a.login&&(v.parent===null||key(v.parent))&&txt(v.subject,120)&&txt(v.body,4000),'Invalid internal message');
 ok(verifiedRecipient?.login===v.recipient&&verifiedRecipient?.tenant===a.tenant&&verifiedRecipient.active===true,'Permission denied');
 return db.transaction(()=>{const old=prior(db,a,'z_message',v,'sender');if(old)return old;
  if(v.parent){const p=read(db,a,'z_message','id',v.parent);ok(p&&((p.sender===a.login&&p.recipient===v.recipient)||(p.recipient===a.login&&p.sender===v.recipient)),'Permission denied');}
  const id=next(db,a,'z_message','MSG-');db.run('INSERT INTO z_message VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,a.login,v.recipient,v.parent,v.requestId,canonical(v),created);
  emitNotification({...db,transaction:fn=>fn()},{...a,capabilities:['notice:emit']},{recipient:v.recipient,category:'messages',sourceType:'Message',sourceId:id,eventKey:'new',priority:'Info',titleAr:'رسالة داخلية جديدة',titleEn:'New internal message'},created);
  return {...read(db,a,'z_message','id',id),replayed:false};
 });
}
export function markInternalMessage(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','message','state'])&&key(v.requestId)&&key(v.message)&&['Read','Unread','Archived'].includes(v.state),'Invalid message status');
 return db.transaction(()=>{const old=prior(db,a,'z_message_state',v,'actor');if(old)return old;
  const m=read(db,a,'z_message','id',v.message);ok(m&&(m.recipient===a.login||m.sender===a.login&&v.state==='Archived'),'Permission denied');
  const id=next(db,a,'z_message_state','MS-');db.run('INSERT INTO z_message_state VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,m.id,a.login,v.state,v.requestId,canonical(v),created);
  if(m.recipient===a.login){const n=db.rows("SELECT id FROM z_notice WHERE tenant=? AND recipient=? AND source_type='Message' AND source_id=?",a.tenant,a.login,m.id)[0];ok(n,'Missing message notification');markNotification({...db,transaction:fn=>fn()},{...a,capabilities:['notice:read']},{requestId:'msg-notice:'+id,notice:n.id,state:v.state==='Archived'?'Dismissed':v.state},created);}
  return {...read(db,a,'z_message_state','id',id),replayed:false};
 });
}
function listQuery(v){
 ok(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['includeArchived','limit','before'].includes(k))&&typeof v.includeArchived==='boolean'&&(v.limit===undefined||Number.isSafeInteger(v.limit)&&v.limit>=1&&v.limit<=100)&&(v.before===undefined||v.before===null||key(v.before)),'Invalid collaboration query');
}
export function internalMessages(db,a,v){
 auth(a);listQuery(v);
 const query="SELECT m.*,COALESCE((SELECT s.state FROM z_message_state s WHERE s.tenant=m.tenant AND s.message=m.id AND s.actor=? ORDER BY s.id DESC LIMIT 1),CASE WHEN m.sender=? THEN 'Sent' ELSE 'Unread' END) status FROM z_message m WHERE m.tenant=? AND (m.sender=? OR m.recipient=?)";
 const args=[a.login,a.login,a.tenant,a.login,a.login],limit=v.limit??100;
 const unread=db.rows("SELECT COUNT(*) n FROM ("+query+") WHERE recipient=? AND status='Unread'",...args,a.login)[0].n;
 const page=db.rows("SELECT * FROM ("+query+") WHERE (? OR status<>'Archived') AND (? IS NULL OR id<?) ORDER BY id DESC LIMIT ?",...args,Number(v.includeArchived),v.before??null,v.before??null,limit+1),rows=page.slice(0,limit);
 return {unread,messages:rows.map(r=>({id:r.id,sender:r.sender,recipient:r.recipient,parent:r.parent,created:r.created,status:r.status,subject:JSON.parse(r.input).subject,body:JSON.parse(r.input).body})),nextBefore:page.length>limit?rows.at(-1).id:null};
}
function referenceOK(a,v,allowed){ok(v.referenceType==='Workspace'&&v.referenceId===null||v.referenceType==='Document'&&key(v.referenceId)&&allowed(v.referenceId),'Permission denied');}
export function createNote(db,a,v,allowed,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','visibility','referenceType','referenceId','title','body'])&&key(v.requestId)&&['Private','Team'].includes(v.visibility)&&txt(v.title,120)&&txt(v.body,4000),'Invalid note');
 if(v.visibility==='Team')ok(a.capabilities.includes('collaboration:share'),'Permission denied');referenceOK(a,v,allowed);
 return db.transaction(()=>{const old=prior(db,a,'z_note',v,'author');if(old)return old;
  const id=next(db,a,'z_note','NOTE-');db.run('INSERT INTO z_note VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,a.login,v.visibility,v.referenceType,v.referenceId,v.requestId,canonical(v),created);return {...read(db,a,'z_note','id',id),replayed:false};
 });
}
export function reviseNote(db,a,v,allowed,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','note','expectedRevision','title','body','archived'])&&key(v.requestId)&&key(v.note)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=1&&txt(v.title,120)&&txt(v.body,4000)&&typeof v.archived==='boolean','Invalid note revision');
 return db.transaction(()=>{const old=prior(db,a,'z_note_rev',v,'actor');if(old)return old;
  const n=read(db,a,'z_note','id',v.note);ok(n&&n.author===a.login,'Permission denied');referenceOK(a,JSON.parse(n.input),allowed);
  const rev=db.rows('SELECT MAX(revision) revision FROM z_note_rev WHERE tenant=? AND note=?',a.tenant,n.id)[0].revision??1;ok(rev===v.expectedRevision,'Note revision conflict');
  const id=next(db,a,'z_note_rev','NR-');db.run('INSERT INTO z_note_rev VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,n.id,rev+1,a.login,v.requestId,canonical(v),created);return {...read(db,a,'z_note_rev','id',id),replayed:false};
 });
}
export function notesInbox(db,a,v,allowed){
 auth(a);listQuery(v);const limit=v.limit??100,result=[];let before=v.before??null;
 for(;;){
  const rows=db.rows("SELECT n.*,r.revision rev,r.input revised,r.created revision_created FROM z_note n LEFT JOIN z_note_rev r ON r.tenant=n.tenant AND r.note=n.id AND r.revision=(SELECT MAX(x.revision) FROM z_note_rev x WHERE x.tenant=n.tenant AND x.note=n.id) WHERE n.tenant=? AND (n.author=? OR n.visibility='Team') AND (? IS NULL OR n.id<?) AND (? OR COALESCE(json_extract(r.input,'$.archived'),0)=0) ORDER BY n.id DESC LIMIT 100",a.tenant,a.login,before,before,Number(v.includeArchived));
  if(!rows.length)break;
  for(const n of rows){
   if(n.reference_type==='Document'&&!allowed(n.reference_id))continue;
   const input=JSON.parse(n.revised??n.input);result.push({id:n.id,author:n.author,visibility:n.visibility,referenceType:n.reference_type,referenceId:n.reference_id,revision:n.rev??1,title:input.title,body:input.body,archived:input.archived??false,updated:n.revision_created??n.created,canEdit:n.author===a.login});
   if(result.length===limit)return result;
  }
  if(rows.length<100)break;before=rows.at(-1).id;
 }
 return result;
}
