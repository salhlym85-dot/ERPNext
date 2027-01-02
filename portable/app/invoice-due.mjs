// When an invoice falls due: its recorded installment plan, otherwise the
// payment days on the invoice itself, otherwise those agreed on its order.
// Nothing recorded means no due date; none is assumed.
const plus=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
export const saudiToday=(now=Date.now())=>new Date(now+10800000).toISOString().slice(0,10);
const days=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export function invoiceDueDates(db,tenant,rows){
 const due=new Map();if(!rows.length)return due;const list=JSON.stringify(rows.map(r=>r.id)),date=new Map(rows.map(r=>[r.id,r.date]));
 const set=(id,n)=>{if(!due.has(id)&&date.has(id)&&days(n)!==null)due.set(id,plus(date.get(id),n));};
 for(const r of db.rows("SELECT document,input FROM p_terms_event e WHERE tenant=? AND document IN(SELECT value FROM json_each(?)) AND revision=(SELECT MAX(revision) FROM p_terms_event x WHERE x.tenant=e.tenant AND x.document=e.document)",tenant,list)){const last=JSON.parse(r.input).installments?.at(-1)?.dueDate;if(last)due.set(r.document,last);}
 for(const r of db.rows("SELECT doc,json_extract(payload,'$.printDetails.paymentDays') n FROM w_request WHERE tenant=? AND doc IN(SELECT value FROM json_each(?))",tenant,list))set(r.doc,r.n);
 for(const [table,column] of [['w_trade_link','invoice_id'],['w_service_progress','invoice'],['w_fulfillment','doc']])for(const r of db.rows('SELECT x.'+column+" doc,json_extract(t.request_json,'$.printDetails.paymentDays') n FROM "+table+' x JOIN w_trade t ON t.tenant=x.tenant AND t.id=x.order_id WHERE x.tenant=? AND x.'+column+' IN(SELECT value FROM json_each(?))',tenant,list))set(r.doc,r.n);
 return due;
}
// What the register shows beyond its index, for the rows of one page only.
export function withInvoiceFacts(db,tenant,page){
 const rows=page?.salesPage?.rows;if(!rows?.length)return page;const invoices=rows.filter(r=>/ (Invoice|Debit Note)$/.test(r.kind)),due=invoiceDueDates(db,tenant,invoices);
 const net=new Map(db.rows("SELECT id,json_extract(result,'$.calculation.netMinor') net FROM p_doc WHERE tenant=? AND id IN(SELECT value FROM json_each(?))",tenant,JSON.stringify(rows.map(r=>r.id))).map(r=>[r.id,r.net]));
 const bought=rows.filter(r=>r.kind.startsWith('Purchase')).map(r=>r.id),order=new Map();if(bought.length)for(const [table,column] of [['w_trade_link','invoice_id'],['w_service_progress','invoice'],['w_fulfillment','doc'],['w_fulfillment_credit','doc'],['w_fulfillment_return','doc']])for(const r of db.rows('SELECT '+column+' doc,order_id FROM '+table+' WHERE tenant=? AND '+column+' IN(SELECT value FROM json_each(?))',tenant,JSON.stringify(bought)))order.set(r.doc,r.order_id);
 return {...page,salesPage:{...page.salesPage,rows:rows.map(r=>({...r,...(order.has(r.id)?{purchaseOrder:order.get(r.id)}:{}),netMinor:net.get(r.id)??null,dueDate:due.get(r.id)??null}))}};
}
export function overdueInvoices(db,tenant,rows,today=saudiToday()){const due=invoiceDueDates(db,tenant,rows);return rows.filter(r=>due.get(r.id)&&due.get(r.id)<today).map(r=>r.id);}
