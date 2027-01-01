// Independent, exact, append-only SAR general-journal engine. No UI.
// Integration must preserve existing source-document GL and subledgers.
const ok=(v,m)=>{if(!v)throw Error(m);};
const MAX=1_000_000_000_000;
const FISCAL_CLOSE_PREFIX='NEXT-FISCAL-CLOSE:';
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(s);
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const strict=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&Object.keys(v).every(x=>k.includes(x));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const ROOTS=['Asset','Liability','Equity','Income','Expense'];
export const CORE_CHART=Object.freeze([
 ['1101','ذمم العملاء','Asset','receivable'],['1102','الصندوق','Asset','cash'],['1103','المخزون','Asset','inventory'],['1104','ضريبة المدخلات','Asset','tax'],['1105','البنك','Asset','bank'],
 ['2101','ذمم الموردين','Liability','payable'],['2102','ضريبة المخرجات','Liability','tax'],['3100','رأس المال','Equity','ordinary'],['3200','الأرباح المبقاة','Equity','ordinary'],
 ['4101','إيرادات المبيعات','Income','ordinary'],['5101','تكلفة المبيعات والمشتريات','Expense','ordinary']
].map(Object.freeze));
const schema=[
 "CREATE TABLE IF NOT EXISTS g_account(tenant TEXT NOT NULL,code TEXT NOT NULL,name TEXT NOT NULL,root TEXT NOT NULL CHECK(root IN('Asset','Liability','Equity','Income','Expense')),control TEXT NOT NULL CHECK(control IN('ordinary','cash','bank','receivable','payable','inventory','tax')),active INTEGER NOT NULL CHECK(active IN(0,1)),PRIMARY KEY(tenant,code)) STRICT",
 "CREATE TABLE IF NOT EXISTS g_journal(tenant TEXT NOT NULL,id TEXT NOT NULL,request TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Manual Journal','Opening Balance','Cash Transfer','Reversal')),date TEXT NOT NULL,memo TEXT NOT NULL,payload TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,original TEXT,sealed INTEGER NOT NULL CHECK(sealed IN(0,1)),PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,original),FOREIGN KEY(tenant,original) REFERENCES g_journal(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS g_line(tenant TEXT NOT NULL,id TEXT NOT NULL,idx INTEGER NOT NULL CHECK(idx BETWEEN 0 AND 99),account TEXT NOT NULL,debit INTEGER NOT NULL CHECK(debit BETWEEN 0 AND 1000000000000),credit INTEGER NOT NULL CHECK(credit BETWEEN 0 AND 1000000000000),CHECK((debit>0 AND credit=0) OR (credit>0 AND debit=0)),PRIMARY KEY(tenant,id,idx),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code)) STRICT",
 "CREATE TABLE IF NOT EXISTS g_sequence(tenant TEXT NOT NULL,series TEXT NOT NULL,n INTEGER NOT NULL CHECK(n>0),PRIMARY KEY(tenant,series)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS g_journal_insert BEFORE INSERT ON g_journal WHEN NEW.sealed<>0 BEGIN SELECT RAISE(ABORT,'Journal must be unsealed'); END",
 "CREATE TRIGGER IF NOT EXISTS g_journal_seal BEFORE UPDATE ON g_journal WHEN OLD.sealed<>0 OR NEW.sealed<>1 OR NEW.tenant IS NOT OLD.tenant OR NEW.id IS NOT OLD.id OR NEW.request IS NOT OLD.request OR NEW.kind IS NOT OLD.kind OR NEW.date IS NOT OLD.date OR NEW.memo IS NOT OLD.memo OR NEW.payload IS NOT OLD.payload OR NEW.actor IS NOT OLD.actor OR NEW.created IS NOT OLD.created OR NEW.original IS NOT OLD.original OR (SELECT COUNT(*) FROM g_line WHERE tenant=OLD.tenant AND id=OLD.id)<2 OR (SELECT COALESCE(SUM(debit-credit),0) FROM g_line WHERE tenant=OLD.tenant AND id=OLD.id)<>0 OR (SELECT COALESCE(SUM(debit),0) FROM g_line WHERE tenant=OLD.tenant AND id=OLD.id) NOT BETWEEN 1 AND 1000000000000 OR NOT json_valid(OLD.payload) OR json_extract(OLD.payload,'$.kind') IS NOT OLD.kind OR json_extract(OLD.payload,'$.requestId') IS NOT OLD.request OR json_extract(OLD.payload,'$.date') IS NOT OLD.date OR json_extract(OLD.payload,'$.memo') IS NOT OLD.memo OR json_extract(OLD.payload,'$.original') IS NOT OLD.original OR (OLD.kind<>'Reversal' AND ((SELECT COUNT(*) FROM g_line WHERE tenant=OLD.tenant AND id=OLD.id) IS NOT json_array_length(OLD.payload,'$.lines') OR EXISTS(SELECT 1 FROM g_line l WHERE l.tenant=OLD.tenant AND l.id=OLD.id AND (l.account IS NOT json_extract(OLD.payload,'$.lines['||l.idx||'].account') OR l.debit IS NOT json_extract(OLD.payload,'$.lines['||l.idx||'].debit') OR l.credit IS NOT json_extract(OLD.payload,'$.lines['||l.idx||'].credit'))))) OR (OLD.kind='Reversal' AND (OLD.original IS NULL OR json_array_length(OLD.payload,'$.lines') IS NOT 0 OR (SELECT COUNT(*) FROM g_line WHERE tenant=OLD.tenant AND id=OLD.id)<>(SELECT COUNT(*) FROM g_line WHERE tenant=OLD.tenant AND id=OLD.original) OR EXISTS(SELECT 1 FROM g_line l LEFT JOIN g_line o ON o.tenant=l.tenant AND o.id=OLD.original AND o.idx=l.idx WHERE l.tenant=OLD.tenant AND l.id=OLD.id AND (l.account IS NOT o.account OR l.debit IS NOT o.credit OR l.credit IS NOT o.debit)))) BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",
 "CREATE TRIGGER IF NOT EXISTS g_line_insert BEFORE INSERT ON g_line WHEN COALESCE((SELECT sealed FROM g_journal WHERE tenant=NEW.tenant AND id=NEW.id),-1)<>0 OR NOT EXISTS(SELECT 1 FROM g_account WHERE tenant=NEW.tenant AND code=NEW.account AND active=1 AND control IN('ordinary','cash','bank')) BEGIN SELECT RAISE(ABORT,'Frozen journal'); END",
 "CREATE TRIGGER IF NOT EXISTS g_journal_delete BEFORE DELETE ON g_journal BEGIN SELECT RAISE(ABORT,'Immutable journal'); END",
 "CREATE TRIGGER IF NOT EXISTS g_line_update BEFORE UPDATE ON g_line BEGIN SELECT RAISE(ABORT,'Immutable journal line'); END",
 "CREATE TRIGGER IF NOT EXISTS g_line_delete BEFORE DELETE ON g_line BEGIN SELECT RAISE(ABORT,'Immutable journal line'); END",
 "CREATE TRIGGER IF NOT EXISTS g_account_classification BEFORE UPDATE ON g_account WHEN NEW.tenant IS NOT OLD.tenant OR NEW.code IS NOT OLD.code OR NEW.root IS NOT OLD.root OR NEW.control IS NOT OLD.control OR NEW.name IS NOT OLD.name OR NEW.active IS NOT OLD.active BEGIN SELECT RAISE(ABORT,'Immutable account classification'); END",
 "CREATE TRIGGER IF NOT EXISTS g_account_delete BEFORE DELETE ON g_account BEGIN SELECT RAISE(ABORT,'Account deletion prohibited'); END"
];
export function initializeAccounting(db){db.transaction(()=>{for(const sql of schema)db.run(sql);});}
function authorize(a,cap){ok(a&&validId(a.tenant)&&typeof a.login==='string'&&a.capabilities?.includes(cap),'Permission denied');}
export function seedAccountingChart(db,a){
 authorize(a,'chart:admin');return db.transaction(()=>{
  for(const [code,name,root,control] of CORE_CHART){db.run('INSERT OR IGNORE INTO g_account VALUES(?,?,?,?,?,1)',a.tenant,code,name,root,control);const found=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,code)[0];ok(found&&found.name===name&&found.root===root&&found.control===control&&found.active===1,'Invalid existing chart classification');}
 });
}
// A lazily created independent liability control account for goods received
// but not billed. Existing payable control blocks direct manual postings in
// both the application and g_line trigger, without rewriting old chart rows.
// Choose an unused reserved-range code, never take over a historical account.
const CLEARING_NAME='بضائع مستلمة غير مفوترة';
export function ensureReceiptClearingAccount(db,a){
 authorize(a,'chart:admin');
 return db.transaction(()=>{
  const prior=db.rows('SELECT * FROM g_account WHERE tenant=? AND name=? AND root=? AND control=?',a.tenant,CLEARING_NAME,'Liability','payable');
  ok(prior.length<=1,'Invalid receipt clearing chart');
  if(prior.length){ok(prior[0].active===1&&/^219999999[0-9]{3}$/.test(prior[0].code),'Invalid receipt clearing account');return {code:prior[0].code,label:prior[0].code+' - '+CLEARING_NAME,created:false};}
  ok(db.rows('SELECT COUNT(*) n FROM g_account WHERE tenant=?',a.tenant)[0].n<1000,'Workspace account limit reached');
  const used=new Set(db.rows('SELECT code FROM g_account WHERE tenant=?',a.tenant).map(r=>r.code));
  let chosen;for(let n=999;n>=0;n--){const k='219999999'+String(n).padStart(3,'0');if(!used.has(k)){chosen=k;break;}}
  ok(chosen,'Stock receipt clearing account range exhausted');
  db.run('INSERT INTO g_account VALUES(?,?,?,?,?,1)',a.tenant,chosen,CLEARING_NAME,'Liability','payable');
  return {code:chosen,label:chosen+' - '+CLEARING_NAME,created:true};
 });
}
// An additive tracked round-off account. Never overwrite an existing account
// or let a caller redirect a fiscal rounding difference to VAT or revenue.
const ROUNDING_NAME='فروق تقريب الفواتير';
export function ensureInvoiceRoundingAccount(db,a){
 authorize(a,'chart:admin');return db.transaction(()=>{
  const previous=db.rows('SELECT * FROM g_account WHERE tenant=? AND name=?',a.tenant,ROUNDING_NAME);
  ok(previous.length<=1,'Invalid invoice rounding account');
  if(previous.length){const r=previous[0];ok(r.root==='Expense'&&r.control==='ordinary'&&r.active===1&&/^519999999[0-9]{3}$/.test(r.code),'Invalid invoice rounding account');return {code:r.code,label:r.code+' - '+ROUNDING_NAME,created:false};}
  const existing=db.rows('SELECT code FROM g_account WHERE tenant=?',a.tenant);ok(existing.length<1000,'Workspace account limit reached');const used=new Set(existing.map(r=>r.code));
  let code;for(let n=999;n>=0;n--){const c='519999999'+String(n).padStart(3,'0');if(!used.has(c)){code=c;break;}}
  ok(code,'Invoice rounding account range exhausted');db.run('INSERT INTO g_account VALUES(?,?,?,?,?,1)',a.tenant,code,ROUNDING_NAME,'Expense','ordinary');return {code,label:code+' - '+ROUNDING_NAME,created:true};
 });
}
export function addAccountingAccount(db,a,v){
 authorize(a,'chart:admin');ok(strict(v,['code','name','root','control'])&&/^\d{4,12}$/.test(v.code)&&typeof v.name==='string'&&v.name.trim()===v.name&&v.name.length>0&&v.name.length<=120&&!/[\u0000-\u001f\u007f]/.test(v.name)&&ROOTS.includes(v.root)&&['ordinary','cash','bank'].includes(v.control)&&(!(v.control==='cash'||v.control==='bank')||v.root==='Asset'),'Invalid account');
 return db.transaction(()=>{ok(db.rows('SELECT COUNT(*) n FROM g_account WHERE tenant=?',a.tenant)[0].n<1000,'Workspace account limit reached');ok(!db.rows('SELECT 1 FROM g_account WHERE tenant=? AND code=?',a.tenant,v.code).length,'Duplicate account code');db.run('INSERT INTO g_account VALUES(?,?,?,?,?,1)',a.tenant,v.code,v.name,v.root,v.control);return v.code;});
}
function account(db,a,id){ok(typeof id==='string'&&/^\d{4,12}$/.test(id),'Invalid account');const row=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,id)[0];ok(row?.active===1,'Unknown or inactive account');return row;}
export function readJournal(db,a,id){const row=db.rows('SELECT * FROM g_journal WHERE tenant=? AND id=? AND sealed=1',a.tenant,id)[0];if(!row)return null;return {...row,lines:db.rows('SELECT account,debit,credit FROM g_line WHERE tenant=? AND id=? ORDER BY idx',a.tenant,id)};}
export function postGeneralJournal(db,a,v,restoreCreated=null){
 authorize(a,'journal:post');
 ok(!String(v?.requestId??'').startsWith(FISCAL_CLOSE_PREFIX)||a.capabilities.includes('fiscal:close')&&v.kind==='Manual Journal','Reserved fiscal closing journal request');
 ok(strict(v,['requestId','kind','date','memo','lines','original'])&&validId(v.requestId)&&['Manual Journal','Opening Balance','Cash Transfer','Reversal'].includes(v.kind)&&validDate(v.date)&&validDate(a.openFrom)&&validDate(a.openTo)&&v.date>=a.openFrom&&v.date<=a.openTo&&a.currency==='SAR'&&typeof v.memo==='string'&&v.memo.trim()===v.memo&&v.memo.length>=1&&v.memo.length<=256,'Invalid journal input');
 return db.transaction(()=>{
  ok(restoreCreated===null||typeof restoreCreated==='string'&&Number.isFinite(Date.parse(restoreCreated))&&new Date(restoreCreated).toISOString()===restoreCreated,'Invalid archived journal timestamp');
  const input=canonical(v),prior=db.rows('SELECT id,payload FROM g_journal WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(prior){ok(prior.payload===input,'Document ID conflict');return {...readJournal(db,a,prior.id),replayed:true};}
  let lines=v.lines;
  if(v.kind==='Reversal'){
   ok(validId(v.original)&&Array.isArray(lines)&&lines.length===0,'Invalid reversal request');
   const old=readJournal(db,a,v.original);ok(old&&old.kind!=='Reversal'&&old.kind!=='Opening Balance'&&!old.request.startsWith(FISCAL_CLOSE_PREFIX)&&v.date>=old.date,'Invalid reversal original');
   ok(!db.rows('SELECT 1 FROM g_journal WHERE tenant=? AND original=?',a.tenant,v.original).length,'Original journal already reversed');
   lines=old.lines.map(r=>({account:r.account,debit:r.credit,credit:r.debit}));
  }else ok(v.original===null,'Invalid original journal');
  ok(Array.isArray(lines)&&lines.length>=2&&lines.length<=100,'Invalid journal lines');
  const accounts=lines.map(r=>{ok(strict(r,['account','debit','credit'])&&integer(r.debit)&&integer(r.credit)&&((r.debit>0&&r.credit===0)||(r.credit>0&&r.debit===0)),'Invalid journal amount');const ac=account(db,a,r.account);ok(['ordinary','cash','bank'].includes(ac.control),'Protected subledger account');return ac;});
  const debit=lines.reduce((n,l)=>n+BigInt(l.debit),0n),credit=lines.reduce((n,l)=>n+BigInt(l.credit),0n);ok(debit===credit&&debit>0n&&debit<=BigInt(MAX),'Journal is not balanced');
  if(v.kind==='Cash Transfer')ok(lines.length===2&&lines[0].account!==lines[1].account&&accounts.every(x=>['cash','bank'].includes(x.control)),'Invalid cash transfer');
  if(v.kind==='Opening Balance'){
   ok(v.date===a.openFrom&&accounts.every(x=>['Asset','Liability','Equity'].includes(x.root))&&!db.rows('SELECT 1 FROM g_journal WHERE tenant=? LIMIT 1',a.tenant).length,'Invalid opening balance');
   // The trusted caller must check fiscal/source posting state in this same transaction.
   ok(typeof a.hasSourcePostings==='function'&&!a.hasSourcePostings(db,a.tenant),'Opening balance requires empty ledgers');
  }
  const series=({ 'Manual Journal':'JV','Opening Balance':'OB','Cash Transfer':'TR','Reversal':'RV'})[v.kind]+'-'+v.date.slice(0,4);
  const n=(db.rows('SELECT n FROM g_sequence WHERE tenant=? AND series=?',a.tenant,series)[0]?.n??0)+1;ok(Number.isSafeInteger(n)&&n<=999999999,'Document number limit');
  db.run('INSERT INTO g_sequence VALUES(?,?,?) ON CONFLICT(tenant,series) DO UPDATE SET n=excluded.n',a.tenant,series,n);
  const id=series+'-'+String(n).padStart(6,'0');db.run('INSERT INTO g_journal VALUES(?,?,?,?,?,?,?,?,?,?,0)',a.tenant,id,v.requestId,v.kind,v.date,v.memo,input,a.login,restoreCreated??new Date().toISOString(),v.original);
  for(let i=0;i<lines.length;i++)db.run('INSERT INTO g_line VALUES(?,?,?,?,?,?)',a.tenant,id,i,lines[i].account,lines[i].debit,lines[i].credit);
  db.run('UPDATE g_journal SET sealed=1 WHERE tenant=? AND id=?',a.tenant,id);
  return readJournal(db,a,id);
 });
}
