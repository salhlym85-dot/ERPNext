// Reporting hierarchy only: account codes, classifications and historical
// posting evidence never change when a group is created, moved or renamed.
const ok=(v,m)=>{if(!v)throw Error(m);},roots=['Asset','Liability','Equity','Income','Expense'];
const key=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(x),txt=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=120&&!/[\u0000-\u001f\u007f]/.test(x);
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
const schema=[
 "CREATE TABLE IF NOT EXISTS g_group_event(tenant TEXT NOT NULL,id TEXT NOT NULL,group_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),root TEXT NOT NULL CHECK(root IN('Asset','Liability','Equity','Income','Expense')),parent TEXT,name TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN(0,1)),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,group_id,revision),UNIQUE(tenant,request),CHECK(parent IS NULL OR parent<>group_id)) STRICT",
 "CREATE TABLE IF NOT EXISTS g_group_assignment(tenant TEXT NOT NULL,id TEXT NOT NULL,account TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),group_id TEXT,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,account,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code)) STRICT",
 ...['g_group_event','g_group_assignment'].flatMap(t=>['update','delete'].map(e=>"CREATE TRIGGER IF NOT EXISTS "+t+"_"+e+" BEFORE "+e.toUpperCase()+" ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable account hierarchy'); END")),
 "CREATE TRIGGER IF NOT EXISTS g_group_event_revision BEFORE INSERT ON g_group_event WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM g_group_event WHERE tenant=NEW.tenant AND group_id=NEW.group_id),0)+1 OR EXISTS(SELECT 1 FROM g_group_event WHERE tenant=NEW.tenant AND group_id=NEW.group_id AND root<>NEW.root) OR (NEW.parent IS NOT NULL AND NOT EXISTS(SELECT 1 FROM g_group_event g WHERE g.tenant=NEW.tenant AND g.group_id=NEW.parent AND g.root=NEW.root AND g.active=1 AND g.revision=(SELECT MAX(revision) FROM g_group_event WHERE tenant=g.tenant AND group_id=g.group_id))) BEGIN SELECT RAISE(ABORT,'Invalid account group revision'); END",
 "CREATE TRIGGER IF NOT EXISTS g_group_assignment_revision BEFORE INSERT ON g_group_assignment WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM g_group_assignment WHERE tenant=NEW.tenant AND account=NEW.account),0)+1 OR (NEW.group_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM g_group_event g JOIN g_account a ON a.tenant=g.tenant AND a.root=g.root WHERE g.tenant=NEW.tenant AND a.code=NEW.account AND g.group_id=NEW.group_id AND g.active=1 AND g.revision=(SELECT MAX(revision) FROM g_group_event WHERE tenant=g.tenant AND group_id=g.group_id))) BEGIN SELECT RAISE(ABORT,'Invalid account group assignment'); END"
];
export function initializeAccountTree(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
const auth=a=>ok(a?.capabilities?.includes('chart:admin'),'Permission denied');
const now=v=>ok(typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString()===v,'Invalid group timestamp');
function next(db,a,table,prefix){const last=db.rows('SELECT MAX(id) id FROM '+table+' WHERE tenant=?',a.tenant)[0].id,n=last?Number(last.slice(prefix.length))+1:1;ok(Number.isSafeInteger(n)&&n>0&&n<=99999999,'Account hierarchy sequence exhausted');return prefix+String(n).padStart(8,'0');}
function read(db,a,t,col,v){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+col+'=? ORDER BY revision DESC LIMIT 1',a.tenant,v)[0];}
export function accountTreeState(db,a){
 const groups=db.rows('SELECT g.* FROM g_group_event g WHERE g.tenant=? AND g.revision=(SELECT MAX(revision) FROM g_group_event WHERE tenant=g.tenant AND group_id=g.group_id) ORDER BY root,name,group_id',a.tenant);
 const assignments=db.rows('SELECT g.* FROM g_group_assignment g WHERE g.tenant=? AND g.revision=(SELECT MAX(revision) FROM g_group_assignment WHERE tenant=g.tenant AND account=g.account) ORDER BY account',a.tenant);
 return {groups,assignments};
}
export function reviseAccountGroup(db,a,v,created=new Date().toISOString()){
 auth(a);now(created);ok(exact(v,['requestId','group','expectedRevision','root','parent','name','active'])&&key(v.requestId)&&(v.group===null||key(v.group))&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&roots.includes(v.root)&&(v.parent===null||key(v.parent))&&txt(v.name)&&typeof v.active==='boolean','Invalid account group');
 return db.transaction(()=>{const previous=read(db,a,'g_group_event','request',v.requestId);if(previous){ok(previous.input===canonical(v),'Group request conflict');return {...previous,replayed:true};}
  const current=v.group?read(db,a,'g_group_event','group_id',v.group):null;ok(v.group?current&&current.revision===v.expectedRevision&&current.root===v.root:v.expectedRevision===0&&v.active,'Account group revision changed');
  const state=accountTreeState(db,a),by=new Map(state.groups.map(g=>[g.group_id,g])),parent=v.parent?by.get(v.parent):null;
  ok(!v.parent||parent?.active===1&&parent.root===v.root,'Invalid account group parent');
  const path=new Set(v.group?[v.group]:[]);let p=parent;while(p){ok(!path.has(p.group_id)&&path.size<12,'Account group hierarchy cycle or depth');path.add(p.group_id);p=p.parent?by.get(p.parent):null;}
  if(!v.group)ok(path.size<12,'Account group hierarchy cycle or depth');
  // Moving a group moves its entire subtree, not just its own depth.
  if(v.group){let frontier=[v.group],depth=0;const visited=new Set();while(frontier.length){ok(path.size+depth<=12,'Account group hierarchy cycle or depth');for(const id of frontier){ok(!visited.has(id),'Account group hierarchy cycle or depth');visited.add(id);}frontier=state.groups.filter(g=>frontier.includes(g.parent)).map(g=>g.group_id);depth++;}}
  ok(!state.groups.some(g=>g.group_id!==v.group&&g.root===v.root&&g.parent===v.parent&&g.name===v.name&&g.active===1&&v.active),'Duplicate account group name');
  if(!v.active)ok(!state.groups.some(g=>g.parent===v.group&&g.active===1)&&!state.assignments.some(x=>x.group_id===v.group),'Move child groups and accounts before deactivating');
  const id=next(db,a,'g_group_event','GRV-'),group=v.group??'GR-'+id.slice(4);
  db.run('INSERT INTO g_group_event VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,group,(current?.revision??0)+1,v.root,v.parent,v.name,v.active?1:0,v.requestId,canonical(v),a.login,created);
  return {...read(db,a,'g_group_event','id',id),replayed:false};
 });
}
export function assignAccountGroup(db,a,v,created=new Date().toISOString()){
 auth(a);now(created);ok(exact(v,['requestId','account','group','expectedRevision'])&&key(v.requestId)&&typeof v.account==='string'&&/^\d{4,12}$/.test(v.account)&&(v.group===null||key(v.group))&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0,'Invalid account assignment');
 return db.transaction(()=>{const previous=read(db,a,'g_group_assignment','request',v.requestId);if(previous){ok(previous.input===canonical(v),'Assignment request conflict');return {...previous,replayed:true};}
  const ac=db.rows('SELECT root FROM g_account WHERE tenant=? AND code=?',a.tenant,v.account)[0],g=v.group?read(db,a,'g_group_event','group_id',v.group):null,prior=read(db,a,'g_group_assignment','account',v.account);
  ok(ac&&(!v.group||g?.active===1&&g.root===ac.root),'Invalid account group assignment');ok((prior?.revision??0)===v.expectedRevision,'Account assignment revision changed');
  const id=next(db,a,'g_group_assignment','GRA-');db.run('INSERT INTO g_group_assignment VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,v.account,(prior?.revision??0)+1,v.group,v.requestId,canonical(v),a.login,created);return {...read(db,a,'g_group_assignment','id',id),replayed:false};
 });
}
