// Explicit collection schedules, separate from immutable financial issuance.
// No schedule is inferred retrospectively from display metadata or invoice age.
const ok=(v,m)=>{if(!v)throw Error(m);};
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const safe=v=>{ok(Number.isSafeInteger(v),'Invalid payment term amount');return v;};
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
export function planPaymentTerms(total,invoiceDate,installments){
 ok(Number.isSafeInteger(total)&&total>0&&iso(invoiceDate)&&Array.isArray(installments)&&installments.length>0&&installments.length<=100,'Invalid installment schedule');
 let sum=0,previous=invoiceDate;
 for(const r of installments){ok(exact(r,['dueDate','amountMinor'])&&iso(r.dueDate)&&r.dueDate>=invoiceDate&&r.dueDate>=previous&&Number.isSafeInteger(r.amountMinor)&&r.amountMinor>0,'Invalid installment schedule');previous=r.dueDate;sum=safe(sum+r.amountMinor);}
 ok(sum===total,'Installments must equal the original document total');return installments.map(x=>({...x}));
}
// For reporting only, settled amount is applied earliest-due-first. The actual
// allocation and account balances are never modified by these calculations.
export function paymentTermStatus(total,balance,asOf,installments){
 ok(iso(asOf)&&Number.isSafeInteger(total)&&total>0&&Number.isSafeInteger(balance)&&balance>=0&&balance<=total,'Invalid term balance');
 if(!installments)return {known:false,overdueMinor:0,notDueMinor:0,unknownMinor:balance,nextDue:null,rows:[]};
 let paid=total-balance,overdueMinor=0,notDueMinor=0,nextDue=null;const rows=installments.map(r=>{const settled=Math.min(paid,r.amountMinor);paid-=settled;const remaining=r.amountMinor-settled;if(r.dueDate<asOf)overdueMinor=safe(overdueMinor+remaining);else{notDueMinor=safe(notDueMinor+remaining);if(remaining&&!nextDue)nextDue=r.dueDate;}return {...r,settledMinor:settled,remainingMinor:remaining};});
 ok(overdueMinor+notDueMinor===balance,'Payment terms do not reconcile');return {known:true,overdueMinor,notDueMinor,unknownMinor:0,nextDue,rows};
}
export function initializePaymentTerms(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS p_terms_event(tenant TEXT NOT NULL,id TEXT NOT NULL,request TEXT NOT NULL,document TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,document,revision),FOREIGN KEY(tenant,document) REFERENCES p_doc(tenant,id)) STRICT");
 for(const op of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS p_terms_immutable_"+op.toLowerCase()+" BEFORE "+op+" ON p_terms_event BEGIN SELECT RAISE(ABORT,'Immutable payment terms history'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS p_terms_revision_gate BEFORE INSERT ON p_terms_event WHEN NEW.revision<>COALESCE((SELECT MAX(r.revision) FROM p_terms_event r WHERE r.tenant=NEW.tenant AND r.document=NEW.document),0)+1 OR EXISTS(SELECT 1 FROM p_terms_event r WHERE r.tenant=NEW.tenant AND r.document=NEW.document AND r.created>NEW.created) BEGIN SELECT RAISE(ABORT,'Invalid payment terms revision'); END");
 });}
export function termDocument(db,a,id){return db.rows(`SELECT d.id,d.date,d.kind,json_extract(d.result,'$.calculation.totalMinor') totalMinor,m.party_kind partyKind FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.id=? AND d.sealed=1 AND json_extract(d.result,'$.calculation.totalMinor')>0 AND d.kind IN('Sales Invoice','Purchase Invoice','Sales Debit Note','Purchase Debit Note') AND NOT EXISTS(SELECT 1 FROM ps_sale s WHERE s.tenant=d.tenant AND s.invoice=d.id) AND NOT EXISTS(SELECT 1 FROM ps_refund s WHERE s.tenant=d.tenant AND s.credit=d.id)`,a.tenant,id)[0]??null;}
export function savePaymentTerms(db,a,v,now=new Date().toISOString()){
 ok(a.capabilities?.includes('terms:write'),'Permission denied');
 ok(exact(v,['requestId','document','expectedRevision','installments','reference'])&&key(v.requestId)&&key(v.document)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&typeof v.reference==='string'&&v.reference.trim().length>0&&v.reference.length<=256&&Number.isFinite(Date.parse(now))&&new Date(now).toISOString()===now,'Invalid installment schedule');
 return db.transaction(()=>{const old=db.rows('SELECT * FROM p_terms_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.input===canonical(v),'Payment terms request conflict');return {...old,replayed:true};}
  const doc=termDocument(db,a,v.document);ok(doc,'Unknown eligible invoice');planPaymentTerms(doc.totalMinor,doc.date,v.installments);
  const last=db.rows('SELECT revision,created FROM p_terms_event WHERE tenant=? AND document=? ORDER BY revision DESC LIMIT 1',a.tenant,v.document)[0];ok((last?.revision??0)===v.expectedRevision&&(!last||last.created<=now),'Payment terms revision conflict');
  const next=Number(db.rows('SELECT MAX(id) id FROM p_terms_event WHERE tenant=?',a.tenant)[0].id?.slice(4)??0)+1;ok(Number.isSafeInteger(next)&&next<=99999999,'Payment terms sequence exhausted');
  const r={tenant:a.tenant,id:'PTE-'+String(next).padStart(8,'0'),request:v.requestId,document:v.document,revision:v.expectedRevision+1,input:canonical(v),actor:a.login,created:now};
  db.run('INSERT INTO p_terms_event VALUES(?,?,?,?,?,?,?,?)',...Object.values(r));return {...r,replayed:false};
 });
}
export function termHistory(db,a,document,asOf=null){
 const rows=db.rows('SELECT * FROM p_terms_event WHERE tenant=? AND document=?'+(asOf?' AND created<=?':'')+' ORDER BY revision DESC',a.tenant,document,...(asOf?[asOf+'T20:59:59.999Z']:[]));
 return rows.map(r=>({...r,...JSON.parse(r.input)}));
}
export function termPlansAsOf(db,a,asOf){
 ok(iso(asOf),'Invalid term date');const cutoff=asOf+'T20:59:59.999Z';
 return new Map(db.rows('SELECT e.document,e.input FROM p_terms_event e WHERE e.tenant=? AND e.created<=? AND e.revision=(SELECT MAX(x.revision) FROM p_terms_event x WHERE x.tenant=e.tenant AND x.document=e.document AND x.created<=?)',a.tenant,cutoff,cutoff).map(r=>[r.document,JSON.parse(r.input).installments]));
}
