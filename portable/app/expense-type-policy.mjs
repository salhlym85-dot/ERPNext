// Explicit expense account classification; no heuristic inference from names.
// Existing general-purpose accounts are eligible as shared fallback only;
// designated automatic source accounts are NEVER eligible for manual expense.
const ok=(v,m)=>{if(!v)throw Error(m);};
const code=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const categories=['Shared','Employees','Government','Operating','Administrative'];
const isoTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export const EXPENSE_TYPE_TABLE='e_expense_type_event';
export function initializeExpenseTypes(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS e_expense_type_event(tenant TEXT NOT NULL,account TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL,category TEXT NOT NULL CHECK(category IN('Shared','Employees','Government','Operating','Administrative')),enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,account,revision),UNIQUE(tenant,request)) STRICT");
 // Lookup the assigned source account through a tenant/account expression
 // index. EXISTS queries below stop at the first match even for long histories.
 for(const [table,field] of [['a_asset','expenseAccount'],['h_payroll_run','expenseAccount'],['m_completion','differenceAccount']])db.run("CREATE INDEX IF NOT EXISTS e_source_"+table+"_account ON "+table+"(tenant,json_extract(input,'$."+field+"'))");
 for(const op of ['update','delete'])db.run('CREATE TRIGGER IF NOT EXISTS e_expense_type_'+op+' BEFORE '+op.toUpperCase()+" ON e_expense_type_event BEGIN SELECT RAISE(ABORT,'Immutable expense type revision'); END");
});}
function sourceAccount(db,a,account){
 if(account==='5101')return 'CostOfSales';
 for(const [table,field,kind] of [['a_asset','expenseAccount','Depreciation'],['h_payroll_run','expenseAccount','Payroll'],['m_completion','differenceAccount','Manufacturing']]){
  if(db.rows("SELECT 1 FROM "+table+" WHERE tenant=? AND json_extract(input,'$."+field+"')=? LIMIT 1",a.tenant,account).length)return kind;
 }
 return null;
}
export function expenseTypeDirectory(db,a){
 const latest=new Map(db.rows('SELECT e.* FROM e_expense_type_event e WHERE e.tenant=? AND e.revision=(SELECT MAX(r.revision) FROM e_expense_type_event r WHERE r.tenant=e.tenant AND r.account=e.account)',a.tenant).map(r=>[r.account,r]));
 return db.rows("SELECT code,name,active FROM g_account WHERE tenant=? AND root='Expense' AND control='ordinary' AND code<>'5101' ORDER BY code",a.tenant).map(r=>{const policy=latest.get(r.code),reserved=sourceAccount(db,a,r.code);return {...r,category:policy?.category??'Shared',revision:policy?.revision??0,enabled:!!(r.active&&!reserved&&(policy?.enabled??1)),reserved};});
}
export function expenseTypesFor(directory,category='Operating'){
 const candidates=directory.filter(r=>r.enabled&&!r.reserved),specific=candidates.filter(r=>r.category===category);
 return specific.length?specific:candidates.filter(r=>r.category==='Shared');
}
export function guardDirectExpenseTypes(db,a,v){
 // Accepted historic requests remain replayable; historical imports never
 // invoke this guard. New operation cannot bypass configured source policy.
 if(db.rows('SELECT 1 FROM e_expense WHERE tenant=? AND request=?',a.tenant,v?.requestId).length)return;
 const allowed=new Set(expenseTypesFor(expenseTypeDirectory(db,a),v?.category??'Operating').map(r=>r.code));ok(Array.isArray(v?.lines)&&v.lines.every(l=>allowed.has(l.account)),'Expense account is not eligible for selected category or belongs to a source engine');
}
export function saveExpenseType(db,a,v){
 ok(v&&Object.keys(v).length===5&&code(v.requestId)&&code(v.account)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&categories.includes(v.category)&&typeof v.enabled==='boolean','Invalid expense type policy');
 return db.transaction(()=>{
  const replay=db.rows('SELECT * FROM e_expense_type_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(replay){ok(replay.account===v.account&&replay.revision===v.expectedRevision+1&&replay.category===v.category&&replay.enabled===Number(v.enabled),'Expense type request conflict');return {...replay,replayed:true};}
  const account=expenseTypeDirectory(db,a).find(r=>r.code===v.account);ok(account?.active&&!account.reserved,'Expense account belongs to an automatic source engine or is inactive');ok(account.revision===v.expectedRevision,'Expense type changed; refresh the register');
  const row={tenant:a.tenant,account:v.account,revision:v.expectedRevision+1,request:v.requestId,category:v.category,enabled:Number(v.enabled),actor:a.login,created:new Date().toISOString()};db.run('INSERT INTO e_expense_type_event VALUES(?,?,?,?,?,?,?,?)',...Object.values(row));return {...row,replayed:false};
 });
}
export function restoreExpenseTypeRows(db,a,rows,audit,mapped){
 const events=audit.filter(e=>e.action==='expense.type'),seen=new Map();
 ok(events.length===rows.length&&new Set(events.map(e=>e.entity)).size===events.length,'Invalid expense type archive history');
 for(const e of events){const r=rows.find(x=>x.account+':'+x.revision===e.entity),account=r&&db.rows("SELECT 1 FROM g_account WHERE tenant=? AND code=? AND root='Expense' AND control='ordinary'",a.tenant,r.account)[0];ok(r&&account&&r.account!=='5101'&&code(r.request)&&code(r.actor)&&r.actor===e.actor&&categories.includes(r.category)&&[0,1].includes(r.enabled)&&isoTime(r.created)&&r.created<=e.created&&r.revision===(seen.get(r.account)??0)+1,'Invalid expense type archive revision');
  seen.set(r.account,r.revision);const row=mapped(r);db.run('INSERT INTO e_expense_type_event VALUES(?,?,?,?,?,?,?,?)',row.tenant,row.account,row.revision,row.request,row.category,row.enabled,row.actor,row.created);
 }
}
