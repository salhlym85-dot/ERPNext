// Planning records only: budgets never post a journal, alter accounts,
// change historical fiscal periods or fabricate actual performance.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const account=v=>typeof v==='string'&&/^\d{4,12}$/.test(v);
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const exact=(v,ks)=>v&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
const safe=v=>{ok(Number.isSafeInteger(v),'Invalid financial budget amount');return v;};
export function initializeFinancialBudgets(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS g_budget_event(tenant TEXT NOT NULL,id TEXT NOT NULL,request TEXT NOT NULL,budget TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),account TEXT NOT NULL,from_date TEXT NOT NULL,to_date TEXT NOT NULL,target INTEGER NOT NULL CHECK(target>=0),active INTEGER NOT NULL CHECK(active IN(0,1)),input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,budget,revision),FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code),CHECK(from_date<=to_date)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS g_budget_account ON g_budget_event(tenant,account,from_date,to_date,budget,revision)");
 for(const op of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS g_budget_immutable_"+op.toLowerCase()+" BEFORE "+op+" ON g_budget_event BEGIN SELECT RAISE(ABORT,'Immutable financial budget history'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS g_budget_revision_gate BEFORE INSERT ON g_budget_event WHEN NEW.revision<>COALESCE((SELECT MAX(r.revision) FROM g_budget_event r WHERE r.tenant=NEW.tenant AND r.budget=NEW.budget),0)+1 OR EXISTS(SELECT 1 FROM g_budget_event r WHERE r.tenant=NEW.tenant AND r.budget=NEW.budget AND (r.account<>NEW.account OR r.from_date<>NEW.from_date OR r.to_date<>NEW.to_date)) OR (NEW.active=1 AND EXISTS(SELECT 1 FROM g_budget_event x WHERE x.tenant=NEW.tenant AND x.account=NEW.account AND x.budget<>NEW.budget AND x.active=1 AND x.from_date<=NEW.to_date AND x.to_date>=NEW.from_date AND x.revision=(SELECT MAX(y.revision) FROM g_budget_event y WHERE y.tenant=x.tenant AND y.budget=x.budget))) BEGIN SELECT RAISE(ABORT,'Financial budget revision or overlap conflict'); END");
 });}
export function saveFinancialBudget(db,a,v,now=new Date().toISOString()){
 ok(a.capabilities?.includes('budget:write'),'Permission denied');
 ok(exact(v,['requestId','budget','expectedRevision','account','from','to','targetMinor','active','note'])&&key(v.requestId)&&(v.budget===null||/^BUD-\d{8}$/.test(v.budget))&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&account(v.account)&&iso(v.from)&&iso(v.to)&&v.from<=v.to&&Date.parse(v.to)-Date.parse(v.from)<=365*86400000&&Number.isSafeInteger(v.targetMinor)&&v.targetMinor>=0&&v.targetMinor<=1e12&&typeof v.active==='boolean'&&typeof v.note==='string'&&v.note===v.note.trim()&&v.note.length<=500&&!/[\u0000-\u001f\u007f]/.test(v.note)&&Number.isFinite(Date.parse(now))&&new Date(now).toISOString()===now,'Invalid financial budget');
 return db.transaction(()=>{const old=db.rows('SELECT * FROM g_budget_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.input===canonical(v),'Financial budget request conflict');return {...old,replayed:true};}
  ok(db.rows("SELECT 1 FROM g_account WHERE tenant=? AND code=? AND root IN('Income','Expense') AND active=1",a.tenant,v.account).length,'Financial budget requires active income or expense account');
  const last=v.budget?db.rows('SELECT * FROM g_budget_event WHERE tenant=? AND budget=? ORDER BY revision DESC LIMIT 1',a.tenant,v.budget)[0]:null;
  if(v.budget){ok(last&&last.revision===v.expectedRevision,'Financial budget revision conflict');ok(last.account===v.account&&last.from_date===v.from&&last.to_date===v.to,'Financial budget scope is immutable');}else ok(v.expectedRevision===0,'Financial budget revision conflict');
  const n=Number(db.rows('SELECT MAX(id) id FROM g_budget_event WHERE tenant=?',a.tenant)[0].id?.slice(4)??0)+1;ok(Number.isSafeInteger(n)&&n<=99999999,'Financial budget sequence exhausted');
  const id='BGE-'+String(n).padStart(8,'0'),budget=v.budget??'BUD-'+String(n).padStart(8,'0');
  const r={tenant:a.tenant,id,request:v.requestId,budget,revision:v.expectedRevision+1,account:v.account,from_date:v.from,to_date:v.to,target:v.targetMinor,active:v.active?1:0,input:canonical(v),actor:a.login,created:now};
  db.run('INSERT INTO g_budget_event VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',...Object.values(r));return {...r,replayed:false};
 });
}
export function financialBudgetPage(db,a,v,all=false){
 ok(a.capabilities?.includes('budget:read')&&v&&iso(v.from)&&iso(v.to)&&v.from<=v.to&&Number.isSafeInteger(v.page)&&v.page>0&&typeof v.query==='string'&&v.query.length<=120,'Invalid financial budget query');
 const q=v.query.trim(),where="e.tenant=? AND e.revision=(SELECT MAX(x.revision) FROM g_budget_event x WHERE x.tenant=e.tenant AND x.budget=e.budget) AND e.from_date<=? AND e.to_date>=? AND (?='' OR instr(e.account,?)>0 OR instr(lower(a.name),lower(?))>0 OR instr(lower(e.budget),lower(?))>0)",args=[a.tenant,v.to,v.from,q,q,q,q],join=" FROM g_budget_event e JOIN g_account a ON a.tenant=e.tenant AND a.code=e.account WHERE "+where;
 const count=db.rows('SELECT COUNT(*) n'+join,...args)[0].n,pages=Math.max(1,Math.ceil(count/50)),page=Math.min(v.page,pages);
 const rows=db.rows('SELECT e.*,a.name,a.root'+join+' ORDER BY e.from_date DESC,e.account,e.budget'+(all?'':' LIMIT 50 OFFSET ?'),...args,...(all?[]:[(page-1)*50])).map(r=>{
  const until=r.to_date<v.to?r.to_date:v.to,label=r.account+' - '+r.name;
  // All monetary amounts are actual sealed GL values, signed by account root.
  // Fiscal closing journals are excluded so closing does not erase spending.
  const x=db.rows("SELECT COALESCE(SUM(debit),0) debit,COALESCE(SUM(credit),0) credit FROM (SELECT l.debit,l.credit FROM p_gl l JOIN p_doc d ON d.tenant=l.tenant AND d.id=l.id WHERE l.tenant=? AND l.account=? AND d.sealed=1 AND d.date BETWEEN ? AND ? UNION ALL SELECT l.debit,l.credit FROM g_line l JOIN g_journal j ON j.tenant=l.tenant AND j.id=l.id WHERE l.tenant=? AND l.account=? AND j.sealed=1 AND j.request NOT LIKE 'NEXT-FISCAL-CLOSE:%' AND j.date BETWEEN ? AND ?)",a.tenant,label,r.from_date,until,a.tenant,r.account,r.from_date,until)[0];
  const actual=safe(r.root==='Expense'?x.debit-x.credit:x.credit-x.debit),remaining=safe(r.target-actual);
  return {id:r.budget,revision:r.revision,account:r.account,label,root:r.root,from:r.from_date,to:r.to_date,asOf:until,targetMinor:r.target,actualMinor:actual,remainingMinor:remaining,active:!!r.active,note:JSON.parse(r.input).note,actor:r.actor,created:r.created};
 });
 return {count,pages,page,rows,canEdit:a.capabilities.includes('budget:write')};
}
