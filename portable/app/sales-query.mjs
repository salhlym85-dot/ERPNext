import {SALES_ACTIVITIES} from './web/sales-activity.mjs';
import {ACTIVITY_FILTERS,matchesActivity} from './sales-cycle.mjs';
import {saudiToday} from './invoice-due.mjs';
// List projection over tenant/branch/plan-authorized commercial documents.
// Return only one page of compact records; no stock, journal or line payload.
const ok=(v,m)=>{if(!v)throw Error(m);};
const normalize=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const types=['All','Adjustments','Physical','Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return'];
const purchaseTypes=['All','Adjustments','Physical','Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note','Purchase Receipt','Purchase Receipt Return'];
const statuses=['All','Open','Unpaid','Partial','Overdue','Settled','Credit','Physical'];
const limit=(v,k)=>!Object.hasOwn(v,k)||Number.isSafeInteger(v[k])&&v[k]>=0&&v[k]<=1e13;
function sum(rows,key){let n=0;for(const r of rows){const v=r[key]??0;ok(Number.isSafeInteger(v)&&Number.isSafeInteger(n+v),'Sales total exceeds exact range');n+=v;}return n;}
const matchesStatus=(x,v)=>v.status==='All'||(v.status==='Overdue'?x.outstanding>0&&!!x.dueDate&&x.dueDate<saudiToday():v.status==='Unpaid'?x.outstanding>0&&x.outstanding>=x.totalMinor:v.status==='Partial'?x.outstanding>0&&x.outstanding<x.totalMinor:status(x)===v.status);
const matchesAmount=(x,v)=>!(Object.hasOwn(v,'min')&&!(Math.abs(x.totalMinor)>=v.min))&&!(Object.hasOwn(v,'max')&&!(Math.abs(x.totalMinor)<=v.max));
function status(r){return r.outstanding===null?'Physical':r.outstanding<0?'Credit':r.outstanding>0?'Open':'Settled';}
export function salesListInput(v,purchase=false){
 ok(v&&Object.keys(v).length===6+['party','activity','min','max'].filter(k=>Object.hasOwn(v,k)).length&&limit(v,'min')&&limit(v,'max')&&(!Object.hasOwn(v,'activity')||!purchase&&ACTIVITY_FILTERS.includes(v.activity))&&(!Object.hasOwn(v,'party')||typeof v.party==='string'&&v.party.length<=96)&&['kind','status','query','from','to','page'].every(k=>Object.hasOwn(v,k))&&(purchase?purchaseTypes:types).includes(v.kind)&&statuses.includes(v.status)&&typeof v.query==='string'&&v.query.length<=120&&typeof v.from==='string'&&typeof v.to==='string'&&(!v.from||iso(v.from))&&(!v.to||iso(v.to))&&(!v.from||!v.to||v.from<=v.to)&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid sales list query');
 return v;
}
export function commercialSalesPage(state,v,purchase=false,pageSize=25,allRows=false){
 salesListInput(v,purchase);const kinds=purchase?purchaseTypes:types,prefix=purchase?'Purchase':'Sales';
 const q=normalize(v.query),all=state.documents.filter(x=>x.channel==='Commercial'&&kinds.includes(x.kind)&&matchingActivity(x,v)&&(!v.party||x.party.code===v.party)&&(!v.from||x.date>=v.from)&&(!v.to||x.date<=v.to));
 const groupMatch=x=>v.kind==='All'||x.kind===v.kind||v.kind==='Adjustments'&&[prefix+' Credit Note',prefix+' Debit Note',prefix+' Return'].includes(x.kind)||v.kind==='Physical'&&[purchase?'Purchase Receipt':'Delivery Note',purchase?'Purchase Receipt Return':'Delivery Return'].includes(x.kind);
 const matching=all.filter(x=>groupMatch(x)&&matchesStatus(x,v)&&matchesAmount(x,v)&&[[x.id,x.kind,x.party.name,x.party.code,x.original],[x.salesOrder,x.customerPO]].some(part=>normalize(part.join(' ')).includes(q)));
 const pages=Math.max(1,Math.ceil(matching.length/pageSize)),page=Math.min(v.page,pages);
 const invoices=all.filter(x=>x.kind===prefix+' Invoice'),debits=all.filter(x=>x.kind===prefix+' Debit Note'),credits=all.filter(x=>[prefix+' Return',prefix+' Credit Note'].includes(x.kind));
 const source=all.filter(x=>x.outstanding!==null);
 return {...state,documents:[],salesPage:{page,pages,total:matching.length,rows:(allRows?matching:matching.slice((page-1)*pageSize,page*pageSize)).map(r=>({...r,status:status(r)})),metrics:{invoiceCount:invoices.length,invoices:sum(invoices,'totalMinor'),debits:sum(debits,'totalMinor'),credits:sum(credits,'totalMinor'),open:sum(source.filter(x=>x.outstanding>0),'outstanding'),availableCredits:sum(source.filter(x=>x.outstanding<0),'outstanding')}}};
}

export function tradeListInput(v,purchase=false){
 ok(v&&Object.keys(v).length===5+['activity','status'].filter(k=>Object.hasOwn(v,k)).length&&(!Object.hasOwn(v,'status')||(v.kind==='Quotation'?['Open','Ordered','Cancelled']:['None','Partial','Invoiced']).includes(v.status))&&(!Object.hasOwn(v,'activity')||!purchase&&ACTIVITY_FILTERS.includes(v.activity))&&['kind','query','from','to','page'].every(k=>Object.hasOwn(v,k))&&(purchase?['Purchase Order']:['Quotation','Sales Order']).includes(v.kind)&&typeof v.query==='string'&&v.query.length<=120&&typeof v.from==='string'&&typeof v.to==='string'&&(!v.from||iso(v.from))&&(!v.to||iso(v.to))&&(!v.from||!v.to||v.from<=v.to)&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid sales trade query');return v;
}
// The one word a register row shows: what became of a quotation, or how far
// an order has been invoiced.
export const tradeListStatus=x=>x.kind==='Quotation'?x.quoteState==='Cancelled'?'Cancelled':x.linkedOrder?'Ordered':'Open':x.linkedInvoice||x.billingComplete||x.progressStatus==='Complete'?'Invoiced':x.billCount>0||x.progressStatus||x.billedMinor>0?'Partial':'None';
const matchingStatus=(x,v)=>!v.status||tradeListStatus(x)===v.status;
const matchingActivity=(x,v)=>matchesActivity(x.activityType,v.activity);
export function tradeNavigationIds(rows,v){
 const q=normalize(v.query);return rows.filter(x=>matchingActivity(x,v)&&matchingStatus(x,v)&&x.kind===v.kind&&(!v.from||x.date>=v.from)&&(!v.to||x.date<=v.to)&&normalize([x.number??x.id,x.party.name,x.party.code,x.linkedOrder,x.linkedInvoice,x.date,x.customerPO].join(' ')).includes(q)).map(x=>x.id);
}
export function recordPosition(ids,id){
 const index=ids.indexOf(id);return index<0?null:{position:index+1,total:ids.length,previous:ids[index-1]??null,next:ids[index+1]??null};
}
export function tradeRecordPosition(rows,v,id){return recordPosition(tradeNavigationIds(rows,v),id);}
export function commercialTradePage(state,v,purchase=false,pageSize=25,allRows=false){
 tradeListInput(v,purchase);const q=normalize(v.query),all=state.commercial.filter(x=>matchingActivity(x,v)&&x.kind===v.kind&&(!v.from||x.date>=v.from)&&(!v.to||x.date<=v.to)),matching=all.filter(x=>matchingStatus(x,v)&&normalize([x.number??x.id,x.party.name,x.party.code,x.linkedOrder,x.linkedInvoice,x.date,x.customerPO].join(' ')).includes(q));
 const eligible=all.filter(x=>x.quoteState!=='Cancelled'),linked=eligible.filter(x=>v.kind==='Quotation'?x.linkedOrder:x.linkedInvoice||x.billingComplete||x.progressStatus==='Complete'),pages=Math.max(1,Math.ceil(matching.length/pageSize)),page=Math.min(v.page,pages);
 const totalMinor=eligible.reduce((n,x)=>{ok(Number.isSafeInteger(x.calculation.totalMinor)&&Number.isSafeInteger(n+x.calculation.totalMinor),'Trade amount limit');return n+x.calculation.totalMinor;},0);
 return {...state,commercial:[],tradePage:{kind:v.kind,page,pages,total:matching.length,rows:(allRows?matching:matching.slice((page-1)*pageSize,page*pageSize)).map(x=>({...x,listStatus:tradeListStatus(x)})),metrics:{count:eligible.length,totalMinor,linked:linked.length,unlinked:eligible.length-linked.length}}};
}

// Exports reuse the very same filtered, tenant/branch-scoped rows as the
// list. CSV cells neutralize spreadsheet formula execution; monetary values
// are exact integer minor units converted only for presentation.
const csvCell=v=>{if(typeof v==='number'){ok(Number.isFinite(v),'Invalid CSV number');return String(v);}let s=String(v??'');if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
const minor=v=>v===null||v===undefined?'':(ok(Number.isSafeInteger(v),'Invalid commercial amount'),v/100);
const fiscalKind={'Sales Invoice':'فاتورة مبيعات','Purchase Invoice':'فاتورة مشتريات','Sales Credit Note':'إشعار دائن','Sales Debit Note':'إشعار مدين','Purchase Credit Note':'إشعار دائن من المورد','Purchase Debit Note':'إشعار مدين من المورد','Sales Return':'مرتجع مبيعات','Purchase Return':'مرتجع مشتريات','Delivery Note':'إذن تسليم','Delivery Return':'مرتجع تسليم','Purchase Receipt':'إذن استلام','Purchase Receipt Return':'مرتجع استلام',Quotation:'عرض سعر','Sales Order':'أمر بيع','Purchase Order':'أمر شراء'};
const fiscalStatus={Open:'مبلغ مستحق',Settled:'مسدد / مسوّى',Credit:'رصيد دائن',Physical:'حركة مخزون'};
export function commercialListCSV(data,trade=false){
 const rows=trade?data.tradePage.rows:data.salesPage.rows;
 const typedRegister=!trade&&rows.some(r=>String(r.kind).startsWith('Sales ')||String(r.kind).startsWith('Delivery '));
 const typedSales=trade&&data.tradePage.kind!=='Purchase Order';
 const headers=trade?['رقم المستند','النوع','التاريخ','الجهة',...(typedSales?['نوع النشاط']:[]),'الإجمالي (SAR)','أمر البيع المرتبط','الفاتورة المرتبطة','الحالة',...(typedSales?['أمر شراء العميل','إجمالي المفوتر (SAR)','المستحق (SAR)']:[])]:['رقم المستند','النوع','التاريخ','الجهة','الإجمالي (SAR)','المتبقي (SAR)','الحالة','المرجع',...(typedRegister?['نوع النشاط','أمر البيع','أمر شراء العميل']:[])];
 const cells=rows.map(r=>trade?[r.number??r.id,fiscalKind[r.kind],r.date,r.party.name,...(typedSales?[SALES_ACTIVITIES[r.activityType]?.ar??'غير مصنف']:[]),minor(r.calculation.totalMinor),r.linkedOrder,r.linkedInvoice,r.quoteState==='Cancelled'?'ملغى':r.linkedOrder||r.linkedInvoice||r.billingComplete||r.progressStatus==='Complete'?'مكتمل / مرتبط':r.fulfillmentCount||r.progressStatus?'تنفيذ جزئي':'قائم',...(typedSales?[r.customerPO,minor(r.billedMinor),minor(r.outstandingMinor)]:[])]: [r.id,fiscalKind[r.kind],r.date,r.party.name,minor(r.totalMinor),minor(r.outstanding),fiscalStatus[r.status],r.original,...(typedRegister?[SALES_ACTIVITIES[r.activityType]?.ar??'غير مصنف',r.salesOrder,r.customerPO]:[])]);
 return '\ufeff'+[headers,...cells].map(row=>row.map(csvCell).join(',')).join('\r\n');
}
