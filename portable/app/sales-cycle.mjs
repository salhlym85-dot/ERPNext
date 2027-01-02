// One sales cycle: quotation -> order -> customer PO -> delivery -> invoices.
// The sales order itself stays immutable. The customer's purchase order is a
// separate append-only record, because it normally arrives after the order.
import {normalizeSearch} from './search-normalize.mjs';
import {measuredServiceUnit} from './web/service-usage.mjs';
import {SALES_ACTIVITIES,salesActivityType} from './web/sales-activity.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const text=(v,n)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
export const CUSTOMER_PO_TABLE='w_customer_po',CUSTOMER_PO_ACTION='trade.customer-po';

export function initializeCustomerPO(db){
 db.run("CREATE TABLE IF NOT EXISTS w_customer_po(tenant TEXT NOT NULL,order_id TEXT NOT NULL,request TEXT NOT NULL,number TEXT NOT NULL,date TEXT,evidence_id TEXT,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,audit_seq INTEGER NOT NULL,PRIMARY KEY(tenant,request),UNIQUE(tenant,audit_seq),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id)) STRICT");
 db.run('CREATE INDEX IF NOT EXISTS w_customer_po_order ON w_customer_po(tenant,order_id,audit_seq)');
 db.run("CREATE TRIGGER IF NOT EXISTS w_customer_po_source BEFORE INSERT ON w_customer_po WHEN NOT EXISTS(SELECT 1 FROM w_trade WHERE tenant=NEW.tenant AND id=NEW.order_id AND kind='Sales Order') OR (NEW.evidence_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM w_commercial_evidence WHERE tenant=NEW.tenant AND id=NEW.evidence_id AND order_id=NEW.order_id AND purpose='CustomerPO')) BEGIN SELECT RAISE(ABORT,'Invalid customer purchase order record'); END");
 for(const verb of ['UPDATE','DELETE'])db.run('CREATE TRIGGER IF NOT EXISTS w_customer_po_'+verb.toLowerCase()+' BEFORE '+verb+" ON w_customer_po BEGIN SELECT RAISE(ABORT,'Immutable customer purchase order record'); END");
}
export function validateCustomerPO(order,v){
 ok(order?.kind==='Sales Order'&&exact(v,['kind','order','requestId','customerPO'])&&v.kind==='Sales Order'&&v.order===order.id&&key(v.requestId),'Invalid customer purchase order record');
 const p=v.customerPO;ok(exact(p,['number','date','evidenceId'])&&text(p.number,100)&&(p.date===null||day(p.date))&&(p.evidenceId===null||key(p.evidenceId)),'Invalid customer purchase order record');
 return p;
}
export const customerPOHistory=(db,tenant,order)=>db.rows('SELECT number,date,evidence_id,actor,created FROM w_customer_po WHERE tenant=? AND order_id=? ORDER BY audit_seq DESC',tenant,order).map(r=>({number:r.number,date:r.date,evidenceId:r.evidence_id,actor:r.actor,created:r.created}));
// The latest record wins; otherwise the number typed when the order was made.
const poSQL="COALESCE((SELECT p.number FROM w_customer_po p WHERE p.tenant=t.tenant AND p.order_id=t.id ORDER BY p.audit_seq DESC LIMIT 1),NULLIF(json_extract(t.request_json,'$.printDetails.reference'),''))";
export const customerPONumber=(db,tenant,order)=>db.rows("SELECT "+poSQL+" number FROM w_trade t WHERE t.tenant=? AND t.id=? AND t.kind='Sales Order'",tenant,order)[0]?.number??null;

// Every sales document that was created from an order, by document ID. With
// ids, only the links of those documents are read.
const linkSources=[['w_trade_link','invoice_id'],['w_service_progress','invoice'],['w_fulfillment','doc'],['w_fulfillment_credit','doc'],['w_fulfillment_return','doc']];
export function salesDocumentLinks(db,tenant,ids=null){
 const args=[],list=ids?JSON.stringify(ids):null;
 const sql=linkSources.map(([table,column])=>{args.push(tenant);if(list)args.push(list);return 'SELECT '+column+' doc,order_id FROM '+table+' WHERE tenant=?'+(list?' AND '+column+' IN(SELECT value FROM json_each(?))':'');}).join(' UNION ALL ');
 const links=new Map(db.rows("SELECT x.doc,t.id order_id,json_extract(t.request_json,'$.activity.type') activity,"+poSQL+' customer_po FROM ('+sql+") x JOIN w_trade t ON t.tenant=? AND t.id=x.order_id AND t.kind='Sales Order'",...args,tenant).map(r=>[r.doc,{order:r.order_id,activityType:salesActivityType({type:r.activity}),customerPO:r.customer_po}]));
 // Invoices of a rental contract made before rentals started from an order.
 for(const table of ['r_invoice','r_progress'])for(const r of db.rows('SELECT id FROM '+table+' WHERE tenant=?'+(list?' AND id IN(SELECT value FROM json_each(?))':''),tenant,...(list?[list]:[])))if(!links.has(r.id))links.set(r.id,{order:null,activityType:'EquipmentRental',customerPO:null});
 return links;
}
// Corrections and returns belong to the order of the document they correct.
const linkOf=(links,x)=>links.get(x.id)??(x.original?links.get(x.original):undefined);
export function withSalesLinks(db,tenant,rows,all=false){
 if(!rows.length)return rows;
 const links=salesDocumentLinks(db,tenant,all?null:[...new Set(rows.flatMap(x=>x.original?[x.id,x.original]:[x.id]))]);
 return links.size?rows.map(x=>{const l=linkOf(links,x);return l?{...x,...(l.order?{salesOrder:l.order}:{}),...(l.activityType?{activityType:l.activityType}:{}),...(l.customerPO?{customerPO:l.customerPO}:{})}:x;}):rows;
}
// 'Legacy' is the unclassified; 'Not<activity>' is everything outside it.
export const ACTIVITY_FILTERS=Object.freeze(['All','Legacy',...Object.keys(SALES_ACTIVITIES),...Object.keys(SALES_ACTIVITIES).map(k=>'Not'+k)]);
const excluding=f=>f==='Legacy'||f.startsWith('Not')&&ACTIVITY_FILTERS.includes(f);
export const matchesActivity=(type,f)=>!f||f==='All'||(f==='Legacy'?!type:excluding(f)?type!==f.slice(3):type===f);
export const activityFilterActive=v=>!!v.activity&&v.activity!=='All';
// Documents of the register that a filter on activity, or a search on an order
// or customer PO number, selects beyond what the register index itself holds.
export function salesRegisterSelection(db,tenant,v){
 const q=normalizeSearch(v.query??''),byActivity=activityFilterActive(v);if(!q&&!byActivity)return {};
 const links=salesDocumentLinks(db,tenant);if(!links.size)return byActivity?{activity:{ids:[],exclude:excluding(v.activity)}}:{};
 const activity=[],search=[];
 for(const x of db.rows("SELECT id,original FROM w_commercial_read WHERE tenant=? AND channel='Commercial' AND party_kind='Customer'",tenant)){
  const l=linkOf(links,x);if(!l)continue;
  // Unlinked documents have no row here, so those filters list what to leave out.
  if(byActivity&&matchesActivity(l.activityType,v.activity)!==excluding(v.activity))activity.push(x.id);
  if(q&&normalizeSearch((l.order??'')+' '+(l.customerPO??'')).includes(q))search.push(x.id);
 }
 return {...(byActivity?{activity:{ids:activity,exclude:excluding(v.activity)}}:{}),...(search.length?{search}:{})};
}

// Invoiced and outstanding amounts per order, corrections included.
// With a few orders, only their own documents are read.
export function orderBillingTotals(db,tenant,orders=null){
 const totals=new Map();let docs=null;
 if(orders){
  const list=JSON.stringify(orders),direct=orders.length?linkSources.flatMap(([table,column])=>db.rows('SELECT '+column+' doc FROM '+table+' WHERE tenant=? AND order_id IN(SELECT value FROM json_each(?))',tenant,list).map(r=>r.doc)):[];if(!direct.length)return totals;
  docs=JSON.stringify([...new Set([...direct,...db.rows("SELECT id FROM p_doc WHERE tenant=? AND sealed=1 AND json_extract(result,'$.original') IN(SELECT value FROM json_each(?))",tenant,JSON.stringify(direct)).map(r=>r.id)])]);
 }
 const links=salesDocumentLinks(db,tenant,docs?JSON.parse(docs):null);if(!links.size)return totals;
 for(const x of db.rows("SELECT id,original,total,outstanding FROM w_commercial_read WHERE tenant=? AND channel='Commercial' AND kind IN('Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note')"+(docs?' AND id IN(SELECT value FROM json_each(?))':''),tenant,...(docs?[docs]:[]))){
  const l=linkOf(links,x);if(!l?.order)continue;const t=totals.get(l.order)??{billedMinor:0,outstandingMinor:0};
  t.billedMinor+=x.total??0;t.outstandingMinor+=x.outstanding??0;ok(Number.isSafeInteger(t.billedMinor)&&Number.isSafeInteger(t.outstandingMinor),'Sales total exceeds exact range');totals.set(l.order,t);
 }
 return totals;
}

// The quotation is the centre of the cycle: its order, customer PO, custody
// and every invoice with what has been collected from it.
export function salesCycle(db,tenant,order,allowed=()=>true){
 const t=db.rows("SELECT id,date,original,request_json FROM w_trade WHERE tenant=? AND id=? AND kind='Sales Order'",tenant,order)[0];if(!t)return null;
 const quote=t.original?db.rows('SELECT id,display_number FROM w_trade_active WHERE tenant=? AND id=?',tenant,t.original)[0]:null;
 const ids=linkSources.flatMap(([table,column])=>db.rows('SELECT '+column+' doc FROM '+table+' WHERE tenant=? AND order_id=?',tenant,order).map(r=>r.doc));
 const progress=new Map(db.rows('SELECT invoice,reference,result FROM w_service_progress WHERE tenant=? AND order_id=?',tenant,order).map(r=>[r.invoice,{reference:r.reference,...JSON.parse(r.result)}]));
 const list=JSON.stringify(ids),rows=ids.length?db.rows("SELECT d.id,d.kind,d.date,json_extract(d.result,'$.original') original,json_extract(d.result,'$.calculation.netMinor') net,json_extract(d.result,'$.calculation.taxMinor') tax,json_extract(d.result,'$.calculation.totalMinor') total,COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=d.tenant AND p.invoice=d.id),0) outstanding FROM p_doc d WHERE d.tenant=? AND d.sealed=1 AND d.kind IN('Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note') AND (d.id IN(SELECT value FROM json_each(?)) OR json_extract(d.result,'$.original') IN(SELECT value FROM json_each(?))) ORDER BY d.date,d.id",tenant,list,list):[];
 const invoices=rows.filter(r=>allowed(r.id)).map(r=>{
  const p=progress.get(r.id),measured=(p?.lines??[]).filter(l=>l.measurement),periods=measured.map(l=>l.measurement);
  return {id:r.id,kind:r.kind,date:r.date,original:r.original,reference:p?.reference??null,from:periods.map(x=>x.from).sort()[0]??null,to:periods.map(x=>x.to).sort().at(-1)??null,hours:periods.map(x=>x.hours),workMinor:measured.length?measured.reduce((n,l)=>n+l.netMinor,0):null,chargesMinor:(p?.charges??[]).reduce((n,c)=>n+c.netMinor,0),netMinor:r.net,taxMinor:r.tax,totalMinor:r.total,outstandingMinor:r.outstanding};
 });
 const sum=k=>invoices.reduce((n,x)=>n+(x[k]??0),0),billedMinor=sum('totalMinor'),outstandingMinor=sum('outstandingMinor');
 const custody=Object.fromEntries(db.rows("SELECT event,json_extract(input,'$.date') date FROM w_service_order_event WHERE tenant=? AND order_id=? AND event<>'NoCharge'",tenant,order).map(r=>[r.event,r.date]));
 return {order:t.id,orderDate:t.date,quotation:quote?{id:quote.id,number:quote.display_number}:null,customerPO:customerPONumber(db,tenant,order),invoices,netMinor:sum('netMinor'),taxMinor:sum('taxMinor'),billedMinor,outstandingMinor,collectedMinor:billedMinor-outstandingMinor,handover:custody.Handover??null,returned:custody.Return??null,closed:custody.Close??null};
}

// Delivery and return per order. Rental is custody of equipment, supply is
// stock quantities; neither is derived from an invoice.
export const DELIVERY_STAGES=Object.freeze(['All','Waiting','Active','Done']);
export function salesDeliveryInput(v){
 ok(exact(v,['activity','stage','query','page'])&&ACTIVITY_FILTERS.includes(v.activity)&&DELIVERY_STAGES.includes(v.stage)&&typeof v.query==='string'&&v.query.length<=120&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid sales delivery query');return v;
}
// A purchase order is followed the same way: goods received and sent back.
export function salesDeliveryRows(db,tenant,purchase=false){
 const into=purchase?'Receive':'Deliver';
 const moves=new Map(),custody=new Map(),used=new Map(),units=new Map();
 const push=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v);};
 for(const r of db.rows("SELECT order_id,doc,date,event,result FROM w_fulfillment WHERE tenant=? AND event=? UNION ALL SELECT order_id,doc,date,'Return' event,result FROM w_fulfillment_return WHERE tenant=? ORDER BY date,doc",tenant,into,tenant))push(moves,r.order_id,{doc:r.doc,date:r.date,event:r.event,lines:JSON.parse(r.result).lines??[]});
 for(const r of db.rows("SELECT order_id,event,json_extract(input,'$.date') date FROM w_service_order_event WHERE tenant=?",tenant))push(custody,r.order_id,r);
 for(const r of db.rows("SELECT g.order_id,MAX(json_extract(l.value,'$.measurement.to')) upto FROM w_service_progress g,json_each(g.result,'$.lines') l WHERE g.tenant=? GROUP BY g.order_id",tenant))if(r.upto)used.set(r.order_id,r.upto);
 for(const r of db.rows("SELECT u.id,json_extract(i.result,'$.plate') plate FROM r_unit u LEFT JOIN r_unit_identity i ON i.tenant=u.tenant AND i.unit=u.id WHERE u.tenant=?",tenant))units.set(r.id,r.plate);
 const rows=[];
 for(const t of db.rows("SELECT t.id,t.date,t.request_json,json_extract(t.party_json,'$.name') name,json_extract(t.party_json,'$.code') code,"+poSQL+" customer_po,(SELECT 1 FROM w_trade_link x WHERE x.tenant=t.tenant AND x.order_id=t.id) invoiced FROM w_trade t WHERE t.tenant=? AND t.kind=? ORDER BY t.date DESC,t.id DESC",tenant,purchase?'Purchase Order':'Sales Order')){
  const v=JSON.parse(t.request_json),equipment=(v.layout??[]).filter(l=>l.kind==='line'&&l.equipment).map(l=>({id:l.equipment.id,number:l.equipment.number,name:l.equipment.name,plate:units.get(l.equipment.id)??null}));
  const rental=equipment.length>0||v.lines.some(l=>measuredServiceUnit(l.billingUnit)),stock=v.lines.map((l,i)=>({l,i})).filter(x=>x.l.warehouse);if(!rental&&!stock.length)continue;
  const row={id:t.id,kind:purchase?'Purchase Order':'Sales Order',date:t.date,party:{kind:purchase?'Supplier':'Customer',code:t.code,name:t.name},activityType:salesActivityType(v.activity),customerPO:t.customer_po,equipment,fulfillment:[]};
  if(rental){
   const e=Object.fromEntries((custody.get(t.id)??[]).filter(x=>x.event!=='NoCharge').map(x=>[x.event,x.date]));
   rows.push({...row,mode:'Custody',status:e.Close?'Closed':e.Return?'Returned':e.Handover?'InService':'AwaitingHandover',stage:e.Return?'Done':e.Handover?'Active':'Waiting',handover:e.Handover??null,returned:e.Return??null,billedTo:used.get(t.id)??null,plannedTo:v.activity?.plannedTo||null});continue;
  }
  const list=moves.get(t.id)??[],qty=event=>list.filter(m=>m.event===event).reduce((n,m)=>n+m.lines.reduce((s,l)=>s+Number(l.quantity),0),0),ordered=stock.reduce((n,x)=>n+Number(x.l.quantity),0),delivered=qty(into),returned=qty('Return');
  // A whole-order invoice posted before delivery notes existed moved the stock.
  const net=delivered-returned,complete=net>=ordered||!!t.invoiced,allBack=!complete&&delivered>0&&net<=0;
  rows.push({...row,mode:'Stock',status:complete?'Delivered':allBack?'GoodsReturned':delivered?'PartialDelivery':'AwaitingDelivery',stage:complete||allBack?'Done':delivered?'Active':'Waiting',ordered,delivered:t.invoiced?ordered:delivered,returnedQuantity:returned,remaining:complete?0:ordered-net,lastDate:list.filter(m=>m.event===into).at(-1)?.date??null});
 }
 return rows;
}
export function salesDeliveryPage(state,v,pageSize=25){
 salesDeliveryInput(v);const q=normalizeSearch(v.query);
 const scope=state.commercial.filter(x=>matchesActivity(x.activityType,v.activity));
 const matching=scope.filter(x=>(v.stage==='All'||x.stage===v.stage)&&normalizeSearch([x.id,x.party.name,x.party.code,x.customerPO,x.date,...x.equipment.flatMap(e=>[e.number,e.name,e.plate])].join(' ')).includes(q));
 const pages=Math.max(1,Math.ceil(matching.length/pageSize)),page=Math.min(v.page,pages),count=s=>scope.filter(x=>x.stage===s).length;
 return {...state,commercial:[],deliveryPage:{page,pages,total:matching.length,rows:matching.slice((page-1)*pageSize,page*pageSize).map(({fulfillment,...r})=>r),counts:{All:scope.length,Waiting:count('Waiting'),Active:count('Active'),Done:count('Done')}}};
}
