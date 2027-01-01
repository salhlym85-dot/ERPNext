const ok=(v,m)=>{if(!v)throw Error(m);};
const esc=v=>String(v??'—').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const currency=n=>n==null?'—':(n/100).toLocaleString('en-SA',{minimumFractionDigits:2,maximumFractionDigits:2})+' SAR';
export const stockPurposeLabels={'Material Receipt':'استلام مخزني','Material Issue':'صرف مخزني','Material Transfer':'تحويل مخزني','Purchase Invoice':'فاتورة مشتريات','Purchase Receipt':'إذن استلام','Purchase Receipt Return':'مرتجع استلام','Purchase Return':'مرتجع مشتريات','Purchase Credit Note':'إشعار دائن من المورد','Purchase Debit Note':'إشعار مدين من المورد','Sales Invoice':'فاتورة مبيعات','Sales Return':'مرتجع مبيعات','Delivery Note':'إذن تسليم','Delivery Return':'مرتجع تسليم'};
export function inventoryView(state,controls,candidates){
 const entries=state.documents.map(d=>({id:d.id,date:d.date,actor:d.actor,created:d.created,purpose:d.stockPurpose,memo:d.stockMemo,valueMinor:d.stockValueMinor??null,lines:(d.lines??[]).map((l,i)=>{const movement=d.stocks?.find(x=>x.lineIndex===(d.stockPurpose==='Material Transfer'?2*i:i));return {...l,...(controls.costs&&Number.isSafeInteger(movement?.valueDiffMinor)?{lineValueMinor:Math.abs(movement.valueDiffMinor)}:{})};})}));
 return {...state,documents:[],commercial:[],inventory:{entries,controls,reservationCandidates:candidates}};
}
export function inventoryPrintInput(v){ok(v&&typeof v==='object'&&['entry','count','ledger'].includes(v.type),'Invalid stock print');if(v.type==='ledger'){ok(Object.keys(v).length===5&&['item','warehouse','from','to'].every(k=>typeof v[k]==='string'),'Invalid stock print');}else ok(Object.keys(v).length===2&&typeof v.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v.id),'Invalid stock print');return v;}
function report(c,title,desc,headers,rows,summary=[],signatures=false){
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>@font-face{font-family:NextAr;src:url(/NotoSansArabic-Regular.ttf)}@font-face{font-family:NextAr;src:url(/NotoSansArabic-Bold.ttf);font-weight:700}@page{size:A4;margin:12mm}body{font:12px NextAr,Segoe UI,Arial,sans-serif;color:#39281f;margin:16px auto;max-width:900px}header{border-bottom:2px solid #985030;padding-bottom:10px}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:12px}td,th{padding:7px;border-bottom:1px solid #ddd;text-align:start;overflow-wrap:anywhere}th{background:#f4ece0}thead{display:table-header-group}tr{break-inside:avoid}.summary{display:flex;gap:16px;flex-wrap:wrap;padding:10px;background:#f8f0e3}.summary div{min-width:100px}.summary b{display:block}footer{margin-top:12px;color:#666}.sign{margin-top:16px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;break-inside:avoid}.sign div{border:1px solid #ddd;padding:8px;min-height:75px}@media print{body{margin:0}}</style></head><body><header><h1>'+esc(title)+'</h1><p>'+esc(c.legal_name)+'</p><p>'+esc(desc)+'</p></header><div class="summary">'+summary.map(([k,v])=>'<div>'+esc(k)+'<b>'+esc(v)+'</b></div>').join('')+'</div><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(signatures?'<div class="sign"><div>أعده / Prepared by<br>الاسم والتوقيع: __________</div><div>مسؤول المستودع / Storekeeper<br>الاسم والتوقيع: __________</div><div>الاعتماد / Approval<br>التوقيع والختم: __________</div></div>':'')+'<footer>سجل مخزون داخلي من الحركات المصرح بعرضها. ليس فاتورة ضريبية.</footer></body></html>';
}
function nativeInventoryPrint(c,v,record,costs){
 if(v.type==='entry'){const r=record;return report(c,stockPurposeLabels[r.purpose]??'حركة مخزنية',r.id+' · '+r.date+' · '+r.memo,['الصنف','الكمية','المستودع / من','إلى',...(costs?['تكلفة الوحدة المدخلة عند الاستلام','قيمة الحركة']:[])],r.lines.map(l=>[l.name??l.item,l.quantity,l.fromWarehouse??l.warehouse,l.toWarehouse??'—',...(costs?[currency(l.rateMinor),currency(l.lineValueMinor)]:[])]),costs&&r.valueMinor!=null?[['قيمة الحركة',currency(r.valueMinor)]]:[],true);}
 if(v.type==='count'){const r=record;return report(c,'محضر جرد وتسوية مخزنية',r.id+' · '+r.date+' · '+r.memo,['الصنف','المستودع','الكمية الدفترية','الفعلي','الفرق',...(costs?['قيمة التسوية']:[]),'المستند'],r.lines.map(l=>[l.item,l.warehouse,l.expectedQuantity,l.countedQuantity,l.difference,...(costs?[currency(l.adjustmentValueMinor)]:[]),l.adjustmentDoc]),[['الاستلام',r.receiptDoc??'لا يوجد'],['الصرف',r.issueDoc??'لا يوجد']],true);}
 const s=record;return report(c,'بطاقة حركة الصنف',s.item+' · '+s.warehouse+' · '+s.from+' — '+s.to,['التاريخ','المستند','الحركة','الكمية','الرصيد',...(costs?['فرق القيمة','القيمة المتبقية']:[])],s.rows.map(r=>[r.date,r.id,stockPurposeLabels[r.purpose]??r.kind,r.quantity,r.balance,...(costs?[currency(r.valueDiff),currency(r.value)]:[])]),[['افتتاحي',s.opening],['ختامي',s.closing],...(costs?[['قيمة افتتاحية',currency(s.openingValue)],['قيمة ختامية',currency(s.closingValue)]]:[])]);
}

// Screen-only scale and real page numbering keep the same report content in
// the side preview and printed document. No data or calculations are changed.
export function renderInventoryPrint(c,v,record,costs,preview=false){
 const html=nativeInventoryPrint(c,v,record,costs),style='<style>@page{size:A4 portrait;margin:11mm 11mm 14mm;@bottom-center{content:"صفحة " counter(page) " من " counter(pages);font:9px NextAr,Arial,sans-serif;color:#685448}}'+(preview?'@media screen{html{background:#e9dfd1}body{background:#fff;box-sizing:border-box;width:794px;max-width:none;margin:0 auto;padding:18px;zoom:.34;min-height:1080px}}@media screen and (min-width:420px){body{zoom:.5}}@media screen and (min-width:600px){body{zoom:.72}}@media screen and (min-width:820px){body{zoom:1}}':'')+'</style>';
 return html.replace('</head>',style+'</head>');
}

const norm=v=>String(v??'').normalize('NFKD').replace(/[\u064b-\u065f\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const tabs=['catalog','balances','entries','counts','reservations','warehouses','ledger'];
const statusTypes=['All','Stock','Service','Available','Zero','Reserved','Low'];
function total(rows,key){let n=0;for(const r of rows){const v=r[key]??0;ok(Number.isSafeInteger(v)&&Number.isSafeInteger(n+v),'Inventory aggregate exceeds supported range');n+=v;}return n;}
export function inventoryQuery(v){
 ok(v&&Object.keys(v).length===5&&['tab','query','warehouse','status','page'].every(k=>Object.hasOwn(v,k))&&tabs.includes(v.tab)&&statusTypes.includes(v.status)&&typeof v.query==='string'&&v.query.length<=120&&typeof v.warehouse==='string'&&v.warehouse.length<=96&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid inventory query');
 return v;
}
export function inventoryDirectory(state,controls,v,all=false,pageSize=25){
 inventoryQuery(v);
 const warehouse=new Map(state.warehouses.map(w=>[w.code,w])),items=new Map(state.items.map(i=>[i.code,i]));
 ok(!v.warehouse||warehouse.has(v.warehouse),'Permission denied');
 const stocks=state.stocks.filter(s=>!v.warehouse||s.warehouse===v.warehouse),byItem=new Map();
 const balances=stocks.map(s=>{const row={...s,name:items.get(s.item)?.name??s.item,warehouseName:warehouse.get(s.warehouse)?.name??s.warehouse,status:s.available<=0?(s.reserved>0?'Reserved':'Zero'):controls.stockThreshold!==null&&controls.stockThreshold!==undefined&&s.qty<=controls.stockThreshold?'Low':'Available'};if(!byItem.has(s.item))byItem.set(s.item,[]);byItem.get(s.item).push(row);return row;});
 const base=state.items.filter(i=>!v.warehouse||byItem.has(i.code)||i.warehouse===v.warehouse).map(i=>{const rows=byItem.get(i.code)??[];return {...i,quantity:i.stock?total(rows,'qty'):null,reserved:i.stock?total(rows,'reserved'):null,available:i.stock?total(rows,'available'):null,value:i.stock&&controls.costs?total(rows,'value'):null,status:i.stock?'Stock':'Service'};});
 const entries=inventoryView(state,controls,[]).inventory.entries.filter(e=>!v.warehouse||e.lines.some(l=>[l.warehouse,l.fromWarehouse,l.toWarehouse].includes(v.warehouse)));
 const counts=state.inventoryCounts.filter(e=>!v.warehouse||e.lines.some(l=>l.warehouse===v.warehouse));
 const reserves=state.reservations.filter(e=>!v.warehouse||e.lines.some(l=>l.warehouse===v.warehouse));
 const rowsByTab={catalog:base,balances,entries,counts,reservations:reserves,warehouses:state.warehouses.filter(w=>!v.warehouse||w.code===v.warehouse),ledger:[]};
 const q=norm(v.query),matching=rowsByTab[v.tab].filter(r=>(v.status==='All'||r.status===v.status)&&norm([r.id,r.code,r.name,r.item,r.warehouse,r.warehouseName,r.memo,r.purpose,r.order,r.date,r.branch,...(r.lines??[]).map(l=>l.item)].join(' ')).includes(q));
 const pages=Math.max(1,Math.ceil(matching.length/pageSize)),page=Math.min(v.page,pages);
 const metrics={stockItems:base.filter(i=>i.stock).length,services:base.filter(i=>!i.stock).length,warehouses:warehouse.size,totalValue:controls.costs?total(balances,'value'):null,reservedItems:balances.filter(x=>x.reserved>0).length,empty:balances.filter(x=>x.qty===0).length,low:controls.stockThreshold===null?null:balances.filter(x=>x.qty<=controls.stockThreshold).length};
 return {...state,items:[],warehouses:[],documents:[],commercial:[],stocks:[],reservations:[],inventoryCounts:[],inventory:{controls,warehouses:state.warehouses.map(w=>({code:w.code,name:w.name,branch:w.branch})),page,pages,total:matching.length,tab:v.tab,metrics,rows:all?matching:matching.slice((page-1)*pageSize,page*pageSize)}};
}

const csvCell=v=>{if(typeof v==='number'&&Number.isFinite(v))return String(v);let x=String(v??'');if(/^[\s]*[=+@-]/.test(x)||/^[\t\r\n]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"';};
const csv=(headers,rows)=>'\ufeff'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n');
export function inventoryCSV(d){
 const costs=d.controls.costs,rows=d.rows;
 switch(d.tab){
  case 'catalog':return csv(['الرمز','الصنف','النوع','المستودع الافتراضي','الفعلي','محجوز','متاح',...(costs?['القيمة (هللة)']:[])],rows.map(x=>[x.code,x.name,x.stock?'مخزني':'خدمة',x.warehouse,x.quantity,x.reserved,x.available,...(costs?[x.value]:[])]));
  case 'balances':return csv(['الصنف','الاسم','المستودع','الفعلي','محجوز','متاح',...(costs?['القيمة (هللة)']:[])],rows.map(x=>[x.item,x.name,x.warehouseName,x.qty,x.reserved,x.available,...(costs?[x.value]:[])]));
  case 'entries':return csv(['المستند','التاريخ','النوع','البيان','الصنف','الكمية','من','إلى',...(costs?['تكلفة الوحدة (هللة)','قيمة الحركة (هللة)']:[])],rows.flatMap(x=>x.lines.map(l=>[x.id,x.date,stockPurposeLabels[x.purpose],x.memo,l.item,l.quantity,l.fromWarehouse??l.warehouse,l.toWarehouse,...(costs?[l.rateMinor,l.lineValueMinor]:[])])));
  case 'counts':return csv(['المحضر','التاريخ','البيان','الصنف','المستودع','الدفترية','الفعلية','الفرق',...(costs?['التسوية (هللة)']:[]),'مستند التسوية'],rows.flatMap(x=>x.lines.map(l=>[x.id,x.date,x.memo,l.item,l.warehouse,l.expectedQuantity,l.countedQuantity,l.difference,...(costs?[l.adjustmentValueMinor]:[]),l.adjustmentDoc])));
  case 'reservations':return csv(['المستند','التاريخ','الطلب','النوع','الصنف','المستودع','الكمية','الفرق'],rows.flatMap(x=>x.lines.map(l=>[x.id,x.date,x.order,x.event,l.item,l.warehouse,l.quantity,l.change])));
  case 'warehouses':return csv(['المستودع','الاسم','الفرع'],rows.map(x=>[x.code,x.name,x.branch]));
  default:throw Error('Invalid inventory export tab');
 }
}
export function stockLedgerCSV(s){return csv(['الصنف','المستودع','التاريخ','المستند','الحركة','الكمية','الرصيد',...(s.costs?['فرق القيمة (هللة)','القيمة (هللة)','التكلفة (هللة)']:[])],s.rows.map(r=>[s.item,s.warehouse,r.date,r.id,stockPurposeLabels[r.purpose]??r.kind,r.quantity,r.balance,...(s.costs?[r.valueDiff,r.value,r.rate]:[])]));}
