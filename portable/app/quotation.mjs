import {units,limits} from './web/quotation.mjs';
export function validateOffer(v,iso){
 const o=v.offer,valid=(s,n)=>typeof s==='string'&&s.length<=n&&!/[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]/.test(s);
 if(v.kind!=='Quotation'||!o||!Array.isArray(o.specs)||o.specs.length!==v.lines.length)throw Error('Invalid quotation');
 for(const [key,value] of Object.entries(o)){
  if(key!=='specs'&&(!Object.hasOwn(limits,key)||!valid(value,limits[key])))throw Error('Invalid quotation field');
 }
 if(o.validUntil&&iso(o.validUntil)<v.date)throw Error('Invalid quotation expiry');
 for(const [i,l] of o.specs.entries()){
  if(!l||typeof l.basis!=='string'||!Object.hasOwn(units,l.basis)||!valid(l.description,240)||Object.keys(l).length!==2||
   (['delivery','return'].includes(l.basis)&&v.lines[i].warehouse))throw Error('Invalid quotation line');
 }
}
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const cash=n=>new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100);
const amount=n=>'<bdi dir="ltr">'+cash(n)+'</bdi>';
function facts(pairs){
 return pairs.filter(([,v])=>v).map(([k,v])=>'<div><small>'+k+'</small><bdi>'+esc(v)+'</bdi></div>').join('');
}
const css=`
@font-face{font-family:Next;src:url('/NotoSansArabic-Regular.ttf')}
@font-face{font-family:Next;src:url('/NotoSansArabic-Bold.ttf');font-weight:700}
@page{size:A4;margin:13mm 13mm 14mm}
*{box-sizing:border-box}body{margin:0;background:#f3f1ec;color:#1c3442;font:13px/1.65 Next,Arial,sans-serif}
main{margin:24px auto;background:white;max-width:210mm;padding:13mm;box-shadow:0 8px 35px #23384512;overflow-wrap:anywhere}
header,.pair,.bottom,footer,.row{display:flex;justify-content:space-between;gap:18px}
header{border-bottom:3px solid #b06b39;padding-bottom:13px;align-items:center}
.brand{font-weight:700;font-size:19px;border-inline-start:5px solid #b06b39;padding-inline-start:13px;max-width:64%}
h1,h2,p{margin:0}h1{font-size:24px;line-height:1.35}.en{font:bold 10px Arial;letter-spacing:2.5px;color:#a05a2a}
.meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 18px;border-bottom:1px solid #ccd6da;padding:12px 0}
.meta div,.card div{display:flex;align-items:baseline;gap:8px;min-width:0}small{color:#546974;font-size:11px;flex:none}
bdi{min-width:0}.meta bdi{font-weight:700}.pair{margin:14px 0}.card{flex:1;min-width:0;padding:9px 12px;border:1px solid #d7dfe1;border-radius:7px}
h2{font-size:12px;color:#975229;margin-bottom:4px}.card strong{font-size:13px}
.subject{margin:10px 0;font-weight:700}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px}
th{background:#1c3442;color:white;font-weight:700}th,td{text-align:right;padding:8px 5px;border-bottom:1px solid #d4dfe3}
th:first-child{width:5%}th:nth-child(2){width:32%}th:nth-child(3){width:16%}th:nth-child(4){width:11%}
td:nth-child(n+4),th:nth-child(n+4){text-align:left;font-variant-numeric:tabular-nums}
td p{color:#536873;white-space:pre-line}tr:nth-child(even){background:#f6f8f8}
thead{display:table-header-group}tr,.pair,.summary,header,.meta,footer{break-inside:avoid}
.bottom{margin-top:15px;align-items:start}.terms{flex:1;min-width:0;white-space:pre-line;font-size:12px}
.terms p{margin-bottom:8px;orphans:2;widows:2}.summary{width:43%;margin-inline-start:auto;font-size:12px}
.row{padding:5px 9px;border-bottom:1px solid #dce3e5}.total{background:#1c3442;color:white;font-size:13px;font-weight:700;border-bottom:3px solid #b06b39}
footer{border-top:1px solid #ccd6da;margin-top:22px;padding-top:9px;color:#536873;font-size:10px}
@media screen and (max-width:650px){main{padding:14px;margin:0}.brand,h1{font-size:16px}.pair,.bottom{display:block}.card,.summary{margin-top:9px;width:100%}.meta{grid-template-columns:1fr}th,td{font-size:10px;padding:5px 2px}}
@media print{body{background:white}main{box-shadow:none;margin:0;padding:0;max-width:none}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}.bottom{display:block}.summary{width:46%;float:left;margin:0 16px 10px 0}.terms{display:block}footer{clear:both}}
`;
export function renderQuotation(trade,company,party,lines,c,cmd){
 const o=cmd.offer??{},spec=i=>o.specs?.[i]??{};
 const totals=[...(cmd.included||c.discountMinor?[[cmd.included?'المجموع شامل الضريبة':'المجموع قبل الخصم',c.subtotalMinor]]:[]),
  ...(c.discountMinor?[['الخصم',-c.discountMinor]]:[]),['الصافي قبل الضريبة',c.netMinor],['الضريبة '+company.tax_bps/100+'٪',c.taxMinor],['الإجمالي · ر.س',c.totalMinor]];
 const block=(label,value)=>value?'<h2>'+label+'</h2><p>'+esc(value)+'</p>':'';
 return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Quotation · ${esc(trade.id)}</title><style>${css}</style></head><body><main>
 <header><div class="brand">${esc(company.legal_name)}</div><div><h1>عرض سعر</h1><span class="en">QUOTATION</span></div></header>
 <section class="meta">${facts([['رقم العرض',trade.id],['تاريخ الإصدار',trade.date],['شروط السداد',o.payment],['صالح حتى',o.validUntil],['مرجع الطلب',o.reference],['العملة','ريال سعودي · SAR']])}</section>
 <section class="pair"><div class="card"><h2>مقدّم العرض</h2><strong>${esc(company.name||company.legal_name)}</strong>${facts([['العنوان',[company.city,o.sellerAddress].filter(Boolean).join('، ')],['السجل التجاري',o.sellerCR],['الرقم الضريبي',company.vat],['المسؤول',o.agent],['الهاتف',o.sellerPhone],['البريد',o.sellerEmail]])}</div>
 <div class="card"><h2>مقدّم إلى</h2><strong>${esc(party.name)}</strong>${facts([['عناية',o.attention],['الهاتف',o.phone],['البريد',o.email],['العنوان',[party.city,o.customerAddress].filter(Boolean).join('، ')],['السجل التجاري',o.customerCR],['الرقم الضريبي',party.vat]])}</div></section>
 ${o.subject?'<p class="subject">'+esc(o.subject)+'</p>':''}
 <table><thead><tr><th>#</th><th>البند والمواصفات</th><th>الوحدة</th><th>الكمية</th><th>سعر الوحدة</th><th>المبلغ</th></tr></thead><tbody>
 ${lines.map((l,i)=>`<tr><td>${i+1}</td><td><strong>${esc(l.name)}</strong><p>${esc(spec(i).description)}</p></td><td>${units[spec(i).basis]||'وحدة'}</td><td><bdi>${esc(l.quantity)}</bdi></td><td>${amount(c.lines[i].unitMinor)}</td><td>${amount(c.lines[i].amountMinor)}</td></tr>`).join('')}
 </tbody></table>
 <section class="bottom"><div class="summary">${totals.map(([k,n],i)=>'<div class="row '+(i===totals.length-1?'total':'')+'"><span>'+k+'</span>'+amount(n)+'</div>').join('')}</div>
 <div class="terms">${block('موقع التسليم',o.site)}${block('الشحن والتسليم',o.delivery)}${block('الشروط والأحكام',o.terms)}</div></section>
 <footer><span>${esc(company.legal_name)}</span><bdi>${esc(trade.id)}</bdi></footer></main></body></html>`;
}
