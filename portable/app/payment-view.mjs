// Commercial settlement reads. Source postings and allocation engines remain
// authoritative. Dates in age buckets are invoice dates, not fabricated due dates.
import {branchScopedReadStore,branchScopeAllows,businessDocumentBranches,scopedBranch} from './branch-scope.mjs';
import {hasModule} from './entitlement-policy.mjs';
import {termPlansAsOf,paymentTermStatus} from './payment-terms.mjs';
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
export function paymentDirectory(db,a,c,v,all=false){
 const q=paymentQuery(v,c),scope=paymentVisibility(db,a),sides=scope.sides.filter(s=>q.side==='All'||q.side===s);
 ok(scope.sides.length&&sides.length,'Permission denied');
 const params=[a.tenant,JSON.stringify(sides),...Array(5).fill(a.tenant)],base=`FROM p_doc d JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND m.party_kind IN(SELECT value FROM json_each(?)) AND d.sealed=1 AND ${nonPOS}`;
 const partyFields="m.party_code partyCode,m.party_kind partyKind,json_extract(m.party_json,'$.name') partyName";
 const vouchers=db.rows(`SELECT d.id,d.kind,d.date,${partyFields},COALESCE(json_extract(d.result,'$.direction'),json_extract(d.result,'$.paymentType'),CASE WHEN d.kind='Payment Entry' THEN 'Receive' END) direction,COALESCE(json_extract(d.result,'$.amountMinor'),ABS(json_extract(d.result,'$.ple.amountMinor'))) amountMinor,COALESCE(json_extract(d.result,'$.original'),json_extract(d.result,'$.ple.invoice'),json_extract(d.result,'$.credit')) original,json_extract(d.result,'$.reason') reason,(SELECT z.id FROM p_doc z WHERE z.tenant=d.tenant AND z.kind='Payment Reversal' AND z.sealed=1 AND json_extract(z.result,'$.original')=d.id) reversedBy,m.actor,m.created ${base} AND d.kind IN(${quoted(voucherKinds)}) AND d.date>=? AND d.date<=? ORDER BY d.date DESC,d.id DESC`,...params,q.from,q.to).filter(r=>scope.allows(r.id,r.partyKind)).map(r=>({...r,amountMinor:safe(r.amountMinor),direction:voucherDirection(r)}));
 const asOf=q.tab==='compose'?'9999-12-31':q.asOf;
 const plans=q.tab==='aging'?termPlansAsOf(db,a,q.asOf):new Map();
 const open=db.rows(`WITH balances AS MATERIALIZED(SELECT p.invoice,SUM(p.amount) balanceMinor FROM p_ple p JOIN p_doc e ON e.tenant=p.tenant AND e.id=p.id WHERE p.tenant=? AND e.sealed=1 AND e.date<=? GROUP BY p.invoice)
 SELECT d.id,d.kind,d.date,${partyFields},COALESCE(json_extract(d.result,'$.calculation.totalMinor'),json_extract(d.result,'$.amountMinor')) amountMinor,COALESCE(b.balanceMinor,0) balanceMinor
 ${base.replace('WHERE d.tenant=', 'LEFT JOIN balances b ON b.invoice=d.id WHERE d.tenant=')} AND d.kind IN(${quoted([...invoices,...credits])}) AND d.date<=? ORDER BY d.date,d.id`,a.tenant,asOf,...params,asOf)
 .filter(r=>scope.allows(r.id,r.partyKind)).map(r=>({...r,balanceMinor:safe(r.balanceMinor),ageDays:Math.max(0,Math.floor((Date.parse(q.asOf)-Date.parse(r.date))/86400000)),status:r.balanceMinor>0?'Open':r.balanceMinor<0?'Credit':'Settled',...(q.tab==='aging'&&r.balanceMinor>0?{terms:r.amountMinor>0&&r.balanceMinor<=r.amountMinor?paymentTermStatus(r.amountMinor,r.balanceMinor,q.asOf,plans.get(r.id)??null):{known:false,overdueMinor:0,notDueMinor:0,unknownMinor:r.balanceMinor,nextDue:null,rows:[]}}:{})}));
 const bySide=side=>{const rows=open.filter(r=>r.partyKind===side),positive=rows.filter(r=>r.balanceMinor>0),negative=rows.filter(r=>r.balanceMinor<0);return {outstandingMinor:sum(positive,r=>r.balanceMinor),creditMinor:sum(negative,r=>-r.balanceMinor),openCount:positive.length,creditCount:negative.length,...(q.tab==='aging'?{overdueMinor:sum(positive,r=>r.terms.overdueMinor),notDueMinor:sum(positive,r=>r.terms.notDueMinor),unknownMinor:sum(positive,r=>r.terms.unknownMinor)}:{}),aging:[0,31,61,91].map((min,i)=>({min,max:[30,60,90,null][i],amountMinor:sum(positive.filter(r=>r.ageDays>=min&&(i===3||r.ageDays<=[30,60,90][i])),r=>r.balanceMinor)}))};};
 const history=vouchers.filter(r=>rowMatches(r,q)&&(q.status==='All'||r.direction===q.status));
 const aging=open.filter(r=>rowMatches(r,q)&&(q.status==='All'?r.balanceMinor!==0:r.status===q.status));
 const directory=db.rows('SELECT code,kind,name FROM w_party WHERE tenant=? AND kind IN(SELECT value FROM json_each(?)) ORDER BY name,code',a.tenant,JSON.stringify(scope.sides));
 const selectedParty=q.party?directory.find(r=>r.code===q.party&&(q.side==='All'||q.side===r.kind)):null;
 const compose=q.tab==='compose'&&selectedParty?open.filter(r=>r.partyCode===selectedParty.code&&r.partyKind===selectedParty.kind&&r.balanceMinor!==0&&rowMatches(r,q)):[];
 return {query:q,sides:scope.sides,summary:{customers:bySide('Customer'),suppliers:bySide('Supplier'),receivedMinor:sum(history.filter(r=>r.direction==='Receive'),r=>r.amountMinor),paidMinor:sum(history.filter(r=>r.direction==='Pay'),r=>r.amountMinor),allocatedMinor:sum(history.filter(r=>r.direction==='Allocation'),r=>r.kind==='Payment Reversal'?-r.amountMinor:r.amountMinor),reversalCount:history.filter(r=>r.kind==='Payment Reversal').length},history:page(history,q,all),aging:page(aging,q,all),parties:directory,selectedParty,compose:page(compose,q,all)};
}
