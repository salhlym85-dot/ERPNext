// Branch identities and warehouse ownership are separate from legal tenant
// identity. Historical warehouses have an implicit MAIN branch. A branch
// warehouse is created and linked atomically; no existing warehouse is
// reassigned, so historical stock movements cannot change branch.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
export const HARD_BRANCH_LIMIT=20;
const schemas=[
 'CREATE TABLE IF NOT EXISTS w_branch(tenant TEXT NOT NULL,code TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,code),UNIQUE(tenant,request),FOREIGN KEY(tenant) REFERENCES w_company(tenant),CHECK(upper(code)<>\'MAIN\')) STRICT',
 'CREATE TABLE IF NOT EXISTS w_branch_rev(tenant TEXT NOT NULL,id TEXT NOT NULL,branch TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=2),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,branch,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,branch) REFERENCES w_branch(tenant,code)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_branch_warehouse(tenant TEXT NOT NULL,id TEXT NOT NULL,branch TEXT NOT NULL,warehouse TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,warehouse),UNIQUE(tenant,request),FOREIGN KEY(tenant,branch) REFERENCES w_branch(tenant,code),FOREIGN KEY(tenant,warehouse) REFERENCES w_warehouse(tenant,code),CHECK(upper(warehouse)<>\'MAIN\')) STRICT',
 ...['w_branch','w_branch_rev','w_branch_warehouse'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable branch history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable branch history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS w_branch_rev_seq BEFORE INSERT ON w_branch_rev WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM w_branch_rev WHERE tenant=NEW.tenant AND branch=NEW.branch),1)+1 OR (json_extract(NEW.input,'$.active')=0 AND EXISTS(SELECT 1 FROM w_branch_warehouse WHERE tenant=NEW.tenant AND branch=NEW.branch)) BEGIN SELECT RAISE(ABORT,'Invalid branch revision'); END",
 "CREATE TRIGGER IF NOT EXISTS w_branch_warehouse_active BEFORE INSERT ON w_branch_warehouse WHEN COALESCE((SELECT json_extract(input,'$.active') FROM w_branch_rev WHERE tenant=NEW.tenant AND branch=NEW.branch ORDER BY revision DESC LIMIT 1),1)=0 BEGIN SELECT RAISE(ABORT,'Branch is inactive'); END"
];
export function initializeBranches(db){db.transaction(()=>{for(const s of schemas)db.run(s);});}
function auth(a,cap='branch:manage'){ok(a&&a.capabilities?.includes(cap)&&key(a.login)&&key(a.tenant),'Permission denied');}
function row(db,a,t,k,v){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,v)[0];}
function replay(db,a,t,v){const p=row(db,a,t,'request',v.requestId);if(p){ok(p.actor===a.login&&p.input===canonical(v),'Branch request conflict');return {...p,replayed:true};}}
function activeBranch(db,a,c){
 const b=row(db,a,'w_branch','code',c);if(!b)return null;
 const rev=db.rows('SELECT * FROM w_branch_rev WHERE tenant=? AND branch=? ORDER BY revision DESC LIMIT 1',a.tenant,c)[0];
 return {code:c,revision:rev?.revision??1,...JSON.parse((rev??b).input),active:rev?JSON.parse(rev.input).active:true};
}
function activeCount(db,a){return 1+db.rows("SELECT COUNT(*) n FROM w_branch b WHERE b.tenant=? AND COALESCE((SELECT json_extract(r.input,'$.active') FROM w_branch_rev r WHERE r.tenant=b.tenant AND r.branch=b.code ORDER BY revision DESC LIMIT 1),1)=1",a.tenant)[0].n;}
function quota(db,a){const limit=a.maxBranches??HARD_BRANCH_LIMIT;ok(Number.isSafeInteger(limit)&&limit>=1&&limit<=HARD_BRANCH_LIMIT&&activeCount(db,a)<limit,'Branch limit reached');}
function next(db,a,t,prefix){const n=db.rows('SELECT COUNT(*) n FROM '+t+' WHERE tenant=?',a.tenant)[0].n+1;ok(n<=10000,'Branch history capacity reached');return prefix+String(n).padStart(8,'0');}
export function registerBranch(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','code','nameAr','nameEn','city'])&&key(v.requestId)&&key(v.code)&&v.code.toUpperCase()!=='MAIN'&&text(v.nameAr)&&text(v.nameEn)&&(v.city===''||text(v.city)),'Invalid branch');
 return db.transaction(()=>{const old=replay(db,a,'w_branch',v);if(old)return old;
  quota(db,a);ok(db.rows('SELECT COUNT(*) n FROM w_branch WHERE tenant=?',a.tenant)[0].n<200,'Branch history capacity reached');
  ok(!db.rows('SELECT 1 FROM w_branch WHERE tenant=? AND upper(code)=upper(?)',a.tenant,v.code).length,'Branch code already exists');
  db.run('INSERT INTO w_branch VALUES(?,?,?,?,?,?)',a.tenant,v.code,v.requestId,canonical(v),a.login,created);
  return {...row(db,a,'w_branch','code',v.code),replayed:false};
 });
}
export function reviseBranch(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','branch','expectedRevision','nameAr','nameEn','city','active'])&&key(v.requestId)&&key(v.branch)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=1&&text(v.nameAr)&&text(v.nameEn)&&(v.city===''||text(v.city))&&typeof v.active==='boolean','Invalid branch revision');
 return db.transaction(()=>{const old=replay(db,a,'w_branch_rev',v);if(old)return old;
  const b=activeBranch(db,a,v.branch);ok(b&&b.revision===v.expectedRevision,'Branch revision conflict');
  if(!v.active)ok(!db.rows('SELECT 1 FROM w_branch_warehouse WHERE tenant=? AND branch=?',a.tenant,v.branch).length,'Branch with warehouse history cannot be archived');
  if(v.active&&!b.active)quota(db,a);
  const id=next(db,a,'w_branch_rev','BRV-');db.run('INSERT INTO w_branch_rev VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.branch,b.revision+1,v.requestId,canonical(v),a.login,created);
  return {...row(db,a,'w_branch_rev','id',id),replayed:false};
 });
}
export function createBranchWarehouse(db,a,v,create,created=new Date().toISOString(),restore=false){
 auth(a);ok(exact(v,['requestId','branch','warehouse','name'])&&key(v.requestId)&&key(v.branch)&&key(v.warehouse)&&v.warehouse.toUpperCase()!=='MAIN'&&text(v.name),'Invalid branch warehouse');
 return db.transaction(()=>{const old=replay(db,a,'w_branch_warehouse',v);if(old)return old;
  const b=activeBranch(db,a,v.branch);ok(b?.active,'Unknown or inactive branch');
  const existing=db.rows('SELECT code FROM w_warehouse WHERE tenant=? AND upper(code)=upper(?)',a.tenant,v.warehouse);ok(restore?existing.length===1&&existing[0].code===v.warehouse:!existing.length,'Warehouse already exists; historical ownership cannot change');
  const w=create({code:v.warehouse,name:v.name});ok(w?.code===v.warehouse,'Branch warehouse creation failed');
  const id=next(db,a,'w_branch_warehouse','BWH-');db.run('INSERT INTO w_branch_warehouse VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.branch,v.warehouse,v.requestId,canonical(v),a.login,created);
  return {...row(db,a,'w_branch_warehouse','id',id),replayed:false};
 });
}
export function branchOfWarehouse(db,a,w){return db.rows("SELECT COALESCE(b.branch,'MAIN') branch FROM w_warehouse w LEFT JOIN w_branch_warehouse b ON b.tenant=w.tenant AND b.warehouse=w.code WHERE w.tenant=? AND w.code=?",a.tenant,w)[0]?.branch??null;}
export function branchDirectory(db,a){
 auth(a,'branch:read');const c=db.rows('SELECT city FROM w_company WHERE tenant=?',a.tenant)[0];if(!c)return {branches:[],activeCount:0,maxBranches:a.maxBranches??HARD_BRANCH_LIMIT,warehouses:[]};
 const branches=[{code:'MAIN',nameAr:'الفرع الرئيسي',nameEn:'Main branch',city:c.city,revision:0,active:true},...db.rows('SELECT code FROM w_branch WHERE tenant=? ORDER BY code',a.tenant).map(r=>{const b=activeBranch(db,a,r.code);return {code:r.code,nameAr:b.nameAr,nameEn:b.nameEn,city:b.city,active:b.active,revision:b.revision};})];
 return {branches,activeCount:activeCount(db,a),maxBranches:a.maxBranches??HARD_BRANCH_LIMIT,warehouses:db.rows("SELECT w.code,w.name,COALESCE(b.branch,'MAIN') branch FROM w_warehouse w LEFT JOIN w_branch_warehouse b ON b.tenant=w.tenant AND b.warehouse=w.code WHERE w.tenant=? ORDER BY branch,w.code",a.tenant)};
}
