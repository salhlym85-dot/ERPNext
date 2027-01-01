// List projection over tenant/branch/plan-authorized commercial documents.
// Return only one page of compact records; no stock, journal or line payload.
const ok=(v,m)=>{if(!v)throw Error(m);};
const normalize=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const types=['All','Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return'];
const purchaseTypes=['All','Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note','Purchase Receipt','Purchase Receipt Return'];
const statuses=['All','Open','Settled','Credit','Physical'];
function sum(rows,key){let n=0;for(const r of rows){const v=r[key]??0;ok(Number.isSafeInteger(v)&&Number.isSafeInteger(n+v),'Sales total exceeds exact range');n+=v;}return n;}
function status(r){return r.outstanding===null?'Physical':r.outstanding<0?'Credit':r.outstanding>0?'Open':'Settled';}
export function salesListInput(v,purchase=false){
 ok(v&&Object.keys(v).length===6&&['kind','status','query','from','to','page'].every(k=>Object.hasOwn(v,k))&&(purchase?purchaseTypes:types).includes(v.kind)&&statuses.includes(v.status)&&typeof v.query==='string'&&v.query.length<=120&&typeof v.from==='string'&&typeof v.to==='string'&&(!v.from||iso(v.from))&&(!v.to||iso(v.to))&&(!v.from||!v.to||v.from<=v.to)&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid sales list query');
 return v;
}
export function commercialSalesPage(state,v,purchase=false,pageSize=25,allRows=false){
 salesListInput(v,purchase);const kinds=purchase?purchaseTypes:types,prefix=purchase?'Purchase':'Sales';
 const q=normalize(v.query),all=state.documents.filter(x=>x.channel==='Commercial'&&kinds.includes(x.kind)&&(!v.from||x.date>=v.from)&&(!v.to||x.date<=v.to));
 const matching=all.filter(x=>(v.kind==='All'||x.kind===v.kind)&&(v.status==='All'||status(x)===v.status)&&normalize([x.id,x.kind,x.party.name,x.party.code,x.original].join(' ')).includes(q));
 const pages=Math.max(1,Math.ceil(matching.length/pageSize)),page=Math.min(v.page,pages);
 const invoices=all.filter(x=>x.kind===prefix+' Invoice'),debits=all.filter(x=>x.kind===prefix+' Debit Note'),credits=all.filter(x=>[prefix+' Return',prefix+' Credit Note'].includes(x.kind));
 const source=all.filter(x=>x.outstanding!==null);
 return {...state,documents:[],salesPage:{page,pages,total:matching.length,rows:(allRows?matching:matching.slice((page-1)*pageSize,page*pageSize)).map(r=>({...r,status:status(r)})),metrics:{invoiceCount:invoices.length,invoices:sum(invoices,'totalMinor'),debits:sum(debits,'totalMinor'),credits:sum(credits,'totalMinor'),open:sum(source.filter(x=>x.outstanding>0),'outstanding'),availableCredits:sum(source.filter(x=>x.outstanding<0),'outstanding')}}};
}

export function commercialTradePage(state,v,purchase=false,pageSize=25,allRows=false){
 ok(v&&Object.keys(v).length===5&&['kind','query','from','to','page'].every(k=>Object.hasOwn(v,k))&&(purchase?['Purchase Order']:['Quotation','Sales Order']).includes(v.kind)&&typeof v.query==='string'&&v.query.length<=120&&typeof v.from==='string'&&typeof v.to==='string'&&(!v.from||iso(v.from))&&(!v.to||iso(v.to))&&(!v.from||!v.to||v.from<=v.to)&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid sales trade query');
 const q=normalize(v.query),all=state.commercial.filter(x=>x.kind===v.kind&&(!v.from||x.date>=v.from)&&(!v.to||x.date<=v.to)),matching=all.filter(x=>normalize([x.id,x.party.name,x.party.code,x.linkedOrder,x.linkedInvoice,x.date].join(' ')).includes(q));
 const linked=all.filter(x=>v.kind==='Quotation'?x.linkedOrder:x.linkedInvoice||x.billingComplete||x.progressStatus==='Complete'),pages=Math.max(1,Math.ceil(matching.length/pageSize)),page=Math.min(v.page,pages);
 const totalMinor=all.reduce((n,x)=>{ok(Number.isSafeInteger(x.calculation.totalMinor)&&Number.isSafeInteger(n+x.calculation.totalMinor),'Trade amount limit');return n+x.calculation.totalMinor;},0);
 return {...state,commercial:[],tradePage:{kind:v.kind,page,pages,total:matching.length,rows:allRows?matching:matching.slice((page-1)*pageSize,page*pageSize),metrics:{count:all.length,totalMinor,linked:linked.length,unlinked:all.length-linked.length}}};
}
