import {sqlSearchKey,sqlUnsupportedSearch} from './search-normalize.mjs';
// Rebuildable contact directory projection, never a source of identity or
// financial records. The current profile revision remains authoritative.
const profile="(SELECT fields FROM w_party_profile x WHERE x.tenant=p.tenant AND x.code=p.code AND x.kind=p.kind ORDER BY revision DESC LIMIT 1)";
const raw="code||' '||name||' '||vat||' '||city||' '||COALESCE(json_extract(profile,'$.nameAr'),'')||' '||COALESCE(json_extract(profile,'$.nameEn'),'')||' '||COALESCE(json_extract(profile,'$.contactPerson'),'')||' '||COALESCE(json_extract(profile,'$.phone'),'')||' '||COALESCE(json_extract(profile,'$.email'),'')";
const selectFrom=where=>`SELECT tenant,kind,code,name,vat,city,profile,${sqlSearchKey(raw)},${sqlUnsupportedSearch(raw)} FROM (SELECT p.tenant,p.kind,p.code,p.name,p.vat,p.city,${profile} profile FROM w_party p WHERE ${where})`;
const fiscalKinds="'Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return','Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note','Purchase Receipt','Purchase Receipt Return'";
// A refund names a credit document only for the allocation posted with it. The
// kind test keeps every other new document from reading all refunds.
const docChannel="CASE WHEN EXISTS(SELECT 1 FROM ps_payment x WHERE x.tenant=d.tenant AND x.id=d.id) OR EXISTS(SELECT 1 FROM ps_settlement x WHERE x.tenant=d.tenant AND x.document=d.id) OR d.kind='Credit Allocation' AND EXISTS(SELECT 1 FROM ps_refund x,json_each(x.result,'$.payments') p WHERE x.tenant=d.tenant AND json_extract(p.value,'$.kind')='Credit' AND json_extract(p.value,'$.id')=d.id) THEN 'POS' ELSE 'Commercial' END";
const docProjection=`SELECT d.tenant,d.id,d.kind,d.date,m.party_code,m.party_kind,json_extract(m.party_json,'$.name'),json_extract(d.result,'$.calculation.totalMinor'),CASE WHEN d.kind='Payment Entry' THEN ABS(json_extract(d.result,'$.ple.amountMinor')) ELSE json_extract(d.result,'$.amountMinor') END,CASE WHEN d.kind IN('Customer Advance','Supplier Advance') THEN COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=d.tenant AND p.invoice=d.id),0) ELSE NULL END,${docChannel} FROM w_meta m JOIN p_doc d ON d.tenant=m.tenant AND d.id=m.id WHERE d.sealed=1 AND m.party_kind IN('Customer','Supplier') AND d.kind NOT IN(${fiscalKinds})`;
export const historyCategory=alias=>`CASE WHEN ${alias}.channel='POS' THEN 'POS' WHEN ${alias}.kind IN('Quotation','Sales Order','Purchase Order') THEN 'Orders' WHEN ${alias}.kind IN('Sales Invoice','Purchase Invoice','Sales Return','Purchase Return','Sales Credit Note','Sales Debit Note','Purchase Credit Note','Purchase Debit Note') THEN 'Invoices' WHEN ${alias}.kind IN('Payment Entry','Payment Reversal','Allocated Payment','Credit Allocation','Credit Refund','Customer Advance','Supplier Advance') THEN 'Payments' WHEN ${alias}.kind IN('Delivery Note','Delivery Return','Purchase Receipt','Purchase Receipt Return') THEN 'Stock' ELSE 'Other' END`;
export function initializeContactReadIndex(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS w_contact_read(tenant TEXT NOT NULL,kind TEXT NOT NULL,code TEXT NOT NULL,name TEXT NOT NULL,vat TEXT NOT NULL,city TEXT NOT NULL,profile TEXT,search_key TEXT NOT NULL,unsafe INTEGER NOT NULL CHECK(unsafe IN(0,1)),PRIMARY KEY(tenant,kind,code)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS next_contact_read_unsafe ON w_contact_read(tenant,unsafe,kind)");
 db.run("CREATE TABLE IF NOT EXISTS w_contact_read_count(tenant TEXT NOT NULL,kind TEXT NOT NULL,n INTEGER NOT NULL CHECK(n>=0),PRIMARY KEY(tenant,kind)) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_read_count_insert AFTER INSERT ON w_contact_read BEGIN INSERT INTO w_contact_read_count VALUES(NEW.tenant,NEW.kind,1) ON CONFLICT(tenant,kind) DO UPDATE SET n=n+1; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_read_count_delete AFTER DELETE ON w_contact_read BEGIN UPDATE w_contact_read_count SET n=n-1 WHERE tenant=OLD.tenant AND kind=OLD.kind; END");
 db.run("CREATE TABLE IF NOT EXISTS w_contact_read_sync(tenant TEXT PRIMARY KEY,code TEXT NOT NULL,kind TEXT NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_read_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO w_contact_read_sync VALUES(NEW.tenant,'','',1); END");
 db.run("CREATE INDEX IF NOT EXISTS next_commercial_read_party ON w_commercial_read(tenant,party_kind,party_code,date DESC,id DESC)");
 db.run("CREATE INDEX IF NOT EXISTS next_trade_read_party ON w_trade(tenant,json_extract(party_json,'$.kind'),json_extract(party_json,'$.code'),date DESC,id DESC)");
 db.run("CREATE TABLE IF NOT EXISTS w_contact_doc_read(tenant TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,date TEXT NOT NULL,party_code TEXT NOT NULL,party_kind TEXT NOT NULL,name TEXT NOT NULL,total INTEGER,amount INTEGER,balance INTEGER,channel TEXT NOT NULL CHECK(channel IN('Commercial','POS')),PRIMARY KEY(tenant,id)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS next_contact_doc_party ON w_contact_doc_read(tenant,party_kind,party_code,date DESC,id DESC)");
 db.run("CREATE TABLE IF NOT EXISTS w_contact_doc_sync(tenant TEXT PRIMARY KEY,cursor TEXT NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_doc_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO w_contact_doc_sync VALUES(NEW.tenant,'',1); END");
 // Existing workspaces keep the trigger text they were created with.
 if(db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='next_contact_doc_meta'").some(r=>!r.sql.includes("d.kind='Credit Allocation' AND EXISTS")))db.run('DROP TRIGGER next_contact_doc_meta');
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_doc_meta AFTER INSERT ON w_meta BEGIN INSERT OR IGNORE INTO w_contact_doc_read "+docProjection+" AND m.tenant=NEW.tenant AND m.id=NEW.id; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_doc_ple AFTER INSERT ON p_ple BEGIN UPDATE w_contact_doc_read SET balance=balance+NEW.amount WHERE tenant=NEW.tenant AND id=NEW.invoice AND balance IS NOT NULL; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_doc_pos_payment AFTER INSERT ON ps_payment BEGIN UPDATE w_contact_doc_read SET channel='POS' WHERE tenant=NEW.tenant AND id=NEW.id; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_doc_pos_settlement AFTER INSERT ON ps_settlement BEGIN UPDATE w_contact_doc_read SET channel='POS' WHERE tenant=NEW.tenant AND id=NEW.document; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_doc_pos_credit AFTER INSERT ON ps_refund BEGIN UPDATE w_contact_doc_read SET channel='POS' WHERE tenant=NEW.tenant AND id IN(SELECT json_extract(p.value,'$.id') FROM json_each(NEW.result,'$.payments') p WHERE json_extract(p.value,'$.kind')='Credit'); END");
 db.run("CREATE TABLE IF NOT EXISTS w_contact_history_count(tenant TEXT NOT NULL,party_kind TEXT NOT NULL,party_code TEXT NOT NULL,category TEXT NOT NULL,n INTEGER NOT NULL CHECK(n>=0),PRIMARY KEY(tenant,party_kind,party_code,category)) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS w_contact_history_sync(tenant TEXT PRIMARY KEY) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_history_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO w_contact_history_sync VALUES(NEW.tenant); END");
 const increment=(alias,kind,code,category)=>`INSERT INTO w_contact_history_count VALUES(${alias}.tenant,${kind},${code},${category},1) ON CONFLICT(tenant,party_kind,party_code,category) DO UPDATE SET n=n+1;`;
 const decrement=(alias,kind,code,category)=>`UPDATE w_contact_history_count SET n=MAX(n-1,0) WHERE tenant=${alias}.tenant AND party_kind=${kind} AND party_code=${code} AND category=${category};`;
 for(const [name,table] of [['commercial','w_commercial_read'],['other','w_contact_doc_read']]){
  db.run(`CREATE TRIGGER IF NOT EXISTS next_contact_history_${name}_insert AFTER INSERT ON ${table} WHEN NEW.party_kind IN('Customer','Supplier') BEGIN ${increment('NEW','NEW.party_kind','NEW.party_code',historyCategory('NEW'))} END`);
  db.run(`CREATE TRIGGER IF NOT EXISTS next_contact_history_${name}_channel AFTER UPDATE OF channel ON ${table} WHEN OLD.channel<>NEW.channel AND NEW.party_kind IN('Customer','Supplier') BEGIN ${decrement('OLD','OLD.party_kind','OLD.party_code',historyCategory('OLD'))} ${increment('NEW','NEW.party_kind','NEW.party_code',historyCategory('NEW'))} END`);
  db.run(`CREATE TRIGGER IF NOT EXISTS next_contact_history_${name}_delete AFTER DELETE ON ${table} WHEN OLD.party_kind IN('Customer','Supplier') BEGIN ${decrement('OLD','OLD.party_kind','OLD.party_code',historyCategory('OLD'))} END`);
 }
 db.run(`CREATE TRIGGER IF NOT EXISTS next_contact_history_trade AFTER INSERT ON w_trade WHEN json_extract(NEW.party_json,'$.kind') IN('Customer','Supplier') BEGIN ${increment('NEW',"json_extract(NEW.party_json,'$.kind')","json_extract(NEW.party_json,'$.code')","'Orders'")} END`);
 db.run(`CREATE TRIGGER IF NOT EXISTS next_contact_history_trade_party AFTER UPDATE OF party_json ON w_trade WHEN json_extract(OLD.party_json,'$.code')<>json_extract(NEW.party_json,'$.code') BEGIN ${decrement('OLD',"json_extract(OLD.party_json,'$.kind')","json_extract(OLD.party_json,'$.code')","'Orders'")} ${increment('NEW',"json_extract(NEW.party_json,'$.kind')","json_extract(NEW.party_json,'$.code')","'Orders'")} END`);
 db.run("CREATE TRIGGER IF NOT EXISTS next_contact_history_quote_delete AFTER INSERT ON w_quote_event WHEN NEW.event='Delete' BEGIN UPDATE w_contact_history_count SET n=MAX(n-1,0) WHERE tenant=NEW.tenant AND category='Orders' AND (party_kind,party_code)=(SELECT json_extract(t.party_json,'$.kind'),json_extract(t.party_json,'$.code') FROM w_trade t WHERE t.tenant=NEW.tenant AND t.id=NEW.id); END");
 const source="p.tenant=NEW.tenant AND p.code=NEW.code AND p.kind=NEW.kind";
 for(const [name,table,action] of [['party_insert','w_party','INSERT'],['party_update','w_party','UPDATE'],['profile_insert','w_party_profile','INSERT']])db.run("CREATE TRIGGER IF NOT EXISTS next_contact_read_"+name+" AFTER "+action+" ON "+table+" BEGIN INSERT INTO w_contact_read "+selectFrom(source)+" WHERE 1 ON CONFLICT(tenant,kind,code) DO UPDATE SET name=excluded.name,vat=excluded.vat,city=excluded.city,profile=excluded.profile,search_key=excluded.search_key,unsafe=excluded.unsafe; END");
});}
export function contactReadIndexReady(db,tenant,max=256){
 const old=db.rows('SELECT code,kind,complete FROM w_contact_read_sync WHERE tenant=?',tenant)[0];if(old?.complete)return true;
 return db.transaction(()=>{
  db.run("INSERT OR IGNORE INTO w_contact_read_sync VALUES(?,'','',0)",tenant);
  const s=db.rows('SELECT code,kind,complete FROM w_contact_read_sync WHERE tenant=?',tenant)[0];if(s.complete)return true;
  const batch=db.rows('SELECT code,kind FROM w_party WHERE tenant=? AND (code,kind)>(?,?) ORDER BY code,kind LIMIT ?',tenant,s.code,s.kind,max),last=batch.at(-1)??s;
  if(batch.length)db.run("INSERT OR IGNORE INTO w_contact_read "+selectFrom('p.tenant=? AND (p.code,p.kind)>(?,?) AND (p.code,p.kind)<=(?,?)'),tenant,s.code,s.kind,last.code,last.kind);
  const complete=batch.length<max;db.run('UPDATE w_contact_read_sync SET code=?,kind=?,complete=? WHERE tenant=?',last.code,last.kind,complete?1:0,tenant);return complete;
 });
}

export function contactDocumentIndexReady(db,tenant,max=256){
 const old=db.rows('SELECT cursor,complete FROM w_contact_doc_sync WHERE tenant=?',tenant)[0];if(old?.complete)return true;
 return db.transaction(()=>{
  db.run("INSERT OR IGNORE INTO w_contact_doc_sync VALUES(?,'',0)",tenant);
  const s=db.rows('SELECT cursor,complete FROM w_contact_doc_sync WHERE tenant=?',tenant)[0];if(s.complete)return true;
  const batch=db.rows('SELECT id FROM w_meta WHERE tenant=? AND id>? ORDER BY id LIMIT ?',tenant,s.cursor,max),last=batch.at(-1)?.id??s.cursor;
  if(batch.length)db.run("INSERT OR IGNORE INTO w_contact_doc_read "+docProjection+" AND m.tenant=? AND m.id>? AND m.id<=?",tenant,s.cursor,last);
  const complete=batch.length<max;db.run('UPDATE w_contact_doc_sync SET cursor=?,complete=? WHERE tenant=?',last,complete?1:0,tenant);return complete;
 });
}

export function contactHistoryCounts(db,tenant,kind,code){
 if(!db.rows('SELECT 1 FROM w_contact_history_sync WHERE tenant=?',tenant).length)db.transaction(()=>{
  db.run('DELETE FROM w_contact_history_count WHERE tenant=?',tenant);
  db.run(`INSERT INTO w_contact_history_count SELECT tenant,party_kind,party_code,category,COUNT(*) FROM (SELECT r.tenant,r.party_kind,r.party_code,${historyCategory('r')} category FROM w_commercial_read r WHERE r.tenant=? AND r.party_kind IN('Customer','Supplier') UNION ALL SELECT r.tenant,r.party_kind,r.party_code,${historyCategory('r')} category FROM w_contact_doc_read r WHERE r.tenant=? UNION ALL SELECT t.tenant,json_extract(t.party_json,'$.kind') party_kind,json_extract(t.party_json,'$.code') party_code,'Orders' category FROM w_trade_active t WHERE t.tenant=? AND json_extract(t.party_json,'$.kind') IN('Customer','Supplier')) GROUP BY tenant,party_kind,party_code,category`,tenant,tenant,tenant);
  db.run('INSERT OR IGNORE INTO w_contact_history_sync VALUES(?)',tenant);
 });
 return db.rows('SELECT category,n FROM w_contact_history_count WHERE tenant=? AND party_kind=? AND party_code=?',tenant,kind,code);
}

// Statement projection grouped by the original subledger party, never by
// the payer's display label. Source PLE amounts and immutable document
// timestamps determine every value. Recompute a posting group on source
// insertion instead of maintaining an independent financial balance.
const statementProjection="SELECT p.tenant,p.id,original.party_kind,original.party_code,p.account,d.date,m.created,d.kind,SUM(CASE WHEN p.amount>0 THEN p.amount ELSE 0 END),SUM(CASE WHEN p.amount<0 THEN -p.amount ELSE 0 END) FROM p_ple p CROSS JOIN p_doc d ON d.tenant=p.tenant AND d.id=p.id CROSS JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id CROSS JOIN w_meta original ON original.tenant=p.tenant AND original.id=p.invoice WHERE d.sealed=1 AND original.party_kind IN('Customer','Supplier')";
const statementGroup=" GROUP BY p.tenant,p.id,original.party_kind,original.party_code,p.account,d.date,m.created,d.kind ON CONFLICT(tenant,id,party_kind,party_code,account) DO UPDATE SET date=excluded.date,created=excluded.created,kind=excluded.kind,increase=excluded.increase,decrease=excluded.decrease";
export function initializeContactStatementIndex(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS w_party_ledger_read(tenant TEXT NOT NULL,id TEXT NOT NULL,party_kind TEXT NOT NULL,party_code TEXT NOT NULL,account TEXT NOT NULL,date TEXT NOT NULL,created TEXT NOT NULL,kind TEXT NOT NULL,increase INTEGER NOT NULL,decrease INTEGER NOT NULL,PRIMARY KEY(tenant,id,party_kind,party_code,account)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS next_party_ledger_read_date ON w_party_ledger_read(tenant,party_kind,party_code,account,date,created,id)");
 db.run("CREATE TABLE IF NOT EXISTS w_party_ledger_sync(tenant TEXT PRIMARY KEY,cursor TEXT NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS next_party_ledger_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO w_party_ledger_sync VALUES(NEW.tenant,'',1); END");
 // The former planner could start with all metadata for the same party
 // before resolving the one posting, causing quadratic reads during replay.
 // Fix the join order in this rebuildable projection only. Keep the same
 // source predicates, GROUP BY and immutable fiscal / ledger constraints.
 const install=(name,sql)=>{const installed=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",name)[0]?.sql,old=sql.replaceAll(' CROSS JOIN ',' JOIN ');if(installed===old)db.run('DROP TRIGGER '+name);else if(installed&&installed!==sql)throw Error('Unknown contact statement projection trigger');if(installed!==sql)db.run(sql);};
 install('next_party_ledger_meta',"CREATE TRIGGER next_party_ledger_meta AFTER INSERT ON w_meta BEGIN INSERT INTO w_party_ledger_read "+statementProjection+" AND p.tenant=NEW.tenant AND p.id=NEW.id"+statementGroup+"; INSERT INTO w_party_ledger_read "+statementProjection+" AND p.tenant=NEW.tenant AND p.id IN(SELECT id FROM p_ple WHERE tenant=NEW.tenant AND invoice=NEW.id AND id<>NEW.id)"+statementGroup+"; END");
 install('next_party_ledger_ple',"CREATE TRIGGER next_party_ledger_ple AFTER INSERT ON p_ple WHEN EXISTS(SELECT 1 FROM w_meta m WHERE m.tenant=NEW.tenant AND m.id=NEW.id) BEGIN INSERT INTO w_party_ledger_read "+statementProjection+" AND p.tenant=NEW.tenant AND p.id=NEW.id"+statementGroup+"; END");
});}
export function contactStatementIndexReady(db,tenant,max=256){
 const s=db.rows('SELECT cursor,complete FROM w_party_ledger_sync WHERE tenant=?',tenant)[0];if(s?.complete)return true;
 return db.transaction(()=>{
  db.run("INSERT OR IGNORE INTO w_party_ledger_sync VALUES(?,'',0)",tenant);
  const row=db.rows('SELECT cursor,complete FROM w_party_ledger_sync WHERE tenant=?',tenant)[0];if(row.complete)return true;
  const batch=db.rows('SELECT id FROM w_meta WHERE tenant=? AND id>? ORDER BY id LIMIT ?',tenant,row.cursor,max),last=batch.at(-1)?.id??row.cursor;
  if(batch.length)db.run("INSERT INTO w_party_ledger_read "+statementProjection+" AND p.tenant=? AND p.id>? AND p.id<=?"+statementGroup,tenant,row.cursor,last);
  const complete=batch.length<max;db.run('UPDATE w_party_ledger_sync SET cursor=?,complete=? WHERE tenant=?',last,complete?1:0,tenant);return complete;
 });
}
