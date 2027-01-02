// Authoritative commercial workflow, not a same-customer search. Only the
// explicit quotation/order, fulfillment, progress, correction and allocation
// relationships are followed. Payment links never pull unrelated invoices
// from a shared receipt into this workflow.
import {branchScopeAllows,businessDocumentBranches,branchScopedReadStore,scopedBranch} from './branch-scope.mjs';
import {permittedDocument} from './entitlement-policy.mjs';
const salesKinds=new Set(['Quotation','Sales Order','Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return']);
const purchaseKinds=new Set(['Purchase Order','Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note','Purchase Receipt','Purchase Receipt Return']);
const paymentKinds=new Set(['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal','Customer Advance','Supplier Advance']);
const kindsOrder=['Quotation','Sales Order','Purchase Order','Delivery Note','Purchase Receipt','Sales Invoice','Purchase Invoice','Sales Debit Note','Purchase Debit Note','Sales Credit Note','Purchase Credit Note','Sales Return','Purchase Return','Delivery Return','Purchase Receipt Return','Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal','Customer Advance','Supplier Advance'];
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const ok=(v,m)=>{if(!v)throw Error(m);};
const money=v=>Number.isSafeInteger(v)?v:null;
const cap=500;
export function commercialWorkflow(db,a,id,purchase=false,{legacy=false}={}){
 ok(key(id),'Invalid commercial document ID');
 const tenant=a.tenant,allowed=purchase?purchaseKinds:salesKinds,partyKind=purchase?'Supplier':'Customer',financial=['owner','accountant','viewer'].includes(a.role);
 const scoped=legacy?branchScopedReadStore(db,a):db,cache=new Map(),nodes=new Map(),queue=[];let limited=false;
 const trade=id=>db.rows('SELECT id,display_number,quote_state,kind,date,created,actor,original,party_json,calculation_json FROM w_trade_active WHERE tenant=? AND id=?',tenant,id)[0];
 const doc=id=>db.rows(`SELECT d.id,d.kind,d.date,d.result,m.created,m.actor,m.party_kind,m.party_json,
  CASE WHEN EXISTS(SELECT 1 FROM ps_sale x WHERE x.tenant=d.tenant AND x.invoice=d.id) OR EXISTS(SELECT 1 FROM ps_refund x WHERE x.tenant=d.tenant AND x.credit=d.id) OR EXISTS(SELECT 1 FROM ps_payment x WHERE x.tenant=d.tenant AND x.id=d.id) OR EXISTS(SELECT 1 FROM ps_settlement x WHERE x.tenant=d.tenant AND x.document=d.id) OR EXISTS(SELECT 1 FROM ps_refund x,json_each(x.result,'$.payments') p WHERE x.tenant=d.tenant AND json_extract(p.value,'$.kind')='Credit' AND json_extract(p.value,'$.id')=d.id) THEN 1 ELSE 0 END pos
  FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.id=? AND d.sealed=1`,tenant,id)[0];
 function row(id){
  if(!key(id))return null;if(cache.has(id))return cache.get(id);
  const t=trade(id),d=t??doc(id);
  if(!d||(!allowed.has(d.kind)&&!(financial&&paymentKinds.has(d.kind)&&d.party_kind===partyKind))||d.pos||!permittedDocument(db,a,id)||(legacy||scopedBranch(a))&&!branchScopeAllows(a,businessDocumentBranches(scoped,a,id))){cache.set(id,null);return null;}
  const result=t?JSON.parse(t.calculation_json):JSON.parse(d.result);
  const x={id:d.id,...(t?.kind==='Quotation'?{number:t.display_number,quoteState:t.quote_state}:{}),kind:d.kind,date:d.date,created:d.created,actor:d.actor,party:JSON.parse(d.party_json).name,
   totalMinor:money(t?result.totalMinor:result.calculation?.totalMinor??result.amountMinor??result.ple?.amountMinor),payment:paymentKinds.has(d.kind),trade:!!t,
   original:t?t.original:result.original??null};
  cache.set(id,x);return x;
 }
 function add(id){const x=row(id);if(!x||nodes.has(x.id))return;if(nodes.size>=cap){limited=true;return;}nodes.set(x.id,x);queue.push(x);}
 function bounded(sql,...args){const r=db.rows(sql+' LIMIT '+(cap+1),...args);if(r.length>cap)limited=true;return r.slice(0,cap);}
 add(id);ok(nodes.has(id)&&!nodes.get(id).payment,'Permission denied');
 for(let i=0;i<queue.length;i++){
  const n=queue[i];
  if(n.original&&!n.payment)add(n.original);
  if(n.trade){
   if(n.kind==='Quotation'){for(const t of bounded('SELECT id FROM w_trade WHERE tenant=? AND original=? ORDER BY id',tenant,n.id))add(t.id);}
   else for(const q of [
    'SELECT invoice_id id FROM w_trade_link WHERE tenant=? AND order_id=?',
    'SELECT doc id FROM w_fulfillment WHERE tenant=? AND order_id=?',
    'SELECT doc id FROM w_fulfillment_credit WHERE tenant=? AND order_id=?',
    'SELECT doc id FROM w_fulfillment_return WHERE tenant=? AND order_id=?',
    'SELECT invoice id FROM w_service_progress WHERE tenant=? AND order_id=?'
   ])for(const t of bounded(q,tenant,n.id))add(t.id);
  }else if(!n.payment){
   for(const q of [
    'SELECT order_id id FROM w_trade_link WHERE tenant=? AND invoice_id=?',
    'SELECT order_id id FROM w_fulfillment WHERE tenant=? AND doc=?',
    'SELECT order_id id FROM w_fulfillment_credit WHERE tenant=? AND doc=?',
    'SELECT order_id id FROM w_fulfillment_return WHERE tenant=? AND doc=?',
    'SELECT order_id id FROM w_service_progress WHERE tenant=? AND invoice=?',
    "SELECT id FROM p_doc WHERE tenant=? AND sealed=1 AND json_extract(result,'$.original')=? ORDER BY id",
    'SELECT DISTINCT id FROM p_ple WHERE tenant=? AND invoice=? ORDER BY id'
   ])for(const t of bounded(q,tenant,n.id))add(t.id);
  }else for(const t of bounded("SELECT id FROM p_doc WHERE tenant=? AND sealed=1 AND kind='Payment Reversal' AND json_extract(result,'$.original')=? ORDER BY id",tenant,n.id))add(t.id);
 }
 const records=[...nodes.values()].sort((x,y)=>kindsOrder.indexOf(x.kind)-kindsOrder.indexOf(y.kind)||x.date.localeCompare(y.date)||x.id.localeCompare(y.id));
 // Actual persisted audit events, not synthetic status history. Each event
 // must relate to an already-authorized document in this graph.
 const events=[];for(let i=0;i<records.length;i+=80){const ids=records.slice(i,i+80).map(x=>x.id),params=ids.map(()=>'?').join(',');for(const r of db.rows('SELECT seq,actor,action,entity,created FROM w_audit WHERE tenant=? AND entity IN('+params+') ORDER BY seq DESC LIMIT 501',tenant,...ids))events.push(r);}
 events.sort((x,y)=>y.seq-x.seq);if(events.length>cap)limited=true;
 return {current:id,records,history:events.slice(0,cap),limited};
}
