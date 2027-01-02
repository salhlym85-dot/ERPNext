// An order never posts an invoice. It prepares a draft, which has no ledger
// entry, no invoice number and no receivable. The draft keeps the exact
// posting command; posting runs that command through the same engine.
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const same=(a,b)=>canonical(a)===canonical(b);
export const INVOICE_DRAFT_TABLE='w_invoice_draft';
export const INVOICE_DRAFT_ACTIONS=Object.freeze({Save:'invoice.draft-save',Post:'invoice.draft-post',Cancel:'invoice.draft-cancel'});
export const INVOICE_DRAFT_PATHS=Object.freeze(['trade-invoice','service-progress','purchase-progress','fulfillment']);
export const invoiceDraftId=v=>typeof v==='string'&&/^DRAFT-\d{6}$/.test(v);
export function initializeInvoiceDrafts(db){
 db.run("CREATE TABLE IF NOT EXISTS w_invoice_draft(tenant TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),event TEXT NOT NULL CHECK(event IN('Save','Post','Cancel')),request TEXT NOT NULL,order_id TEXT NOT NULL,path TEXT NOT NULL,input TEXT NOT NULL,summary TEXT,invoice TEXT,actor TEXT NOT NULL,created TEXT NOT NULL,audit_seq INTEGER NOT NULL,PRIMARY KEY(tenant,id,revision),UNIQUE(tenant,request),UNIQUE(tenant,audit_seq),CHECK((event='Save')=(summary IS NOT NULL) AND (event='Post')=(invoice IS NOT NULL)),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id)) STRICT");
 db.run('CREATE INDEX IF NOT EXISTS w_invoice_draft_order ON w_invoice_draft(tenant,order_id,id,revision)');
 for(const verb of ['UPDATE','DELETE'])db.run('CREATE TRIGGER IF NOT EXISTS w_invoice_draft_'+verb.toLowerCase()+' BEFORE '+verb+" ON w_invoice_draft BEGIN SELECT RAISE(ABORT,'Immutable invoice draft history'); END");
}
function validate(v){
 ok(v&&typeof v==='object'&&key(v.requestId)&&['Save','Post','Cancel'].includes(v.action),'Invalid invoice draft');
 if(v.action!=='Save'){ok(exact(v,['requestId','action','draft','expectedRevision'])&&invoiceDraftId(v.draft)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>0,'Invalid invoice draft');return v;}
 const c=v.command;
 ok(exact(v,['requestId','action','draft','expectedRevision','path','command'])&&(v.draft===null?v.expectedRevision===0:invoiceDraftId(v.draft)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>0)&&INVOICE_DRAFT_PATHS.includes(v.path)&&c&&typeof c==='object'&&!Array.isArray(c)&&key(c.order)&&!Object.hasOwn(c,'requestId')&&(v.path!=='fulfillment'||c.event==='Bill'),'Invalid invoice draft');
 return v;
}
const latest=(db,tenant,id)=>db.rows('SELECT * FROM w_invoice_draft WHERE tenant=? AND id=? ORDER BY revision DESC LIMIT 1',tenant,id)[0];
const saved=(db,tenant,id)=>db.rows("SELECT * FROM w_invoice_draft WHERE tenant=? AND id=? AND event='Save' ORDER BY revision DESC LIMIT 1",tenant,id)[0];
// Which posting right and which order a request needs, before anything runs.
export function invoiceDraftPolicy(db,tenant,v){
 validate(v);if(v.action==='Save')return {path:v.path,order:v.command.order};
 const row=latest(db,tenant,v.draft);ok(row,'Unknown invoice draft');return {path:row.path,order:row.order_id};
}
const openOf=(db,tenant,order)=>db.rows("SELECT id FROM w_invoice_draft d WHERE tenant=? AND order_id=? AND revision=(SELECT MAX(revision) FROM w_invoice_draft x WHERE x.tenant=d.tenant AND x.id=d.id) AND event='Save' LIMIT 1",tenant,order)[0]?.id??null;
const postRequest=(id,revision)=>'POST-'+id+'-'+revision;
class Trial{constructor(summary){this.summary=summary;}}
const read=(db,tenant,result)=>{const m=db.rows('SELECT party_json,lines_json FROM w_meta WHERE tenant=? AND id=?',tenant,result.id)[0],d=db.rows('SELECT kind,date FROM p_doc WHERE tenant=? AND id=?',tenant,result.id)[0];ok(m&&d&&result.calculation,'Invalid invoice draft');const party=JSON.parse(m.party_json);return {kind:d.kind,date:d.date,party:{kind:party.kind,code:party.code,name:party.name},lines:JSON.parse(m.lines_json),calculation:result.calculation};};
// The real posting runs and is rolled back. What it refuses, the draft
// refuses with the same reason; what it computes is what the draft shows.
function rehearse(db,a,issue,path,command){
 try{issue({...db,transaction:op=>db.transaction(()=>{throw new Trial(read(db,a.tenant,op()));})},a,path,command);}catch(e){if(e instanceof Trial)return e.summary;throw e;}
 throw Error('Invalid invoice draft');
}
export function changeInvoiceDraft(db,a,v,{issue,authorize,audit,now}){
 validate(v);const input=canonical(v),prior=db.rows('SELECT * FROM w_invoice_draft WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];
 if(prior){ok(prior.input===input,'Invoice draft request conflict');return {draft:prior.id,revision:prior.revision,status:prior.event,invoice:prior.invoice,replayed:true};}
 const state=()=>{const row=v.draft===null?null:latest(db,a.tenant,v.draft);if(v.draft!==null){ok(row,'Unknown invoice draft');ok(row.event==='Save'&&row.revision===v.expectedRevision,'Invoice draft changed; reload before saving');}return row;};
 const write=(row,order,path,summary,invoice)=>{
  const id=row?.id??'DRAFT-'+String((db.rows('SELECT COUNT(DISTINCT id) n FROM w_invoice_draft WHERE tenant=?',a.tenant)[0].n)+1).padStart(6,'0'),revision=(row?.revision??0)+1,seq=(db.rows('SELECT MAX(seq) n FROM w_audit WHERE tenant=?',a.tenant)[0]?.n??0)+1;
  ok(invoiceDraftId(id)&&revision<=1000,'Invoice draft history capacity reached');
  db.run('INSERT INTO w_invoice_draft VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,revision,v.action,v.requestId,order,path,input,summary?canonical(summary):null,invoice,a.login,now(),seq);audit(INVOICE_DRAFT_ACTIONS[v.action],id);
  return {draft:id,revision,status:v.action,invoice,replayed:false};
 };
 if(v.action==='Save'){
  const row=state();authorize(v.command.order);if(row)ok(row.order_id===v.command.order,'Invalid invoice draft order');
  const open=openOf(db,a.tenant,v.command.order);ok(!open||open===row?.id,'Order already has an open invoice draft');
  const summary=rehearse(db,a,issue,v.path,{...v.command,requestId:'REHEARSE-'+v.requestId.slice(0,80)});
  return db.transaction(()=>{state();const now=openOf(db,a.tenant,v.command.order);ok(!now||now===row?.id,'Order already has an open invoice draft');return write(row,v.command.order,v.path,summary,null);});
 }
 const row=state();authorize(row.order_id);
 if(v.action==='Cancel')return db.transaction(()=>write(state(),row.order_id,row.path,null,null));
 const draft=saved(db,a.tenant,row.id),{command}=JSON.parse(draft.input),shown=JSON.parse(draft.summary);let done;
 issue({...db,transaction:op=>db.transaction(()=>{
  state();const result=op(),now=read(db,a.tenant,result);
  ok(same(now.calculation,shown.calculation)&&now.date===shown.date,'Invoice draft amounts changed; review and save it again');
  done=write(row,row.order_id,row.path,null,result.id);return result;
 })},a,row.path,{...command,requestId:postRequest(row.id,draft.revision)});
 return done;
}
const view=(row,save)=>({...JSON.parse(save.summary),id:row.id,channel:'Commercial',kind:'Invoice Draft',invoiceKind:JSON.parse(save.summary).kind,order:row.order_id,path:row.path,command:JSON.parse(save.input).command,revision:row.revision,status:row.event==='Save'?'Draft':row.event==='Post'?'Posted':'Cancelled',invoice:row.invoice,actor:save.actor,created:save.created,gl:[],stocks:[],outstanding:null});
export function invoiceDraftDetail(db,tenant,id){
 ok(invoiceDraftId(id),'Unknown invoice draft');const row=latest(db,tenant,id);ok(row,'Unknown invoice draft');
 return {...view(row,saved(db,tenant,id)),history:db.rows('SELECT revision,event,actor,created FROM w_invoice_draft WHERE tenant=? AND id=? ORDER BY revision DESC LIMIT 50',tenant,id)};
}
export function openInvoiceDrafts(db,tenant,{purchase=false,order=null,allowed=()=>true}={}){
 return db.rows("SELECT d.* FROM w_invoice_draft d JOIN w_trade t ON t.tenant=d.tenant AND t.id=d.order_id WHERE d.tenant=? AND d.event='Save' AND d.revision=(SELECT MAX(revision) FROM w_invoice_draft x WHERE x.tenant=d.tenant AND x.id=d.id)"+(order?' AND d.order_id=?':' AND t.kind=?')+' ORDER BY d.id DESC LIMIT 200',tenant,order??(purchase?'Purchase Order':'Sales Order')).filter(r=>allowed(r.order_id)).map(r=>{const s=JSON.parse(r.summary);return {id:r.id,order:r.order_id,date:s.date,party:s.party,netMinor:s.calculation.netMinor,totalMinor:s.calculation.totalMinor,actor:r.actor,created:r.created};});
}
// Archive check: an append-only chain per draft, ending in at most one posting.
export function verifyInvoiceDraft(row,previous){
 const v=validate(JSON.parse(row.input));ok(canonical(v)===row.input&&v.requestId===row.request&&v.action===row.event&&invoiceDraftId(row.id)&&INVOICE_DRAFT_PATHS.includes(row.path)&&(v.draft??null)===(previous?.id??null)&&v.expectedRevision===(previous?.revision??0)&&row.revision===v.expectedRevision+1&&(!previous||previous.event==='Save'&&previous.order_id===row.order_id),'Invalid invoice draft archive');
 if(row.event==='Save'){ok(v.path===row.path&&v.command.order===row.order_id&&row.invoice===null,'Invalid invoice draft archive');const s=JSON.parse(row.summary);ok(exact(s,['kind','date','party','lines','calculation'])&&canonical(s)===row.summary&&Number.isSafeInteger(s.calculation?.totalMinor)&&Array.isArray(s.lines),'Invalid invoice draft archive');}
 else ok(row.path===previous.path&&row.summary===null&&(row.event==='Post')===(typeof row.invoice==='string'),'Invalid invoice draft archive');
}
