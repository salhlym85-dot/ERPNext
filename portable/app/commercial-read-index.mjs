// Derived, rebuildable register. Fiscal documents and the PLE remain the
// only sources of truth. This table is intentionally absent from archives:
// restoration replays the source rows and recreates the index atomically.
import {sqlSearchKey,sqlUnsupportedSearch} from './search-normalize.mjs';
const kinds="'Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return','Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note','Purchase Receipt','Purchase Receipt Return'";
const financial="'Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note'";
const listText="d.id||' '||d.kind||' '||COALESCE(json_extract(m.party_json,'$.name'),'')||' '||m.party_code||' '||COALESCE(json_extract(d.result,'$.original'),'')";
const homeText="d.id||' '||COALESCE(json_extract(m.party_json,'$.name'),'')||' '||d.kind||' '||d.date";
const projection=`SELECT d.tenant,d.id,d.kind,d.date,m.created,m.party_code,m.party_kind,json_extract(m.party_json,'$.name'),json_extract(d.result,'$.calculation.totalMinor'),CASE WHEN d.kind IN(${financial}) THEN COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=d.tenant AND p.invoice=d.id),0) ELSE NULL END,json_extract(d.result,'$.original'),CASE WHEN EXISTS(SELECT 1 FROM ps_sale x WHERE x.tenant=d.tenant AND x.invoice=d.id) OR EXISTS(SELECT 1 FROM ps_refund x WHERE x.tenant=d.tenant AND x.credit=d.id) THEN 'POS' ELSE 'Commercial' END,${sqlSearchKey(listText)},${sqlUnsupportedSearch(listText)},${sqlSearchKey(homeText)},${sqlUnsupportedSearch(homeText)} FROM w_meta m JOIN p_doc d ON d.tenant=m.tenant AND d.id=m.id WHERE d.sealed=1 AND d.kind IN(${kinds})`;
export function initializeCommercialReadIndex(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS w_commercial_read(tenant TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,date TEXT NOT NULL,created TEXT NOT NULL,party_code TEXT NOT NULL,party_kind TEXT NOT NULL,name TEXT NOT NULL,total INTEGER,outstanding INTEGER,original TEXT,channel TEXT NOT NULL CHECK(channel IN('Commercial','POS')),list_key TEXT NOT NULL,list_unsafe INTEGER NOT NULL CHECK(list_unsafe IN(0,1)),home_key TEXT NOT NULL,home_unsafe INTEGER NOT NULL CHECK(home_unsafe IN(0,1)),PRIMARY KEY(tenant,id)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS next_commercial_read_date ON w_commercial_read(tenant,channel,date DESC,id DESC)");
 db.run("CREATE INDEX IF NOT EXISTS next_commercial_read_kind ON w_commercial_read(tenant,channel,kind,date DESC,id DESC)");
 db.run("CREATE INDEX IF NOT EXISTS next_commercial_read_recent ON w_commercial_read(tenant,channel,created DESC,id DESC)");
 db.run("CREATE INDEX IF NOT EXISTS next_commercial_read_unsafe ON w_commercial_read(tenant,channel,list_unsafe)");
 db.run("CREATE TABLE IF NOT EXISTS w_commercial_read_sync(tenant TEXT PRIMARY KEY,cursor TEXT NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS next_commercial_read_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO w_commercial_read_sync VALUES(NEW.tenant,'',1); END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_commercial_read_meta AFTER INSERT ON w_meta BEGIN INSERT OR IGNORE INTO w_commercial_read "+projection+" AND m.tenant=NEW.tenant AND m.id=NEW.id; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_commercial_read_payment AFTER INSERT ON p_ple BEGIN UPDATE w_commercial_read SET outstanding=outstanding+NEW.amount WHERE tenant=NEW.tenant AND id=NEW.invoice AND outstanding IS NOT NULL; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_commercial_read_pos AFTER INSERT ON ps_sale BEGIN UPDATE w_commercial_read SET channel='POS' WHERE tenant=NEW.tenant AND id=NEW.invoice; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_commercial_read_pos_credit AFTER INSERT ON ps_refund BEGIN UPDATE w_commercial_read SET channel='POS' WHERE tenant=NEW.tenant AND id=NEW.credit; END");
 db.run("CREATE TABLE IF NOT EXISTS w_ledger_read_account(tenant TEXT NOT NULL,source TEXT NOT NULL CHECK(source IN('fiscal','manual')),account TEXT NOT NULL,PRIMARY KEY(tenant,source,account)) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS w_ledger_read_sync(tenant TEXT PRIMARY KEY) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS next_ledger_read_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO w_ledger_read_sync VALUES(NEW.tenant); END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_ledger_read_fiscal AFTER INSERT ON p_gl BEGIN INSERT OR IGNORE INTO w_ledger_read_account VALUES(NEW.tenant,'fiscal',NEW.account); END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_ledger_read_manual AFTER INSERT ON g_line WHEN EXISTS(SELECT 1 FROM g_journal j WHERE j.tenant=NEW.tenant AND j.id=NEW.id AND j.sealed=1) BEGIN INSERT OR IGNORE INTO w_ledger_read_account VALUES(NEW.tenant,'manual',NEW.account); END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_ledger_read_journal AFTER UPDATE OF sealed ON g_journal WHEN NEW.sealed=1 AND OLD.sealed<>1 BEGIN INSERT OR IGNORE INTO w_ledger_read_account SELECT l.tenant,'manual',l.account FROM g_line l WHERE l.tenant=NEW.tenant AND l.id=NEW.id; END");

});}
// Existing tenants are backfilled in bounded chunks; new writes are indexed
// throughout. A partial index is never used for an authoritative response.
export function commercialReadIndexReady(db,tenant,max=256){
 const existing=db.rows('SELECT cursor,complete FROM w_commercial_read_sync WHERE tenant=?',tenant)[0];if(existing?.complete)return true;
 return db.transaction(()=>{
  db.run("INSERT OR IGNORE INTO w_commercial_read_sync VALUES(?,'',0)",tenant);
  const sync=db.rows('SELECT cursor,complete FROM w_commercial_read_sync WHERE tenant=?',tenant)[0];if(sync.complete)return true;
  const batch=db.rows('SELECT id FROM w_meta WHERE tenant=? AND id>? ORDER BY id LIMIT ?',tenant,sync.cursor,max),last=batch.at(-1)?.id??sync.cursor;
  if(batch.length)db.run("INSERT OR IGNORE INTO w_commercial_read "+projection+" AND m.tenant=? AND m.id>? AND m.id<=?",tenant,sync.cursor,last);
  const complete=batch.length<max;db.run('UPDATE w_commercial_read_sync SET cursor=?,complete=? WHERE tenant=?',last,complete?1:0,tenant);return complete;
 });
}

// Distinct-account presence for the launcher; the real ledger remains
// independently queried for accounting and reports. Old accounts are
// reconstructed once. Manual account labels resolve from the current chart
// exactly as the legacy workspaceLedger projection does.
export function commercialLedgerAccounts(db,tenant){
 if(!db.rows('SELECT 1 FROM w_ledger_read_sync WHERE tenant=?',tenant).length)db.transaction(()=>{
  db.run("INSERT OR IGNORE INTO w_ledger_read_account SELECT DISTINCT tenant,'fiscal',account FROM p_gl WHERE tenant=?",tenant);
  db.run("INSERT OR IGNORE INTO w_ledger_read_account SELECT DISTINCT l.tenant,'manual',l.account FROM g_line l JOIN g_journal j ON j.tenant=l.tenant AND j.id=l.id WHERE l.tenant=? AND j.sealed=1",tenant);
  db.run('INSERT OR IGNORE INTO w_ledger_read_sync VALUES(?)',tenant);
 });
 return db.rows("SELECT account FROM w_ledger_read_account WHERE tenant=? AND source='fiscal' UNION SELECT a.code||' - '||a.name account FROM w_ledger_read_account r JOIN g_account a ON a.tenant=r.tenant AND a.code=r.account WHERE r.tenant=? AND r.source='manual' ORDER BY account",tenant,tenant);
}
