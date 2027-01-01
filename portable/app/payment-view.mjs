// Commercial settlement reads. Source postings and allocation engines remain
// authoritative. Dates in age buckets are invoice dates, not fabricated due dates.
import {branchScopedReadStore,branchScopeAllows,businessDocumentBranches,scopedBranch} from './branch-scope.mjs';
import {hasModule} from './entitlement-policy.mjs';
import {termPlansAsOf,paymentTermStatus} from './payment-terms.mjs';
import {normalizeSearch,sqlSearchKey,sqlUnsupportedSearch} from './search-normalize.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const safe=n=>{ok(Number.isSafeInteger(n),'Invalid payment amount');return n;};
const sum=(rows,f)=>rows.reduce((a,r)=>safe(a+safe(f(r))),0);
const batches=50;
const invoices=['Sales Invoice','Sales Debit Note','Purchase Invoice','Purchase Debit Note'];
const credits=['Sales Return','Sales Credit Note','Customer Advance','Purchase Return','Purchase Credit Note','Supplier Advance'];
const voucherKinds=['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Customer Advance','Supplier Advance','Payment Reversal'];
const quoted=a=>a.map(x=>"'"+x+"'").join(',');
// Materialize the finite POS identity set once instead of a correlated scan
// of every refund's JSON for every commercial document.
const nonPOS=`d.id NOT IN(SELECT invoice FROM ps_sale WHERE tenant=?
 UNION SELECT credit FROM ps_refund WHERE tenant=?
 UNION SELECT id FROM ps_payment WHERE tenant=?
 UNION SELECT document FROM ps_settlement WHERE tenant=?
 UNION SELECT json_extract(p.value,'$.id') FROM ps_refund x,json_each(x.result,'$.payments') p WHERE x.tenant=? AND json_extract(p.value,'$.kind')='Credit' AND json_type(p.value,'$.id')='text')`;
export function initializePaymentView(db){db.run('CREATE INDEX IF NOT EXISTS next_payment_ple_invoice ON p_ple(tenant,invoice,id)');}
export function paymentQuery(v,c){
 ok(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['tab','side','query','party','from','to','asOf','page','status'].includes(k)),'Invalid payment query');
 const q={tab:v.tab??'history',side:v.side??'All',query:v.query??'',party:v.party??'',from:v.from??c.open_from,to:v.to??c.open_to,asOf:v.asOf??new Date(Date.now()+10800000).toISOString().slice(0,10),page:v.page??1,status:v.status??'All'};
 ok(['history','aging','compose'].includes(q.tab)&&['All','Customer','Supplier'].includes(q.side)&&typeof q.query==='string'&&q.query.length<=120&&(!q.party||key(q.party))&&iso(q.from)&&iso(q.to)&&q.from<=q.to&&iso(q.asOf)&&Number.isSafeInteger(q.page)&&q.page>=1&&q.page<=100000&&['All','Open','Credit','Settled','Receive','Pay','Allocation'].includes(q.status),'Invalid payment query');
 ok(q.tab!=='compose'||q.side!=='All'||!q.party,'Select customer or supplier for settlement');q.query=q.query.trim().toLowerCase();return q;
}
export function paymentVisibility(db,a,exact=false){
 const sides=['Customer','Supplier'].filter(x=>hasModule(a,x==='Customer'?'sales':'purchasing'));
 const scope=scopedBranch(a)?(exact?db:branchScopedReadStore(db,a)):null,memo=new Map();
 return {sides,allows:(id,kind)=>{if(!sides.includes(kind))return false;if(!scope)return true;if(!memo.has(id))memo.set(id,branchScopeAllows(a,businessDocumentBranches(scope,a,id)));return memo.get(id);}};
}
function voucherDirection(r){return r.kind==='Credit Allocation'?'Allocation':r.direction;}
const names={'Payment Entry':'سند قبض صرف','Allocated Payment':'سند قبض صرف موزع','Credit Allocation':'تسوية تخصيص رصيد دائن','Credit Refund':'رد استرداد رصيد','Customer Advance':'دفعة مقدمة عميل','Supplier Advance':'دفعة مقدمة مورد','Payment Reversal':'تصحيح سند عكس إلغاء','Sales Invoice':'فاتورة مبيعات','Purchase Invoice':'فاتورة مشتريات','Sales Debit Note':'إشعار مدين','Purchase Debit Note':'إشعار مدين','Sales Credit Note':'إشعار دائن','Purchase Credit Note':'إشعار دائن','Sales Return':'مرتجع مبيعات','Purchase Return':'مرتجع مشتريات'};
const normal=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase();
function rowMatches(r,q){return (!q.party||r.partyCode===q.party)&&(!q.query||[r.id,r.partyCode,r.partyName,r.kind,r.original,r.reversedBy,names[r.kind],r.direction==='Receive'?'قبض':r.direction==='Pay'?'صرف':'تسوية'].some(x=>normal(x).includes(normal(q.query))));}

function page(rows,q,all){const count=rows.length,pages=Math.max(1,Math.ceil(count/batches)),page=Math.min(pages,q.page);return {rows:all?rows:rows.slice((page-1)*batches,page*batches),count,pages,page};}
export function paymentDirectory(db,a,c,v,all=false,{legacy=false}={}){
 const q=paymentQuery(v,c),scope=paymentVisibility(db,a),sides=scope.sides.filter(s=>q.side==='All'||q.side===s);
 ok(scope.sides.length&&sides.length,'Permission denied');
 const params=[a.tenant,JSON.stringify(sides),...Array(5).fill(a.tenant)],base=`FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND m.party_kind IN(SELECT value FROM json_each(?)) AND d.sealed=1 AND ${nonPOS}`;
 const partyFields="m.party_code partyCode,m.party_kind partyKind,json_extract(m.party_json,'$.name') partyName";
 const reversals=legacy?null:new Map(db.rows("SELECT json_extract(result,'$.original') original,id FROM p_doc WHERE tenant=? AND kind='Payment Reversal' AND sealed=1",a.tenant).map(r=>[r.original,r.id]));
 const vouchers=db.rows(`SELECT d.id,d.kind,d.date,${partyFields},COALESCE(json_extract(d.result,'$.direction'),json_extract(d.result,'$.paymentType'),CASE WHEN d.kind='Payment Entry' THEN 'Receive' END) direction,COALESCE(json_extract(d.result,'$.amountMinor'),ABS(json_extract(d.result,'$.ple.amountMinor'))) amountMinor,COALESCE(json_extract(d.result,'$.original'),json_extract(d.result,'$.ple.invoice'),json_extract(d.result,'$.credit')) original,json_extract(d.result,'$.reason') reason,${legacy?"(SELECT z.id FROM p_doc z WHERE z.tenant=d.tenant AND z.kind='Payment Reversal' AND z.sealed=1 AND json_extract(z.result,'$.original')=d.id)":"NULL"} reversedBy,m.actor,m.created ${base} AND d.kind IN(${quoted(voucherKinds)}) AND d.date>=? AND d.date<=? ORDER BY d.date DESC,d.id DESC`,...params,q.from,q.to).filter(r=>scope.allows(r.id,r.partyKind)).map(r=>({...r,amountMinor:safe(r.amountMinor),direction:voucherDirection(r),reversedBy:legacy?r.reversedBy:reversals.get(r.id)??null}));
 const asOf=q.tab==='compose'?'9999-12-31':q.asOf;
 const plans=q.tab==='aging'?termPlansAsOf(db,a,q.asOf):new Map();
 const newest=!legacy&&!scopedBranch(a)?db.rows('SELECT date FROM p_doc WHERE tenant=? AND sealed=1 ORDER BY date DESC LIMIT 1',a.tenant)[0]?.date:null;
 const current=!legacy&&!scopedBranch(a)&&(!newest||asOf>=newest)&&db.rows('SELECT complete FROM w_commercial_read_sync WHERE tenant=?',a.tenant)[0]?.complete===1;
 const source=current?[
  ...db.rows("SELECT r.id,r.kind,r.date,r.party_code partyCode,r.party_kind partyKind,r.name partyName,COALESCE(r.total,(SELECT json_extract(d.result,'$.amountMinor') FROM p_doc d WHERE d.tenant=r.tenant AND d.id=r.id)) amountMinor,COALESCE(r.outstanding,0) balanceMinor FROM w_commercial_read r WHERE r.tenant=? AND r.party_kind IN(SELECT value FROM json_each(?)) AND r.channel='Commercial' AND r.kind IN("+quoted([...invoices,...credits.filter(k=>!k.endsWith('Advance'))])+") AND r.date<=? AND "+nonPOS.replace('d.id','r.id'),a.tenant,JSON.stringify(sides),asOf,...Array(5).fill(a.tenant)),
  ...db.rows("SELECT d.id,d.kind,d.date,"+partyFields+",COALESCE(json_extract(d.result,'$.calculation.totalMinor'),json_extract(d.result,'$.amountMinor')) amountMinor,COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=d.tenant AND p.invoice=d.id),0) balanceMinor "+base+" AND d.kind IN('Customer Advance','Supplier Advance') AND d.date<=?",...params,asOf)
 ].sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:x.id<y.id?-1:x.id>y.id?1:0):db.rows(`WITH balances AS MATERIALIZED(SELECT p.invoice,SUM(p.amount) balanceMinor FROM p_ple p JOIN p_doc e ON e.tenant=p.tenant AND e.id=p.id WHERE p.tenant=? AND e.sealed=1 AND e.date<=? GROUP BY p.invoice)
 SELECT d.id,d.kind,d.date,${partyFields},COALESCE(json_extract(d.result,'$.calculation.totalMinor'),json_extract(d.result,'$.amountMinor')) amountMinor,COALESCE(b.balanceMinor,0) balanceMinor
 ${base.replace('WHERE d.tenant=', 'LEFT JOIN balances b ON b.invoice=d.id WHERE d.tenant=')} AND d.kind IN(${quoted([...invoices,...credits])}) AND d.date<=? ORDER BY d.date,d.id`,a.tenant,asOf,...params,asOf);
 const open=source
 .filter(r=>scope.allows(r.id,r.partyKind)).map(r=>({...r,balanceMinor:safe(r.balanceMinor),ageDays:Math.max(0,Math.floor((Date.parse(q.asOf)-Date.parse(r.date))/86400000)),status:r.balanceMinor>0?'Open':r.balanceMinor<0?'Credit':'Settled',...(q.tab==='aging'&&r.balanceMinor>0?{terms:r.amountMinor>0&&r.balanceMinor<=r.amountMinor?paymentTermStatus(r.amountMinor,r.balanceMinor,q.asOf,plans.get(r.id)??null):{known:false,overdueMinor:0,notDueMinor:0,unknownMinor:r.balanceMinor,nextDue:null,rows:[]}}:{})}));
 const bySide=side=>{const rows=open.filter(r=>r.partyKind===side),positive=rows.filter(r=>r.balanceMinor>0),negative=rows.filter(r=>r.balanceMinor<0);return {outstandingMinor:sum(positive,r=>r.balanceMinor),creditMinor:sum(negative,r=>-r.balanceMinor),openCount:positive.length,creditCount:negative.length,...(q.tab==='aging'?{overdueMinor:sum(positive,r=>r.terms.overdueMinor),notDueMinor:sum(positive,r=>r.terms.notDueMinor),unknownMinor:sum(positive,r=>r.terms.unknownMinor)}:{}),aging:[0,31,61,91].map((min,i)=>({min,max:[30,60,90,null][i],amountMinor:sum(positive.filter(r=>r.ageDays>=min&&(i===3||r.ageDays<=[30,60,90][i])),r=>r.balanceMinor)}))};};
 const history=vouchers.filter(r=>rowMatches(r,q)&&(q.status==='All'||r.direction===q.status));
 const aging=open.filter(r=>rowMatches(r,q)&&(q.status==='All'?r.balanceMinor!==0:r.status===q.status));
 const rawDirectory=db.rows('SELECT code,kind,name FROM w_party WHERE tenant=? AND kind IN(SELECT value FROM json_each(?)) ORDER BY name,code LIMIT 101',a.tenant,JSON.stringify(scope.sides)),partyLookup=rawDirectory.length>100,directory=partyLookup?rawDirectory.slice(0,100):rawDirectory;
 const selectedParty=q.party?(directory.find(r=>r.code===q.party&&(q.side==='All'||q.side===r.kind))??(partyLookup?db.rows("SELECT code,kind,name FROM w_party WHERE tenant=? AND code=? AND kind IN(SELECT value FROM json_each(?)) ORDER BY name,code LIMIT 1",a.tenant,q.party,JSON.stringify(sides))[0]:undefined)):null;
 const compose=q.tab==='compose'&&selectedParty?open.filter(r=>r.partyCode===selectedParty.code&&r.partyKind===selectedParty.kind&&r.balanceMinor!==0&&rowMatches(r,q)):[];
 return {query:q,sides:scope.sides,summary:{customers:bySide('Customer'),suppliers:bySide('Supplier'),receivedMinor:sum(history.filter(r=>r.direction==='Receive'),r=>r.amountMinor),paidMinor:sum(history.filter(r=>r.direction==='Pay'),r=>r.amountMinor),allocatedMinor:sum(history.filter(r=>r.direction==='Allocation'),r=>r.kind==='Payment Reversal'?-r.amountMinor:r.amountMinor),reversalCount:history.filter(r=>r.kind==='Payment Reversal').length},history:page(history,q,all),aging:page(aging,q,all),parties:directory,...(partyLookup?{partyLookup:true}:{}),selectedParty,compose:page(compose,q,all)};
}

// Bounded, server-authorized chooser for large customer/supplier directories.
// Only the identity needed by a payment form is returned.
export function paymentPartyLookup(db,a,v){
 ok(v&&Object.keys(v).length===3&&['side','query','page'].every(k=>Object.hasOwn(v,k))&&['All','Customer','Supplier'].includes(v.side)&&typeof v.query==='string'&&v.query.length<=120&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid payment party lookup');
 const scope=paymentVisibility(db,a),sides=scope.sides.filter(s=>v.side==='All'||s===v.side);ok(sides.length,'Permission denied');const q=normalizeSearch(v.query),params=[a.tenant,JSON.stringify(sides)],from=' FROM w_party WHERE tenant=? AND kind IN(SELECT value FROM json_each(?))',raw="code||' '||name",sort=' ORDER BY name,code,kind',limit=50;
 let total,page,pages,rows;const unsafe=q&&db.rows('SELECT 1'+from+' AND '+sqlUnsupportedSearch(raw)+' LIMIT 1',...params).length;
 if(unsafe){const matches=db.rows('SELECT code,kind,name'+from+' AND (instr('+sqlSearchKey(raw)+',?)>0 OR '+sqlUnsupportedSearch(raw)+')'+sort,...params,q).filter(r=>normalizeSearch(r.code+' '+r.name).includes(q));total=matches.length;pages=Math.max(1,Math.ceil(total/limit));page=Math.min(v.page,pages);rows=matches.slice((page-1)*limit,page*limit);}
 else{const where=from+(q?' AND instr('+sqlSearchKey(raw)+',?)>0':''),args=q?[...params,q]:params,probe=q?db.rows('SELECT code,kind,name'+where+sort+' LIMIT ?',...args,limit+1):null;
 if(probe&&probe.length<=limit){total=probe.length;page=pages=1;rows=probe;}
 else{total=db.rows('SELECT COUNT(*) n'+where,...args)[0].n;pages=Math.max(1,Math.ceil(total/limit));page=Math.min(v.page,pages);rows=probe&&page===1?probe.slice(0,limit):db.rows('SELECT code,kind,name'+where+sort+' LIMIT ? OFFSET ?',...args,limit,(page-1)*limit);}}
 return {rows,total,page,pages};
}
