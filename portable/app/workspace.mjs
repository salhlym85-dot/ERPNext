// Operational workspace. The trusted actor is resolved by the server-side
// directory, never accepted from browser input. All financial mutations
// delegate to the same transactional portable engine verified against native
// ERPNext. Actor/file namespaces and row tenant keys both isolate data.
import {initializePosting,postReferenceInvoice,postReferenceReceipt,postReferenceSupplierPayment,postReferenceReturn,invoiceOutstanding,referenceReturnBalance} from '../src/reference-posting.mjs';
import {renderReferencePrintPreview,renderReferencePaymentVoucher} from '../src/reference-print-preview.mjs';
const ok=(v,msg)=>{if(!v)throw Error(msg);};
const code=v=>{ok(typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v),'Invalid code');return v;};
const text=(v,max=120)=>{ok(typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v),'Invalid text');return v.trim();};
const optional=(v,max=120)=>v===undefined||v===''?'':text(v,max);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const iso=v=>{ok(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Invalid date');return v;};
const taxId=v=>{v=optional(v,15);ok(!v||/^3\d{13}3$/.test(v),'Invalid VAT number format');return v;};
const ACCOUNTS={receivable:'1101 - ذمم العملاء',payable:'2101 - ذمم الموردين',cash:'1102 - الصندوق',revenue:'4101 - إيرادات المبيعات',expense:'5101 - تكلفة المبيعات والمشتريات',outputTax:'2102 - ضريبة المخرجات',inputTax:'1104 - ضريبة المدخلات',inventory:'1103 - المخزون'};
const ALL=['profile','master','sales','purchasing','accounting','receipt','supplierPayment','return','backup','team'];
const CAP={owner:ALL,accountant:['sales','purchasing','accounting','receipt','supplierPayment','return'],sales:['sales'],purchasing:['purchasing'],viewer:[]};
const isoNow=()=>new Date().toISOString();
const can=(a,c)=>CAP[a?.role]?.includes(c)===true;
function actor(a){ok(a&&typeof a.login==='string'&&/^WS-[a-f0-9-]{36}$/.test(a.tenant)&&Object.hasOwn(CAP,a.role),'Permission denied');return a;}
function need(a,c){actor(a);ok(can(a,c),'Permission denied');}
function financial(a){return ['owner','accountant','viewer'].includes(a.role);}
function stable(v){return Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;}
const canonical=v=>JSON.stringify(stable(v));
const s=[
 'CREATE TABLE IF NOT EXISTS w_company(tenant TEXT PRIMARY KEY,name TEXT NOT NULL,legal_name TEXT NOT NULL,vat TEXT NOT NULL,city TEXT NOT NULL,currency TEXT NOT NULL,open_from TEXT NOT NULL,open_to TEXT NOT NULL,tax_bps INTEGER NOT NULL CHECK(tax_bps IN(0,1500))) STRICT',
 'CREATE TABLE IF NOT EXISTS w_warehouse(tenant TEXT NOT NULL,code TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(tenant,code)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_party(tenant TEXT NOT NULL,code TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN(\'Customer\',\'Supplier\')),name TEXT NOT NULL,vat TEXT NOT NULL,city TEXT NOT NULL,PRIMARY KEY(tenant,code,kind)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_item(tenant TEXT NOT NULL,code TEXT NOT NULL,name TEXT NOT NULL,stock INTEGER NOT NULL CHECK(stock IN(0,1)),whole INTEGER NOT NULL CHECK(whole IN(0,1)),warehouse TEXT NOT NULL,PRIMARY KEY(tenant,code)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_seq(tenant TEXT NOT NULL,series TEXT NOT NULL,n INTEGER NOT NULL CHECK(n>0),PRIMARY KEY(tenant,series)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_request(tenant TEXT NOT NULL,request TEXT NOT NULL,doc TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(tenant,request),FOREIGN KEY(tenant,doc) REFERENCES p_doc(tenant,id)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_meta(tenant TEXT NOT NULL,id TEXT NOT NULL,party_code TEXT NOT NULL,party_kind TEXT NOT NULL,party_json TEXT NOT NULL,company_json TEXT NOT NULL,lines_json TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT',
 'CREATE TABLE IF NOT EXISTS w_audit(tenant TEXT NOT NULL,seq INTEGER NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,entity TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,seq)) STRICT',
 ...['w_request','w_meta','w_audit'].flatMap(t=>[
  "CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable workspace record'); END",
  "CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable workspace record'); END"])
];
export function initializeWorkspace(db){initializePosting(db);db.transaction(()=>{for(const q of s)db.run(q);});}
function audit(db,a,action,entity){const seq=(db.rows('SELECT MAX(seq) n FROM w_audit WHERE tenant=?',a.tenant)[0]?.n??0)+1;db.run('INSERT INTO w_audit VALUES(?,?,?,?,?,?)',a.tenant,seq,a.login,action,entity,isoNow());}
function company(db,a,required=true){const c=db.rows('SELECT * FROM w_company WHERE tenant=?',a.tenant)[0];if(required)ok(c,'Complete company setup first');return c??null;}
export function saveCompany(db,a,v){
 need(a,'profile');ok(exact(v,['name','legalName','vat','city','openFrom','openTo','taxRateBps']),'Invalid company input');
 const name=text(v.name),legal=text(v.legalName),vat=taxId(v.vat),city=optional(v.city),from=iso(v.openFrom),to=iso(v.openTo);
 ok(from<=to&&[0,1500].includes(v.taxRateBps),'Invalid accounting policy');
 return db.transaction(()=>{
  const prior=company(db,a,false),posted=db.rows('SELECT COUNT(*) n FROM p_doc WHERE tenant=?',a.tenant)[0].n;
  if(posted)ok(prior&&prior.open_from===from&&prior.open_to===to&&prior.tax_bps===v.taxRateBps,'Posting period and tax policy are locked after documents');
  db.run('INSERT INTO w_company VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant) DO UPDATE SET name=excluded.name,legal_name=excluded.legal_name,vat=excluded.vat,city=excluded.city,open_from=excluded.open_from,open_to=excluded.open_to,tax_bps=excluded.tax_bps',a.tenant,name,legal,vat,city,'SAR',from,to,v.taxRateBps);
  db.run("INSERT OR IGNORE INTO w_warehouse VALUES(?,'MAIN','المستودع الرئيسي')",a.tenant);audit(db,a,prior?'company.update':'company.create',name);
  return company(db,a);
 });
}
export function saveWarehouse(db,a,v){
 need(a,'master');company(db,a);ok(exact(v,['code','name']),'Invalid warehouse input');const id=code(v.code),name=text(v.name);
 return db.transaction(()=>{db.run('INSERT INTO w_warehouse VALUES(?,?,?) ON CONFLICT(tenant,code) DO UPDATE SET name=excluded.name',a.tenant,id,name);audit(db,a,'warehouse.save',id);return {code:id,name};});
}
export function saveParty(db,a,v){
 need(a,'master');company(db,a);ok(exact(v,['code','kind','name','vat','city'])&&['Customer','Supplier'].includes(v.kind),'Invalid contact input');
 const id=code(v.code),name=text(v.name),vat=taxId(v.vat),city=optional(v.city);
 return db.transaction(()=>{db.run('INSERT INTO w_party VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,code,kind) DO UPDATE SET name=excluded.name,vat=excluded.vat,city=excluded.city',a.tenant,id,v.kind,name,vat,city);audit(db,a,'party.save',v.kind+':'+id);return {code:id,kind:v.kind,name,vat,city};});
}
export function saveItem(db,a,v){
 need(a,'master');company(db,a);ok(exact(v,['code','name','stock','wholeUnit','warehouse'])&&typeof v.stock==='boolean'&&typeof v.wholeUnit==='boolean','Invalid item input');
 const id=code(v.code),name=text(v.name),stock=v.stock?1:0,whole=v.wholeUnit?1:0,warehouse=stock?code(v.warehouse):'';
 if(stock)ok(whole&&db.rows('SELECT 1 FROM w_warehouse WHERE tenant=? AND code=?',a.tenant,warehouse).length,'Stock item requires whole units and an authorized warehouse');
 return db.transaction(()=>{const prior=db.rows('SELECT stock,whole,warehouse FROM w_item WHERE tenant=? AND code=?',a.tenant,id)[0];if(prior)ok(prior.stock===stock&&prior.whole===whole&&prior.warehouse===warehouse,'Existing item stock policy is immutable');
  db.run('INSERT INTO w_item VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,code) DO UPDATE SET name=excluded.name',a.tenant,id,name,stock,whole,warehouse);audit(db,a,'item.save',id);return {code:id,name,stock:!!stock,wholeUnit:!!whole,warehouse};});
}
function itemRows(db,a){return db.rows('SELECT code,name,stock,whole,warehouse FROM w_item WHERE tenant=? ORDER BY code',a.tenant);}
function authority(db,a,c){
 const items=Object.create(null);for(const r of itemRows(db,a))items[r.code]={wholeUnit:!!r.whole,stock:!!r.stock,...(r.stock?{warehouse:r.warehouse,valuationMethod:'FIFO'}:{})};
 return {tenant:a.tenant,capabilities:['invoice:post','invoice:read','payment:post','return:post','print:preview'],currency:c.currency,taxRateBps:c.tax_bps,openFrom:c.open_from,openTo:c.open_to,accounts:ACCOUNTS,items};
}
function meta(db,a,id){return db.rows('SELECT * FROM w_meta WHERE tenant=? AND id=?',a.tenant,id)[0];}
function nested(db){return {...db,transaction:fn=>fn()};}
function allocate(db,a,requestId,payload,series,date){
 code(requestId);const input=canonical(payload),prior=db.rows('SELECT doc,payload FROM w_request WHERE tenant=? AND request=?',a.tenant,requestId)[0];
 if(prior){ok(prior.payload===input,'Document ID conflict');return {id:prior.doc,input,prior:true};}
 const period=series+'-'+date.slice(0,4),n=(db.rows('SELECT n FROM w_seq WHERE tenant=? AND series=?',a.tenant,period)[0]?.n??0)+1;
 ok(Number.isSafeInteger(n)&&n<=999999999,'Document number limit');
 db.run('INSERT INTO w_seq VALUES(?,?,?) ON CONFLICT(tenant,series) DO UPDATE SET n=excluded.n',a.tenant,period,n);
 return {id:period+'-'+String(n).padStart(6,'0'),input,prior:false};
}
function record(db,a,requestId,alloc,party,c,lines,kind){
 if(alloc.prior)return;
 db.run('INSERT INTO w_meta VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,alloc.id,party.code,party.kind,JSON.stringify(party),JSON.stringify(c),JSON.stringify(lines),a.login,isoNow());
 db.run('INSERT INTO w_request VALUES(?,?,?,?)',a.tenant,requestId,alloc.id,alloc.input);audit(db,a,kind,alloc.id);
}
function docCount(db,a){return db.rows('SELECT COUNT(*) n FROM p_doc WHERE tenant=?',a.tenant)[0].n;}
function withinQuota(db,a,alloc){if(!alloc.prior)ok(docCount(db,a)<1000,'Workspace document limit reached');}
export function issueInvoice(db,a,v){
 actor(a);ok(exact(v,['requestId','kind','date','party','lines','discount','included'])&&['Sales Invoice','Purchase Invoice'].includes(v.kind)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid invoice input');
 const sales=v.kind==='Sales Invoice';need(a,sales?'sales':'purchasing');const date=iso(v.date),partyCode=code(v.party),requestId=code(v.requestId);
 ok(v.lines.every(r=>exact(r,['item','quantity','unitPrice','warehouse'])),'Invalid invoice line');
 return db.transaction(()=>{
  const c=company(db,a),party=db.rows('SELECT * FROM w_party WHERE tenant=? AND code=? AND kind=?',a.tenant,partyCode,sales?'Customer':'Supplier')[0];ok(party,'Unknown contact');
  const auth=authority(db,a,c),items=itemRows(db,a),display=v.lines.map(l=>{const item=items.find(x=>x.code===l.item);ok(item,'Unknown item');return {...l,name:item.name,uom:item.whole?'Nos':'Unit'};});
  const alloc=allocate(db,a,requestId,v,sales?'SI':'PI',date);withinQuota(db,a,alloc);
  const result=postReferenceInvoice(nested(db),auth,{id:alloc.id,kind:v.kind,date,lines:v.lines,discount:v.discount,included:v.included});
  record(db,a,requestId,alloc,party,c,display,'invoice.post');return result;
 });
}
export function issueReceipt(db,a,v){
 need(a,'receipt');ok(exact(v,['requestId','invoice','amountMinor','date'])&&Number.isSafeInteger(v.amountMinor),'Invalid receipt');
 const date=iso(v.date),requestId=code(v.requestId),invoice=code(v.invoice);
 return db.transaction(()=>{
  const c=company(db,a),m=meta(db,a,invoice);ok(m,'Unknown invoice');
  const alloc=allocate(db,a,requestId,v,'RC',date);withinQuota(db,a,alloc);
  const result=postReferenceReceipt(nested(db),authority(db,a,c),{id:alloc.id,invoice,date,amountMinor:v.amountMinor});
  record(db,a,requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),[],'receipt.post');return result;
 });
}
export function issueSupplierPayment(db,a,v){
 need(a,'supplierPayment');ok(exact(v,['requestId','invoice','amountMinor','date'])&&Number.isSafeInteger(v.amountMinor),'Invalid supplier payment');
 const date=iso(v.date),requestId=code(v.requestId),invoice=code(v.invoice);
 return db.transaction(()=>{
  const c=company(db,a),m=meta(db,a,invoice);ok(m,'Unknown invoice');
  const alloc=allocate(db,a,requestId,v,'PV',date);withinQuota(db,a,alloc);
  const result=postReferenceSupplierPayment(nested(db),authority(db,a,c),{id:alloc.id,invoice,date,amountMinor:v.amountMinor});
  record(db,a,requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),[],'supplier.payment');return result;
 });
}
export function issueReturn(db,a,v){
 need(a,'return');ok(exact(v,['requestId','original','date','lines'])&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid return');
 const date=iso(v.date),requestId=code(v.requestId),original=code(v.original);
 return db.transaction(()=>{
  const c=company(db,a),m=meta(db,a,original),src=db.rows('SELECT kind FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,original)[0];ok(m&&src&&['Sales Invoice','Purchase Invoice'].includes(src.kind),'Unknown original invoice');
  ok(v.lines.every(r=>exact(r,['originalLineIndex','quantity'])&&Number.isInteger(r.originalLineIndex)),'Invalid return line');
  const originalRows=JSON.parse(m.lines_json),display=v.lines.slice().sort((x,y)=>x.originalLineIndex-y.originalLineIndex).map(l=>{const row=originalRows[l.originalLineIndex];ok(row,'Invalid original row');return {...row,quantity:l.quantity,originalLineIndex:l.originalLineIndex};});
  const alloc=allocate(db,a,requestId,v,src.kind==='Sales Invoice'?'CN':'DN',date);withinQuota(db,a,alloc);
  const result=postReferenceReturn(nested(db),authority(db,a,c),{id:alloc.id,date,original,lines:v.lines});
  record(db,a,requestId,alloc,JSON.parse(m.party_json),JSON.parse(m.company_json),display,'return.post');return result;
 });
}
function canSee(a,kind){return financial(a)||a.role==='sales'&&['Sales Invoice','Sales Return'].includes(kind)||a.role==='purchasing'&&['Purchase Invoice','Purchase Return'].includes(kind);}
function docs(db,a,c){
 const auth=authority(db,a,c);
 return db.rows('SELECT d.id,d.kind,d.date,d.result,m.party_json,m.lines_json,m.actor,m.created FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.sealed=1 ORDER BY d.rowid DESC',a.tenant).filter(r=>canSee(a,r.kind)).map(r=>{
  const result=JSON.parse(r.result),note=['Sales Return','Purchase Return'].includes(r.kind),invoice=['Sales Invoice','Purchase Invoice'].includes(r.kind);
  return {id:r.id,kind:r.kind,date:r.date,party:JSON.parse(r.party_json),lines:JSON.parse(r.lines_json),calculation:result.calculation??null,outstanding:invoice?invoiceOutstanding(db,auth,r.id):note?referenceReturnBalance(db,auth,r.id):null,original:result.original??result.ple?.invoice??null,gl:financial(a)?result.gl:[],stocks:financial(a)?result.stocks??(result.stock?[result.stock]:[]):[],amountMinor:r.kind==='Payment Entry'?Math.abs(result.ple.amountMinor):null,paymentType:r.kind==='Payment Entry'?(result.paymentType??'Receive'):null,returnedLines:result.returnLink?.lines??[]};
 });
}
export function workspaceState(db,a){
 actor(a);const c=company(db,a,false);
 const items=itemRows(db,a).map(r=>({code:r.code,name:r.name,stock:!!r.stock,wholeUnit:!!r.whole,warehouse:r.warehouse}));
 const parties=db.rows('SELECT code,kind,name,vat,city FROM w_party WHERE tenant=? ORDER BY kind,code',a.tenant).filter(r=>financial(a)||a.role==='sales'&&r.kind==='Customer'||a.role==='purchasing'&&r.kind==='Supplier');
 const ledger=financial(a)?db.rows('SELECT account,SUM(debit) debit,SUM(credit) credit FROM p_gl WHERE tenant=? GROUP BY account ORDER BY account',a.tenant):[];
 const stocks=db.rows('SELECT s.item,s.warehouse,s.balance_qty qty,s.balance_value value,s.rate FROM p_stock s WHERE s.tenant=? AND s.seq=(SELECT MAX(x.seq) FROM p_stock x WHERE x.tenant=s.tenant AND x.item=s.item AND x.warehouse=s.warehouse) ORDER BY s.item,s.warehouse',a.tenant).map(r=>financial(a)?r:{item:r.item,warehouse:r.warehouse,qty:r.qty,value:null,rate:null});
 return {ok:true,user:{login:a.login,role:a.role},capabilities:CAP[a.role],company:c,items,parties,warehouses:db.rows('SELECT code,name FROM w_warehouse WHERE tenant=? ORDER BY code',a.tenant),documents:c?docs(db,a,c):[],ledger,stocks,accounts:financial(a)?Object.values(ACCOUNTS):[]};
}
export function workspacePrint(db,a,id){
 actor(a);code(id);const d=db.rows('SELECT kind,date,result FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,id)[0],m=meta(db,a,id);
 if(!d||!m||!canSee(a,d.kind) )return null;
 const r=JSON.parse(d.result),c=r.calculation,party=JSON.parse(m.party_json),company=JSON.parse(m.company_json),lines=JSON.parse(m.lines_json);
 if(d.kind==='Payment Entry')return renderReferencePaymentVoucher({tenant:a.tenant,id,date:d.date,company:company.legal_name,party:party.name,invoice:r.ple.invoice,amountMinor:Math.abs(r.ple.amountMinor),direction:r.paymentType??'Receive',currency:'SAR'},{tenant:a.tenant,capabilities:['print:preview']});
 const source=db.rows('SELECT payload FROM p_doc WHERE tenant=? AND id=?',a.tenant,r.original??id)[0],p=JSON.parse(source.payload);
 return renderReferencePrintPreview({operationalWorkspace:true,tenant:a.tenant,id,date:d.date,type:d.kind,currency:'SAR',company:company.legal_name,party:party.name,original:r.original,subtotalMinor:c.subtotalMinor,discountMinor:c.discountMinor,netMinor:c.netMinor,taxMinor:c.taxMinor,totalMinor:c.totalMinor,taxInclusive:p.command.included===true,lines:lines.map((l,i)=>({code:l.item,name:l.name,uom:l.uom,qty:l.quantity,unitMinor:c.lines[i].unitMinor,amountMinor:c.lines[i].amountMinor,netMinor:c.lines[i].netMinor}))},{tenant:a.tenant,capabilities:['print:preview']});
}
export function workspaceExport(db,a){
 need(a,'backup');
 const tables=['w_company','w_warehouse','w_party','w_item','p_doc','p_gl','p_ple','p_stock','p_fifo','p_return','p_return_line','w_request','w_meta','w_seq','w_audit'];
 return db.transaction(()=>({format:'NEXT-workspace-export-v1',schemaVersion:3,tenant:a.tenant,exportedAt:isoNow(),data:Object.fromEntries(tables.map(t=>[t,db.rows('SELECT * FROM '+t+' WHERE tenant=?',a.tenant)]))}));
}

// Restore only into a completely empty, independently authenticated owner
// workspace. Rebuild the financial tables from the immutable request log
// using the native-parity engine; never trust imported ledger/stock totals.
const RESTORE_TABLES=['w_company','w_warehouse','w_party','w_item','p_doc','p_gl','p_ple','p_stock','p_fifo','p_return','p_return_line','w_request','w_meta','w_seq','w_audit'];
const FINANCIAL_TABLES=['p_doc','p_gl','p_ple','p_stock','p_fifo','p_return','p_return_line','w_seq'];
const same=(a,b)=>canonical(a)===canonical(b);
const allKeys=(v,keys)=>exact(v,keys)&&Object.keys(v).length===keys.length;
const sortedRows=rows=>rows.map(canonical).sort();
const sameRows=(a,b)=>a.length===b.length&&same(sortedRows(a),sortedRows(b));
const validTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function assertCompanySnapshot(r,tenant){
 ok(allKeys(r,['tenant','name','legal_name','vat','city','currency','open_from','open_to','tax_bps'])&&r.tenant===tenant&&r.currency==='SAR'&&[0,1500].includes(r.tax_bps),'Invalid company snapshot');
 text(r.name);text(r.legal_name);taxId(r.vat);optional(r.city);ok(iso(r.open_from)<=iso(r.open_to),'Invalid accounting period');
}
function assertPartySnapshot(r,tenant){
 ok(allKeys(r,['tenant','code','kind','name','vat','city'])&&r.tenant===tenant&&['Customer','Supplier'].includes(r.kind),'Invalid contact snapshot');
 code(r.code);text(r.name);taxId(r.vat);optional(r.city);
}
function insertRow(db,table,row){
 const cols=db.rows('PRAGMA table_info('+table+')').map(r=>r.name);
 ok(allKeys(row,cols),'Invalid archive table columns');
 db.run('INSERT INTO '+table+' ('+cols.join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')',...cols.map(k=>row[k]));
}
export function restoreWorkspace(db,a,archive){
 need(a,'backup');
 ok(allKeys(archive,['format','schemaVersion','tenant','exportedAt','data'])&&archive.format==='NEXT-workspace-export-v1'&&archive.schemaVersion===3&&/^WS-[a-f0-9-]{36}$/.test(archive.tenant)&&validTime(archive.exportedAt)&&allKeys(archive.data,RESTORE_TABLES),'Invalid workspace archive');
 const src=archive.tenant,data=archive.data;
 ok(data.w_company.length===1&&data.p_doc.length<=1000,'Invalid archive workspace size');
 for(const t of RESTORE_TABLES){
  const rows=data[t];ok(Array.isArray(rows)&&rows.length<=100000&&rows.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&r.tenant===src),'Invalid archive tenant or table');
 }
 const mapped=(r)=>({...r,tenant:a.tenant});
 const c=data.w_company[0];assertCompanySnapshot(c,src);
 return db.transaction(()=>{
  for(const t of RESTORE_TABLES)ok(!db.rows('SELECT 1 FROM '+t+' WHERE tenant=? LIMIT 1',a.tenant).length,'Workspace must be empty for recovery');
  for(const t of RESTORE_TABLES){const cols=db.rows('PRAGMA table_info('+t+')').map(r=>r.name);ok(data[t].every(r=>allKeys(r,cols)),'Invalid archive table columns');}
  insertRow(db,'w_company',mapped(c));
  for(const r of data.w_warehouse){code(r.code);text(r.name);insertRow(db,'w_warehouse',mapped(r));}
  ok(data.w_warehouse.some(r=>r.code==='MAIN'),'Missing primary warehouse');
  for(const r of data.w_party){assertPartySnapshot(r,src);insertRow(db,'w_party',mapped(r));}
  for(const r of data.w_item){
   code(r.code);text(r.name);ok([0,1].includes(r.stock)&&[0,1].includes(r.whole),'Invalid item policy');
   ok(r.stock?r.whole===1&&data.w_warehouse.some(w=>w.code===r.warehouse):r.warehouse==='','Invalid item warehouse');
   insertRow(db,'w_item',mapped(r));
  }
  const auditRows=data.w_audit.slice().sort((x,y)=>x.seq-y.seq);
  const actions=['company.create','company.update','warehouse.save','party.save','item.save','invoice.post','receipt.post','supplier.payment','return.post','backup.restore'];
  ok(auditRows.length>0&&auditRows[0].action==='company.create','Invalid archive audit history');
  for(let i=0;i<auditRows.length;i++){const r=auditRows[i];ok(r.seq===i+1&&actions.includes(r.action)&&typeof r.actor==='string'&&r.actor.length>0&&r.actor.length<=120&&typeof r.entity==='string'&&r.entity.length>0&&r.entity.length<=256&&validTime(r.created),'Invalid archive audit sequence');}
  const events=auditRows.filter(r=>['invoice.post','receipt.post','supplier.payment','return.post'].includes(r.action));
  ok(events.length===data.p_doc.length&&data.w_meta.length===events.length&&data.w_request.length===events.length&&new Set(events.map(r=>r.entity)).size===events.length,'Invalid archive document history');
  const sourceDocs=new Map(data.p_doc.map(r=>[r.id,r])),requests=new Map(data.w_request.map(r=>[r.doc,r])),metas=new Map(data.w_meta.map(r=>[r.id,r]));
  ok(sourceDocs.size===events.length&&requests.size===events.length&&metas.size===events.length,'Duplicate archive document metadata');
  const auth=authority(db,a,mapped(c));
  for(const e of events){
   const d=sourceDocs.get(e.entity),req=requests.get(e.entity),m=metas.get(e.entity);
   ok(d&&req&&m&&d.sealed===1&&e.actor===m.actor&&validTime(m.created),'Missing archive document metadata');
   const v=JSON.parse(req.payload);ok(req.payload===canonical(v)&&v.requestId===req.request,'Invalid archive request');
   const party=JSON.parse(m.party_json),snapshot=JSON.parse(m.company_json),display=JSON.parse(m.lines_json);
   assertPartySnapshot(party,src);assertCompanySnapshot(snapshot,src);
   ok(party.code===m.party_code&&party.kind===m.party_kind&&data.w_party.some(p=>p.code===party.code&&p.kind===party.kind)&&snapshot.open_from===c.open_from&&snapshot.open_to===c.open_to&&snapshot.tax_bps===c.tax_bps&&Array.isArray(display),'Invalid historical document snapshot');
   let alloc,result;
   if(e.action==='invoice.post'){
    ok(allKeys(v,['requestId','kind','date','party','lines','discount','included'])&&['Sales Invoice','Purchase Invoice'].includes(v.kind)&&d.kind===v.kind&&v.party===party.code&&party.kind===(v.kind==='Sales Invoice'?'Customer':'Supplier')&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid archive invoice');
    ok(display.length===v.lines.length,'Invalid archived invoice lines');
    for(let i=0;i<display.length;i++){
     const row=v.lines[i],shown=display[i],item=data.w_item.find(x=>x.code===row.item);
     ok(item&&exact(row,['item','quantity','unitPrice','warehouse'])&&same({...row,name:shown.name,uom:item.whole?'Nos':'Unit'},shown),'Invalid archived invoice line snapshot');text(shown.name);
    }
    alloc=allocate(db,a,req.request,v,d.kind==='Sales Invoice'?'SI':'PI',iso(v.date));
    result=postReferenceInvoice(nested(db),auth,{id:alloc.id,kind:v.kind,date:v.date,lines:v.lines,discount:v.discount,included:v.included});
   }else if(e.action==='receipt.post'||e.action==='supplier.payment'){
    const supplier=e.action==='supplier.payment';
    ok(allKeys(v,['requestId','invoice','amountMinor','date'])&&d.kind==='Payment Entry'&&Number.isSafeInteger(v.amountMinor)&&display.length===0,'Invalid archive receipt');
    const prior=meta(db,a,code(v.invoice));ok(prior&&same(JSON.parse(prior.party_json),mapped(party))&&same(JSON.parse(prior.company_json),mapped(snapshot)),'Invalid archived receipt reference');
    alloc=allocate(db,a,req.request,v,supplier?'PV':'RC',iso(v.date));
    result=(supplier?postReferenceSupplierPayment:postReferenceReceipt)(nested(db),auth,{id:alloc.id,invoice:v.invoice,date:v.date,amountMinor:v.amountMinor});
   }else{
    ok(allKeys(v,['requestId','original','date','lines'])&&['Sales Return','Purchase Return'].includes(d.kind)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid archive return');
    const prior=meta(db,a,code(v.original)),origin=sourceDocs.get(v.original);
    ok(prior&&origin&&origin.kind===(d.kind==='Sales Return'?'Sales Invoice':'Purchase Invoice')&&same(JSON.parse(prior.party_json),mapped(party))&&same(JSON.parse(prior.company_json),mapped(snapshot)),'Invalid archived return reference');
    const original=JSON.parse(prior.lines_json),derived=v.lines.slice().sort((x,y)=>x.originalLineIndex-y.originalLineIndex).map(l=>{ok(allKeys(l,['originalLineIndex','quantity'])&&Number.isInteger(l.originalLineIndex)&&original[l.originalLineIndex],'Invalid archived return row');return {...original[l.originalLineIndex],quantity:l.quantity,originalLineIndex:l.originalLineIndex};});
    ok(same(derived,display),'Invalid archived return snapshot');
    alloc=allocate(db,a,req.request,v,d.kind==='Sales Return'?'CN':'DN',iso(v.date));
    result=postReferenceReturn(nested(db),auth,{id:alloc.id,date:v.date,original:v.original,lines:v.lines});
   }
   ok(!alloc.prior&&alloc.id===d.id&&d.date===v.date&&result.id===d.id,'Invalid archive document number');
   insertRow(db,'w_meta',{...mapped(m),party_json:JSON.stringify(mapped(party)),company_json:JSON.stringify(mapped(snapshot))});
   insertRow(db,'w_request',mapped(req));
  }
  for(const t of FINANCIAL_TABLES)ok(sameRows(db.rows('SELECT * FROM '+t+' WHERE tenant=?',a.tenant),data[t].map(mapped)),'Invalid archive financial parity: '+t);
  for(const r of auditRows)insertRow(db,'w_audit',mapped(r));
  audit(db,a,'backup.restore',src);
  return {restored:events.length,items:data.w_item.length,parties:data.w_party.length};
 });
}
