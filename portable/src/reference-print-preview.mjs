// Browser-native print preview for the proven synthetic reference documents.
// Only an internal trial renderer; not a tax invoice, ZATCA artifact or PDF/A.
// Domain data are authoritative and server-scoped before rendering.
const check=(ok,msg)=>{if(!ok)throw new Error(msg);};
const TYPES={"Sales Invoice":"فاتورة بيع","Purchase Invoice":"فاتورة شراء","Quotation":"عرض سعر","Sales Order":"أمر بيع","Purchase Order":"أمر شراء","Sales Return":"إشعار دائن — مرتجع بيع","Purchase Return":"إشعار مدين — مرتجع شراء"};
function cents(v){check(Number.isSafeInteger(v)&&v>=0,"Invalid monetary integer");return v;}
function sum(values){return values.reduce((n,v)=>cents(n+cents(v)),0);}
function money(v){check(Number.isSafeInteger(v),"Invalid monetary integer");const n=BigInt(cents(Math.abs(v)));return (v<0?"-":"")+(n/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,",")+"."+(n%100n).toString().padStart(2,"0");}
function short(v,max=256){check(typeof v==="string"&&v.length>0&&v.length<=max,"Invalid print text");return v;}
function esc(v){return String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}
export function renderReferencePrintPreview(doc,auth){
 check(doc&&auth&&doc.tenant===auth.tenant&&Array.isArray(auth.capabilities)&&auth.capabilities.includes("print:preview"),"Print access denied");
 check(Object.hasOwn(TYPES,doc.type)&&doc.currency==="SAR","Unsupported print document");
 const note=doc.type==="Sales Return"||doc.type==="Purchase Return",m=v=>{check(Number.isSafeInteger(v),"Invalid monetary integer");return cents(note?-v:v);};
 for(const k of ["company","id","party"])short(doc[k]);
 if(note)short(doc.original);
 check(typeof doc.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(doc.date)&&Number.isFinite(Date.parse(doc.date))&&new Date(doc.date).toISOString().slice(0,10)===doc.date,"Invalid document date");
 check(Array.isArray(doc.lines)&&doc.lines.length>0&&doc.lines.length<=500,"Invalid print line count");
 for(const r of doc.lines){
  short(r.code);short(r.name);short(r.uom);check(typeof r.qty==="string"&&/^\d{1,10}(?:\.\d{1,6})?$/.test(r.qty),"Invalid quantity");
  cents(r.unitMinor);m(r.amountMinor);m(r.netMinor);
 }
 check(sum(doc.lines.map(r=>m(r.amountMinor)))===m(doc.subtotalMinor),"Print subtotal mismatch");
 check(sum(doc.lines.map(r=>m(r.netMinor)))===m(doc.netMinor),"Print net mismatch");
 const inclusive=doc.taxInclusive===true;
 check((inclusive?m(doc.discountMinor)===0&&m(doc.subtotalMinor)===m(doc.totalMinor):m(doc.subtotalMinor)-m(doc.discountMinor)===m(doc.netMinor))&&m(doc.netMinor)+m(doc.taxMinor)===m(doc.totalMinor),"Print total mismatch");
 const internal=doc.operationalWorkspace===true;
 const notice=internal?"مستند داخلي غير صالح للإصدار الضريبي / INTERNAL DOCUMENT — NOT A TAX INVOICE":"معاينة اختبار غير صالحة للإصدار الضريبي / TEST PREVIEW — NOT A TAX INVOICE";
 const banner=internal?"مستند داخلي / INTERNAL DOCUMENT":"معاينة اختبار / TEST PREVIEW";
 const footer=internal?"المبالغ من سجل المستند المرحل في مساحة العمل. / Amounts from the posted workspace document.":"البيانات الرقمية من مرجع الاختبار الأصلي. / Verified reference amounts; synthetic preview only.";
 const rows=doc.lines.map((r,i)=>'<tr><td class="num">'+(i+1)+'</td><td><strong dir="auto">'+esc(r.name)+'</strong><div class="code" dir="ltr">'+esc(r.code)+'</div></td><td class="num" dir="ltr">'+esc(r.qty)+' '+esc(r.uom)+'</td><td class="num" dir="ltr">'+money(r.unitMinor)+'</td><td class="num" dir="ltr">'+money(r.amountMinor)+'</td><td class="num" dir="ltr">'+money(r.netMinor)+'</td></tr>').join("");
 const totals=[[inclusive?"المجموع شامل الضريبة":"المجموع قبل الخصم",inclusive?"Subtotal incl. VAT":"Subtotal",doc.subtotalMinor],["الخصم","Discount",doc.discountMinor],["الصافي","Net",doc.netMinor],["الضريبة","Tax",doc.taxMinor],["الإجمالي","Total",doc.totalMinor]].map(([ar,en,v],i)=>'<tr class="'+(i===4?'grand':'')+'"><th>'+ar+' <span>'+en+'</span></th><td dir="ltr">SAR '+money(v)+'</td></tr>').join("");
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(doc.id)+'</title><style>'
 +'@page{size:A4;margin:12mm}*{box-sizing:border-box}html{font:11pt Arial,"Noto Sans Arabic",sans-serif;color:#29231b;background:white}body{margin:0}header{border-bottom:2px solid #9b7852;padding:0 0 10px;margin-bottom:12px;display:flex;justify-content:space-between;gap:12px}h1{font-size:18pt;margin:0 0 5px;color:#5c4025}h2{font-size:12pt;margin:0 0 4px}small{font-size:9pt;color:#685846}.notice{font-weight:bold;color:#7f3018;border:1px solid #b5876b;padding:5px 8px;text-align:center;margin:6px 0 12px;background:#fff3e7}.meta{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px;margin-bottom:10px}.meta div{padding:5px 0;border-bottom:1px solid #ded6ca}.label{font-size:9pt;color:#6b5a45;display:block}.meta strong{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}thead th{background:#efe5d2;color:#45351f;font-size:9pt}.repeat-banner{font-size:8pt;color:#7f3018;background:#fff8f0;text-align:right}td,th{border:1px solid #d6cab9;padding:5px 5px;vertical-align:top}td{overflow-wrap:anywhere}tr{break-inside:avoid;page-break-inside:avoid}.num{text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}.code{font-size:8pt;color:#766651}.items col:nth-child(1){width:7%}.items col:nth-child(2){width:35%}.items col:nth-child(3){width:13%}.items col:nth-child(n+4){width:15%}.totals{width:58%;margin:12px 0 0 auto;break-inside:avoid;page-break-inside:avoid}.totals th{text-align:right;background:#f9f5ed}.totals th span{display:block;font-size:8pt;color:#655c50}.totals td{text-align:left;white-space:nowrap}.grand td,.grand th{font-weight:bold;background:#e9d7b9;color:#372717}.footer{font-size:8pt;color:#685846;margin-top:8px;break-inside:avoid}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body>'
 +'<header><div><h1>NEXT ERP</h1><h2 dir="auto">'+esc(doc.company)+'</h2></div><div><h2>'+TYPES[doc.type]+'</h2><small>'+esc(doc.type)+'</small></div></header>'
 +'<div class="notice">'+notice+'</div><section class="meta">'
 +'<div><span class="label">رقم المستند / Document</span><strong dir="ltr">'+esc(doc.id)+'</strong></div><div><span class="label">التاريخ / Date</span><strong dir="ltr">'+esc(doc.date)+'</strong></div><div><span class="label">الطرف / Party</span><strong dir="auto">'+esc(doc.party)+'</strong></div><div><span class="label">العملة / Currency</span><strong>SAR</strong></div>'+(note?'<div><span class="label">مرجع الفاتورة الأصلية / Original invoice</span><strong dir="ltr">'+esc(doc.original)+'</strong></div>':'')+'</section>'
 +'<table class="items"><colgroup><col><col><col><col><col><col></colgroup><thead><tr><th colspan="6" class="repeat-banner">'+banner+' · <span dir="ltr">'+esc(doc.id)+'</span></th></tr><tr><th>#</th><th>الصنف / Item</th><th>الكمية / Qty</th><th>'+(inclusive?'السعر شامل / Rate incl. VAT':'السعر / Rate')+'</th><th>'+(inclusive?'المبلغ شامل / Amount incl. VAT':'المبلغ / Amount')+'</th><th>الصافي / Net</th></tr></thead><tbody>'+rows+'</tbody></table>'
 +'<table class="totals"><thead><tr><th colspan="2" class="repeat-banner">'+banner+' · <span dir="ltr">'+esc(doc.id)+'</span></th></tr></thead><tbody>'+totals+'</tbody></table><p class="footer">'+footer+'</p></body></html>';
}

// Internal voucher, with the same authorization and integer monetary
// formatting as the posted invoice preview. No fabricated signatures.
export function renderReferencePaymentVoucher(doc,auth){
 check(doc&&auth&&doc.tenant===auth.tenant&&auth.capabilities?.includes('print:preview'),'Print access denied');
 check(doc.currency==='SAR'&&['Pay','Receive'].includes(doc.direction)&&cents(doc.amountMinor)>0,'Invalid payment voucher');
 for(const k of ['company','id','party','invoice'])short(doc[k]);
 check(typeof doc.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(doc.date)&&Number.isFinite(Date.parse(doc.date))&&new Date(doc.date).toISOString().slice(0,10)===doc.date,'Invalid document date');
 const title=doc.direction==='Pay'?'سند صرف / Payment Voucher':'سند قبض / Receipt Voucher';
 const cells=[['رقم السند / Voucher',doc.id],['التاريخ / Date',doc.date],['الطرف / Party',doc.party],['مرجع الفاتورة / Invoice',doc.invoice]];
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(doc.id)+'</title><style>@page{size:A4;margin:12mm}body{font:12pt Arial,sans-serif;color:#29231b;margin:0}header{border-bottom:2px solid #9b7852;display:flex;justify-content:space-between;gap:12px;padding:8px 0}h1{color:#5c4025;font-size:20pt;margin:0}h2{font-size:14pt}section{border:1px solid #d6cab9;padding:12px;margin:12px 0;display:grid;grid-template-columns:1fr 1fr;gap:16px;break-inside:avoid}small{color:#685846;display:block}strong{overflow-wrap:anywhere}.total{background:#efe5d2;font-size:18pt;font-weight:bold;padding:12px;display:flex;justify-content:space-between}.notice{color:#7f3018;font-size:10pt;margin:12px 0}.footer{margin-top:16px;font-size:10pt;color:#685846}</style></head><body><header><div><h1>NEXT ERP</h1><h2>'+esc(doc.company)+'</h2></div><h2>'+title+'</h2></header><p class="notice">مستند داخلي من مساحة العمل / INTERNAL DOCUMENT — NOT A TAX INVOICE</p><section>'+cells.map(([label,value])=>'<div><small>'+label+'</small><strong dir="auto">'+esc(value)+'</strong></div>').join('')+'</section><div class="total"><span>المبلغ / Amount</span><span dir="ltr">SAR '+money(doc.amountMinor)+'</span></div><p class="footer">المبلغ مرتبط بقيد مرحل في النظام. / Amount from the posted payment ledger.</p></body></html>';
}

// Multi-reference vouchers and non-cash reconciliation statements are
// rendered from sealed posting evidence, not current outstanding amounts.
export function renderReferenceAllocationVoucher(doc,auth){
 check(doc&&auth&&doc.tenant===auth.tenant&&auth.capabilities?.includes('print:preview'),'Print access denied');
 check(doc.currency==='SAR'&&['Receive','Pay'].includes(doc.direction)&&['Allocated Payment','Credit Allocation','Credit Refund'].includes(doc.kind)&&cents(doc.amountMinor)>0,'Invalid allocation voucher');
 for(const k of ['company','id','party'])short(doc[k]);
 check(typeof doc.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(doc.date)&&Number.isFinite(Date.parse(doc.date))&&new Date(doc.date).toISOString().slice(0,10)===doc.date,'Invalid document date');
 const credit=doc.kind==='Credit Allocation',refund=doc.kind==='Credit Refund',advance=doc.advanceSource===true;
 if(credit){short(doc.credit);check(doc.account===undefined,'Credit allocation cannot include payment account');}
 else{short(doc.account);check(doc.credit===undefined,'Payment cannot include credit reference');}
 check(Array.isArray(doc.allocations)&&doc.allocations.length>0&&doc.allocations.length<=100,'Invalid allocation rows');
 const refs=new Set();
 for(const r of doc.allocations){short(r.invoice);check(!refs.has(r.invoice)&&r.invoice!==doc.credit&&cents(r.amountMinor)>0,'Invalid allocation row');refs.add(r.invoice);}
 check(sum(doc.allocations.map(r=>r.amountMinor))===doc.amountMinor,'Allocation total mismatch');
 const title=credit?(advance?'تخصيص دفعة مقدمة / Advance Allocation Statement':'تسوية إشعار / Credit Allocation Statement'):refund?(doc.direction==='Pay'?'رد مبلغ للعميل / Customer Refund Voucher':'استرداد مبلغ من المورد / Supplier Refund Receipt'):doc.direction==='Pay'?'سند صرف / Payment Voucher':'سند قبض / Receipt Voucher';
 const description=credit?'تسوية غير نقدية — لا تمثل دفعة أو قيدًا ماليًا جديدًا / NON-CASH ALLOCATION — NO NEW PAYMENT OR GL POSTING':'المبلغ من سند الدفع المرحل / Amount from the posted payment ledger';
 const cells=[['رقم المستند / Document',doc.id],['التاريخ / Date',doc.date],['الطرف / Party',doc.party],credit?[advance?'مرجع الدفعة المقدمة / Advance reference':'مرجع الإشعار / Credit reference',doc.credit]:['الحساب / Account',doc.account]];
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(doc.id)+'</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:11pt Arial,"Noto Sans Arabic",sans-serif;color:#29231b;margin:0}header{border-bottom:2px solid #9b7852;display:flex;justify-content:space-between;gap:12px;padding:8px 0}h1{color:#5c4025;font-size:20pt;margin:0}h2{font-size:14pt}section{border:1px solid #d6cab9;padding:10px;margin:12px 0;display:grid;grid-template-columns:1fr 1fr;gap:12px;break-inside:avoid}small{color:#685846;display:block}strong{overflow-wrap:anywhere}.notice{color:#7f3018;font-size:10pt;margin:12px 0}.footer{margin-top:12px;font-size:10pt;color:#685846;break-inside:avoid}table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}th,td{padding:6px;border:1px solid #d6cab9;overflow-wrap:anywhere}th{background:#efe5d2}tr{break-inside:avoid;page-break-inside:avoid}.amount{text-align:left;white-space:nowrap}.total{margin-top:12px;background:#efe5d2;font-size:15pt;font-weight:bold;padding:10px;display:flex;justify-content:space-between;break-inside:avoid}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><header><div><h1>NEXT ERP</h1><h2 dir="auto">'+esc(doc.company)+'</h2></div><h2>'+title+'</h2></header><p class="notice">مستند داخلي / INTERNAL DOCUMENT — NOT A TAX INVOICE</p><section>'+cells.map(([label,value])=>'<div><small>'+label+'</small><strong dir="auto">'+esc(value)+'</strong></div>').join('')+'</section><table><thead><tr><th colspan="2">مستند داخلي / INTERNAL DOCUMENT · <span dir="ltr">'+esc(doc.id)+'</span></th></tr><tr><th>'+(refund?(advance?'مرجع الإشعار أو الدفعة المقدمة / Credit or advance reference':'مرجع الإشعار / Credit note reference'):'مرجع الفاتورة / Invoice reference')+'</th><th>المبلغ المخصص / Allocated amount</th></tr></thead><tbody>'+doc.allocations.map(r=>'<tr><td dir="ltr">'+esc(r.invoice)+'</td><td dir="ltr" class="amount">SAR '+money(r.amountMinor)+'</td></tr>').join('')+'</tbody></table><div class="total"><span>إجمالي التخصيص / Total allocation</span><span dir="ltr">SAR '+money(doc.amountMinor)+'</span></div><p class="footer">'+description+'</p></body></html>';
}


// Accounting-only advance receipt/disbursement. No fiscal invoice is
// manufactured from the cash receipt; the applicable tax point is separate.
export function renderReferenceAdvanceVoucher(doc,auth){
 check(doc&&auth&&doc.tenant===auth.tenant&&auth.capabilities?.includes('print:preview'),'Print access denied');
 check(doc.currency==='SAR'&&((doc.kind==='Customer Advance'&&doc.direction==='Receive')||(doc.kind==='Supplier Advance'&&doc.direction==='Pay'))&&cents(doc.amountMinor)>0,'Invalid advance voucher');
 for(const k of ['company','id','party','account'])short(doc[k]);
 check(typeof doc.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(doc.date)&&Number.isFinite(Date.parse(doc.date))&&new Date(doc.date).toISOString().slice(0,10)===doc.date,'Invalid document date');
 const title=doc.direction==='Receive'?'سند قبض دفعة مقدمة / Customer Advance Receipt':'سند صرف دفعة مقدمة / Supplier Advance Payment';
 const cells=[['رقم السند / Voucher',doc.id],['التاريخ / Date',doc.date],['الطرف / Party',doc.party],['الحساب / Account',doc.account]];
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+esc(doc.id)+'</title><style>@page{size:A4;margin:12mm}body{font:12pt Arial,sans-serif;color:#29231b;margin:0}header{border-bottom:2px solid #9b7852;display:flex;justify-content:space-between;gap:12px;padding:8px 0}h1{color:#5c4025;font-size:20pt;margin:0}h2{font-size:14pt}section{border:1px solid #d6cab9;padding:12px;margin:12px 0;display:grid;grid-template-columns:1fr 1fr;gap:16px;break-inside:avoid}small{color:#685846;display:block}strong{overflow-wrap:anywhere}.total{background:#efe5d2;font-size:18pt;font-weight:bold;padding:12px;display:flex;justify-content:space-between}.notice{color:#7f3018;font-size:10pt;margin:12px 0}</style></head><body><header><div><h1>NEXT ERP</h1><h2 dir="auto">'+esc(doc.company)+'</h2></div><h2>'+title+'</h2></header><p class="notice">مستند محاسبي داخلي / ACCOUNTING ONLY — NOT A TAX INVOICE</p><section>'+cells.map(([label,value])=>'<div><small>'+label+'</small><strong dir="auto">'+esc(value)+'</strong></div>').join('')+'</section><div class="total"><span>الدفعة المقدمة / Advance amount</span><span dir="ltr">SAR '+money(doc.amountMinor)+'</span></div><p>التخصيص والمقاصة مسجلان بصورة مستقلة / Allocation and settlement are recorded separately.</p></body></html>';
}
