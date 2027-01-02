// Quotations are commercial proposals, not fiscal postings. The internal
// record ID remains unique forever; a deleted proposal's customer-facing
// number is available again without exposing an unrelated record at its URL.
const ok=(v,m)=>{if(!v)throw Error(m);};
export function initializeQuotationLifecycle(db){
 db.run("CREATE TABLE IF NOT EXISTS w_quote_event(tenant TEXT NOT NULL,id TEXT NOT NULL,event TEXT NOT NULL CHECK(event IN('Number','Cancel','Delete')),request TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=0),number TEXT NOT NULL,audit_seq INTEGER NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id,event),UNIQUE(tenant,request),UNIQUE(tenant,audit_seq),FOREIGN KEY(tenant,id) REFERENCES w_trade(tenant,id)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS w_quote_event_number ON w_quote_event(tenant,number,event)");
 db.run("CREATE VIEW IF NOT EXISTS w_trade_active AS SELECT t.*,t.rowid AS rowid,COALESCE((SELECT n.number FROM w_quote_event n WHERE n.tenant=t.tenant AND n.id=t.id AND n.event='Number'),t.id) display_number,CASE WHEN EXISTS(SELECT 1 FROM w_quote_event e WHERE e.tenant=t.tenant AND e.id=t.id AND e.event='Cancel') THEN 'Cancelled' ELSE 'Active' END quote_state FROM w_trade t WHERE NOT EXISTS(SELECT 1 FROM w_quote_event e WHERE e.tenant=t.tenant AND e.id=t.id AND e.event='Delete')");
 db.run("CREATE TRIGGER IF NOT EXISTS w_quote_event_guard BEFORE INSERT ON w_quote_event WHEN NOT EXISTS(SELECT 1 FROM w_trade t WHERE t.tenant=NEW.tenant AND t.id=NEW.id AND t.kind='Quotation') OR EXISTS(SELECT 1 FROM w_trade q WHERE q.tenant=NEW.tenant AND q.original=NEW.id) OR (NEW.event='Number' AND (NEW.version<>0 OR EXISTS(SELECT 1 FROM w_trade_active a WHERE a.tenant=NEW.tenant AND a.kind='Quotation' AND a.id<>NEW.id AND a.display_number=NEW.number))) OR (NEW.event<>'Number' AND (NEW.version<>(SELECT COALESCE(MAX(version),0) FROM w_quote_revision WHERE tenant=NEW.tenant AND id=NEW.id) OR NOT EXISTS(SELECT 1 FROM w_trade_active a WHERE a.tenant=NEW.tenant AND a.id=NEW.id AND a.display_number=NEW.number) OR (NEW.event='Cancel' AND EXISTS(SELECT 1 FROM w_quote_event x WHERE x.tenant=NEW.tenant AND x.id=NEW.id AND x.event='Cancel')) OR (NEW.event='Delete' AND NOT EXISTS(SELECT 1 FROM w_quote_event x WHERE x.tenant=NEW.tenant AND x.id=NEW.id AND x.event='Cancel')))) BEGIN SELECT RAISE(ABORT,'Invalid quotation lifecycle'); END");
 for(const verb of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS w_quote_event_"+verb.toLowerCase()+" BEFORE "+verb+" ON w_quote_event BEGIN SELECT RAISE(ABORT,'Immutable quotation event'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS w_quote_cancel_conversion BEFORE INSERT ON w_trade WHEN NEW.kind='Sales Order' AND EXISTS(SELECT 1 FROM w_quote_event e WHERE e.tenant=NEW.tenant AND e.id=NEW.original AND e.event='Cancel') BEGIN SELECT RAISE(ABORT,'Quotation cancelled'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS w_quote_cancel_revision BEFORE INSERT ON w_quote_revision WHEN EXISTS(SELECT 1 FROM w_quote_event e WHERE e.tenant=NEW.tenant AND e.id=NEW.id AND e.event='Cancel') BEGIN SELECT RAISE(ABORT,'Quotation cancelled'); END");
}
export const quoteEvent=(db,a,id,event)=>db.rows('SELECT * FROM w_quote_event WHERE tenant=? AND id=? AND event=?',a.tenant,id,event)[0];
export const quoteCancelled=(db,a,id)=>!!quoteEvent(db,a,id,'Cancel');
export const quoteDeleted=(db,a,id)=>!!quoteEvent(db,a,id,'Delete');
export function activeQuoteNumber(db,a,id){return quoteEvent(db,a,id,'Number')?.number??id;}
export function nextVisibleQuoteNumber(db,a,id){
 const match=/^QT-(\d{4})-(\d+)$/.exec(id);ok(match,'Invalid quotation number');
 const prefix='QT-'+match[1]+'-';
 // Fast path until a proposal has actually been deleted in this number series.
 if(!db.rows("SELECT 1 FROM w_quote_event WHERE tenant=? AND event='Delete' AND number LIKE ? LIMIT 1",a.tenant,prefix+'%').length)return id;
 const row=db.rows("WITH occupied AS MATERIALIZED(SELECT CAST(substr(display_number,9) AS INTEGER) n FROM w_trade_active WHERE tenant=? AND kind='Quotation' AND display_number LIKE ? AND id<>?), candidates AS (SELECT 1 n UNION SELECT n+1 FROM occupied) SELECT MIN(n) n FROM candidates WHERE n NOT IN(SELECT n FROM occupied)",a.tenant,prefix+'%',id)[0];
 ok(Number.isSafeInteger(row?.n)&&row.n>0&&row.n<=999999999,'Invalid available quotation number');
 return prefix+String(row.n).padStart(6,'0');
}
export function storeQuoteEvent(db,a,e){
 db.run('INSERT INTO w_quote_event VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,e.id,e.event,e.request,e.version,e.number,e.audit_seq,e.actor,e.created);
}
