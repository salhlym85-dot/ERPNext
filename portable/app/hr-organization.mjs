// Organization assignments are effective from their recorded time and preserve
// historical reporting lines. They never modify contractual payroll or access rights.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const clean=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
export function initializeHROrganization(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS h_org_event(tenant TEXT NOT NULL,id TEXT NOT NULL,request TEXT NOT NULL,employee TEXT NOT NULL,manager TEXT,location TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,employee,revision),FOREIGN KEY(tenant,employee) REFERENCES h_employee(tenant,id),FOREIGN KEY(tenant,manager) REFERENCES h_employee(tenant,id),CHECK(manager IS NULL OR manager<>employee)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS h_org_manager ON h_org_event(tenant,manager,employee,revision)");
 for(const op of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS h_org_immutable_"+op.toLowerCase()+" BEFORE "+op+" ON h_org_event BEGIN SELECT RAISE(ABORT,'Immutable organization history'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS h_org_revision_gate BEFORE INSERT ON h_org_event WHEN NEW.revision<>COALESCE((SELECT MAX(r.revision) FROM h_org_event r WHERE r.tenant=NEW.tenant AND r.employee=NEW.employee),0)+1 OR EXISTS(SELECT 1 FROM h_org_event r WHERE r.tenant=NEW.tenant AND r.employee=NEW.employee AND r.created>NEW.created) BEGIN SELECT RAISE(ABORT,'Invalid organization revision'); END");
 });}
export function organizationPerson(db,a,id,asOf){
 const e=db.rows('SELECT id,number,joined FROM h_employee WHERE tenant=? AND id=?',a.tenant,id)[0];if(!e)return null;
 const p=db.rows('SELECT revision,effective,kind,input FROM h_profile WHERE tenant=? AND employee=? AND effective<=? ORDER BY effective DESC,revision DESC LIMIT 1',a.tenant,id,asOf)[0];
 if(!p)return {...e,name:e.number,status:'NotStarted'};
 // An End event contains a reason, not the original employee's name.
 const latest=p.kind==='End'?db.rows("SELECT revision,input FROM h_profile WHERE tenant=? AND employee=? AND kind<>'End' AND revision<? ORDER BY revision DESC LIMIT 1",a.tenant,id,p.revision)[0]:p;
 const correction=latest?db.rows('SELECT input FROM h_profile_correction WHERE tenant=? AND employee=? AND profile_revision=? ORDER BY revision DESC LIMIT 1',a.tenant,id,latest.revision)[0]:null;
 const data=JSON.parse((correction??latest)?.input??'{}');
 return {...e,name:data.name??e.number,department:data.department??'',designation:data.designation??'',status:p.kind==='End'?'Inactive':'Active'};
}
function latest(db,a,employee,cutoff=null){return db.rows('SELECT * FROM h_org_event WHERE tenant=? AND employee=?'+(cutoff?' AND created<=?':'')+' ORDER BY revision DESC LIMIT 1',a.tenant,employee,...(cutoff?[cutoff]:[]))[0]??null;}
export function saveHROrganization(db,a,v,now=new Date().toISOString()){
 ok(a.capabilities?.includes('hr:admin'),'Permission denied');
 ok(exact(v,['requestId','employee','manager','location','expectedRevision','note'])&&key(v.requestId)&&key(v.employee)&&(v.manager===null||key(v.manager))&&v.manager!==v.employee&&clean(v.location,128)&&clean(v.note,256)&&v.note.trim()&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&stamp(now),'Invalid organization assignment');
 return db.transaction(()=>{const old=db.rows('SELECT * FROM h_org_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.input===canonical(v),'Organization request conflict');return {...old,replayed:true};}
  ok(db.rows('SELECT 1 FROM h_employee WHERE tenant=? AND id=?',a.tenant,v.employee).length,'Unknown employee');
  const previous=latest(db,a,v.employee);ok((previous?.revision??0)===v.expectedRevision&&(!previous||previous.created<=now),'Organization revision conflict');
  let manager=v.manager,seen=new Set([v.employee]);
  while(manager){ok(!seen.has(manager)&&seen.size<100,'Organization reporting cycle');seen.add(manager);ok(db.rows('SELECT 1 FROM h_employee WHERE tenant=? AND id=?',a.tenant,manager).length,'Unknown reporting manager');manager=latest(db,a,manager)?.manager??null;}
  const n=Number(db.rows('SELECT MAX(id) id FROM h_org_event WHERE tenant=?',a.tenant)[0].id?.slice(4)??0)+1;ok(Number.isSafeInteger(n)&&n<=99999999,'Organization sequence exhausted');
  const r={tenant:a.tenant,id:'ORG-'+String(n).padStart(8,'0'),request:v.requestId,employee:v.employee,manager:v.manager,location:v.location,revision:v.expectedRevision+1,input:canonical(v),actor:a.login,created:now};
  db.run('INSERT INTO h_org_event VALUES(?,?,?,?,?,?,?,?,?,?)',...Object.values(r));return {...r,replayed:false};
 });
}
export function hrOrganizationView(db,a,employee,asOf,page=1){
 ok(iso(asOf)&&key(employee)&&Number.isSafeInteger(page)&&page>0&&page<=100000,'Invalid organization query');const cutoff=asOf+'T20:59:59.999Z',history=db.rows('SELECT * FROM h_org_event WHERE tenant=? AND employee=? AND created<=? ORDER BY revision DESC',a.tenant,employee,cutoff);
 const row=history[0]??null,manager=row?.manager?organizationPerson(db,a,row.manager,asOf):null;
 const base=' FROM h_org_event e WHERE e.tenant=? AND e.manager=? AND e.created<=? AND e.revision=(SELECT MAX(x.revision) FROM h_org_event x WHERE x.tenant=e.tenant AND x.employee=e.employee AND x.created<=?)',args=[a.tenant,employee,cutoff,cutoff],count=db.rows('SELECT COUNT(*) n'+base,...args)[0].n,pages=Math.max(1,Math.ceil(count/25));page=Math.min(page,pages);const children=db.rows('SELECT e.employee'+base+' ORDER BY e.employee LIMIT 25 OFFSET ?',...args,(page-1)*25).map(r=>organizationPerson(db,a,r.employee,asOf)).filter(Boolean);
 const chain=[];let id=row?.manager,seen=new Set([employee]);while(id){ok(!seen.has(id)&&seen.size<100,'Organization reporting cycle');seen.add(id);chain.push(organizationPerson(db,a,id,asOf));id=latest(db,a,id,cutoff)?.manager??null;}
 return {asOf,revision:row?.revision??0,manager,location:row?.location??'',chain,directReports:children,paging:{count,pages,page},history:history.map(r=>({revision:r.revision,manager:r.manager?organizationPerson(db,a,r.manager,asOf):null,location:r.location,note:JSON.parse(r.input).note,actor:r.actor,created:r.created}))};
}
