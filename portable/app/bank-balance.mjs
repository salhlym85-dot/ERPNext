// User-entered bank statement boundary evidence. Never posts a journal or
// assumes that imported movements alone establish the bank's opening balance.
const ok=(v,m)=>{if(!v)throw Error(m);};
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const note=v=>typeof v==='string'&&v.length>0&&v.length<=240&&v.trim()===v&&!/[\u0000-\u001f\u007f]/.test(v);
const safe=n=>{ok(Number.isSafeInteger(n),'Invalid bank balance amount');return n;};
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
export function initializeBankBalances(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS b_balance_event(tenant TEXT NOT NULL,id TEXT NOT NULL,account TEXT NOT NULL,period_from TEXT NOT NULL,period_to TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,account,period_from,period_to,revision),FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code)) STRICT");
 for(const e of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS b_balance_event_"+e.toLowerCase()+" BEFORE "+e+" ON b_balance_event BEGIN SELECT RAISE(ABORT,'Immutable bank balance evidence'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS b_balance_event_revision BEFORE INSERT ON b_balance_event WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM b_balance_event WHERE tenant=NEW.tenant AND account=NEW.account AND period_from=NEW.period_from AND period_to=NEW.period_to),0)+1 BEGIN SELECT RAISE(ABORT,'Invalid bank balance revision'); END");
});}
const latest=(db,a,account,from,to)=>db.rows('SELECT * FROM b_balance_event WHERE tenant=? AND account=? AND period_from=? AND period_to=? ORDER BY revision DESC LIMIT 1',a.tenant,account,from,to)[0];
export function saveBankBalance(db,a,v,created=new Date().toISOString()){
 ok(a.capabilities?.includes('bank:write'),'Permission denied');
 ok(v&&Object.keys(v).length===8&&['requestId','account','from','to','expectedRevision','openingMinor','closingMinor','reference'].every(k=>Object.hasOwn(v,k))&&key(v.requestId)&&typeof v.account==='string'&&/^\d{4,12}$/.test(v.account)&&iso(v.from)&&iso(v.to)&&v.from<=v.to&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&Number.isSafeInteger(v.openingMinor)&&Number.isSafeInteger(v.closingMinor)&&note(v.reference)&&typeof created==='string'&&Number.isFinite(Date.parse(created))&&new Date(Date.parse(created)).toISOString()===created,'Invalid bank balance evidence');
 return db.transaction(()=>{const old=db.rows('SELECT * FROM b_balance_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.input===canonical(v),'Bank balance request conflict');return {...old,replayed:true};}
 ok(db.rows("SELECT 1 FROM g_account WHERE tenant=? AND code=? AND active=1 AND root='Asset' AND control='bank'",a.tenant,v.account).length,'Invalid bank account');
 const prior=latest(db,a,v.account,v.from,v.to);ok((prior?.revision??0)===v.expectedRevision,'Bank balance revision changed');const prev=db.rows('SELECT MAX(id) id FROM b_balance_event WHERE tenant=?',a.tenant)[0].id,n=prev?Number(prev.slice(4))+1:1;ok(Number.isSafeInteger(n)&&n<=99999999,'Bank balance sequence exhausted');const id='BBE-'+String(n).padStart(8,'0');
 db.run('INSERT INTO b_balance_event VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.account,v.from,v.to,(prior?.revision??0)+1,v.requestId,canonical(v),a.login,created);return {...db.rows('SELECT * FROM b_balance_event WHERE tenant=? AND id=?',a.tenant,id)[0],replayed:false};
 });
}
// Include only allocations where both statement date and underlying book
// leg date are inside the cutoff. A later bank movement cannot eliminate an
// earlier outstanding book leg from the historical closing comparison.
const sql=`WITH legs AS (
 SELECT 'P:'||l.id||':'||l.idx leg,d.date,CASE WHEN l.debit>0 THEN l.debit ELSE -l.credit END signed
 FROM p_gl l JOIN p_doc d ON d.tenant=l.tenant AND d.id=l.id JOIN g_account ac ON ac.tenant=l.tenant AND ac.code||' - '||ac.name=l.account WHERE l.tenant=? AND ac.code=? AND d.sealed=1
 UNION ALL SELECT 'G:'||l.id||':'||l.idx,j.date,l.debit-l.credit FROM g_line l JOIN g_journal j ON j.tenant=l.tenant AND j.id=l.id WHERE l.tenant=? AND l.account=? AND j.sealed=1),
 statements AS (SELECT id,date,CASE WHEN direction='Deposit' THEN amount ELSE -amount END signed FROM b_statement WHERE tenant=? AND account=?),
 active AS (SELECT s.id statement,l.leg,b.amount FROM b_event e JOIN b_line b ON b.tenant=e.tenant AND b.event=e.id JOIN statements s ON s.id=e.statement JOIN legs l ON l.leg=b.leg WHERE e.tenant=? AND e.kind='Allocate' AND s.date<=? AND l.date<=? AND NOT EXISTS(SELECT 1 FROM b_event r WHERE r.tenant=e.tenant AND r.original=e.id)),
 la AS (SELECT leg,SUM(amount) amount FROM active GROUP BY leg),sa AS (SELECT statement,SUM(amount) amount FROM active GROUP BY statement)
 SELECT COALESCE((SELECT SUM(signed) FROM legs WHERE date<=?),0) ledger,
 COALESCE((SELECT SUM(signed) FROM statements WHERE date<=?),0) imported,
 COALESCE((SELECT SUM(CASE WHEN l.signed>0 THEN l.signed-COALESCE(la.amount,0) ELSE l.signed+COALESCE(la.amount,0) END) FROM legs l LEFT JOIN la ON la.leg=l.leg WHERE l.date<=?),0) ledgerOutstanding,
 COALESCE((SELECT SUM(CASE WHEN s.signed>0 THEN s.signed-COALESCE(sa.amount,0) ELSE s.signed+COALESCE(sa.amount,0) END) FROM statements s LEFT JOIN sa ON sa.statement=s.id WHERE s.date<=?),0) statementOutstanding,
 COALESCE((SELECT SUM(ABS(l.signed)-COALESCE(la.amount,0)) FROM legs l LEFT JOIN la ON la.leg=l.leg WHERE l.date<=?),0) ledgerOutstandingGross,
 COALESCE((SELECT SUM(ABS(s.signed)-COALESCE(sa.amount,0)) FROM statements s LEFT JOIN sa ON sa.statement=s.id WHERE s.date<=?),0) statementOutstandingGross`;
function cutoff(db,a,account,date){const r=db.rows(sql,a.tenant,account,a.tenant,account,a.tenant,account,a.tenant,...Array(8).fill(date))[0];for(const n of Object.values(r))safe(n);ok(r.ledgerOutstandingGross>=0&&r.statementOutstandingGross>=0,'Invalid bank allocation evidence');return r;}
export function bankBalanceView(db,a,account,from,to){
 if(!account)return null;const prior=new Date(Date.parse(from)-86400000).toISOString().slice(0,10),start=cutoff(db,a,account,prior),end=cutoff(db,a,account,to),row=latest(db,a,account,from,to),evidence=row?{revision:row.revision,actor:row.actor,created:row.created,...JSON.parse(row.input)}:null;
 const importedMovement=safe(end.imported-start.imported),ledgerMovement=safe(end.ledger-start.ledger),values={evidence,ledgerOpening:start.ledger,ledgerClosing:end.ledger,ledgerMovement,importedMovement,openingLedgerOutstanding:start.ledgerOutstanding,openingStatementOutstanding:start.statementOutstanding,closingLedgerOutstanding:end.ledgerOutstanding,closingStatementOutstanding:end.statementOutstanding,closingLedgerOutstandingGross:end.ledgerOutstandingGross,closingStatementOutstandingGross:end.statementOutstandingGross};
 if(!evidence)return {...values,statementRollforwardDifference:null,openingDifference:null,adjustedClosing:null,closingDifference:null,reviewStatus:'MissingEvidence'};
 const statementRollforwardDifference=safe(evidence.closingMinor-evidence.openingMinor-importedMovement),openingDifference=safe(start.ledger-evidence.openingMinor-start.ledgerOutstanding+start.statementOutstanding),adjustedClosing=safe(evidence.closingMinor+end.ledgerOutstanding-end.statementOutstanding),closingDifference=safe(end.ledger-adjustedClosing);
 return {...values,statementRollforwardDifference,openingDifference,adjustedClosing,closingDifference,reviewStatus:statementRollforwardDifference||openingDifference||closingDifference?'Difference':end.ledgerOutstandingGross||end.statementOutstandingGross?'BalancedWithOutstanding':'Balanced'};
}
