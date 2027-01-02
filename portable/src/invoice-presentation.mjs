// Amounts enter as integer halalas. No floating point exchange or tax calculation.
const en=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
function english(n){
 if(n<20)return en[n];
 if(n<100)return tens[Math.floor(n/10)]+(n%10?'-'+en[n%10]:'');
 return en[Math.floor(n/100)]+' hundred'+(n%100?' and '+english(n%100):'');
}
const ar=['صفر','واحد','اثنان','ثلاثة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','عشرة'];
const fem=['صفر','واحدة','اثنتان','ثلاث','أربع','خمس','ست','سبع','ثمان','تسع','عشر'];
const hundreds=['','مائة','مائتان','ثلاثمائة','أربعمائة','خمسمائة','ستمائة','سبعمائة','ثمانمائة','تسعمائة'];
const decades=['','','عشرون','ثلاثون','أربعون','خمسون','ستون','سبعون','ثمانون','تسعون'];
function arabic(n,f=false){
 const u=f?fem:ar;
 if(n<=10)return u[n];
 if(n===11)return f?'إحدى عشرة':'أحد عشر';
 if(n===12)return f?'اثنتا عشرة':'اثنا عشر';
 if(n<20)return u[n%10]+(f?' عشرة':' عشر');
 if(n<100)return (n%10?(f&&n%10===1?'إحدى':u[n%10])+' و':'')+decades[Math.floor(n/10)];
 return hundreds[Math.floor(n/100)]+(n%100?' و'+arabic(n%100,f):'');
}
const scales=[null,['thousand','ألف','ألفان','آلاف'],['million','مليون','مليونان','ملايين'],['billion','مليار','ملياران','مليارات'],['trillion','تريليون','تريليونان','تريليونات']];
function group(n,k){
 const [,one,two,many]=scales[k];
 if(n===1)return one;
 if(n===2)return two;
 if(n%100===1||n%100===2)return arabic(n-n%100)+' و'+group(n%100,k);
 return (n===200?'مائتا':arabic(n))+' '+(n%100>=3&&n%100<=10?many:n%100>10&&k!==1?one+'ًا':one);
}
function currency(n,f){
 const [one,two,many]=f?['هللة','هللتان','هللات']:['ريال','ريالان','ريالات'];
 const a=[],e=[];
 for(let i=0,v=n;v;v=Math.floor(v/1000),i++){
  const part=v%1000;if(!part)continue;
  e.unshift(english(part)+(i?' '+scales[i][0]:''));
  if(i)a.unshift(group(part,i));
 }
 const rest=n%1000;
 if(rest%100===1||rest%100===2){
  if(rest>=100)a.push(arabic(rest-rest%100));
  a.push(rest%100===1?one+' '+arabic(1,f):two);
 }else if(rest||!n)a.push((rest===200?'مائتا':arabic(rest,f))+' '+(rest%100>=3&&rest%100<=10?many:rest%100>10&&!f?'ريالًا':one));
 else a[a.length-1]=a.at(-1).replace(/(ألف|مليون|مليار|تريليون)ان$/,'$1ا')+' '+one;
 return {ar:a.join(' و'),en:(e.join(' ')||'zero')+' '+(f?'halala':'riyal')};
}
export function amountWords(minor){
 if(!Number.isSafeInteger(minor)||minor<0)throw Error('Invalid invoice total');
 const r=currency(Math.floor(minor/100),false),h=minor%100?currency(minor%100,true):null;
 return {ar:r.ar+(h?' و'+h.ar:'')+' فقط',en:(r.en+(h?' and '+h.en:'')).toUpperCase()};
}
// Allocate the posted VAT total cumulatively so every displayed halala reconciles.
export function invoiceTaxes(doc){
 if(doc.lines.every(l=>Number.isSafeInteger(l.taxMinor))&&doc.lines.reduce((a,l)=>a+l.taxMinor,0)===doc.taxMinor)return doc.lines.map(l=>l.taxMinor);
 if(doc.taxInclusive&&!doc.roundingMinor)return doc.lines.map(l=>l.amountMinor-l.netMinor);
 let running=0n,previous=0n;
 const net=BigInt(doc.netMinor),tax=BigInt(doc.taxMinor);
 return doc.lines.map(l=>{
  running+=BigInt(l.netMinor);
  const total=net?(running*tax+net/2n)/net:0n;
  const share=total-previous;previous=total;return Number(share);
 });
}
export function invoiceItems(doc,esc,money,units){
 const taxes=invoiceTaxes(doc),rate=Number.isSafeInteger(doc.taxRateBps)?(doc.taxRateBps/100)+'%':'—';
 const rows=doc.lines.map((l,i)=>{
  const desc='<strong dir="auto">'+esc(l.name)+'</strong> <bdi class="code">'+esc(l.code)+'</bdi>'+(l.measurementPeriod?'<br><bdi>'+esc(l.measurementPeriod)+'</bdi>':'');
  const price=l.unitRateText?esc(l.unitRateText):money(l.unitMinor);
  return '<tr><td>'+(i+1)+'</td><td>'+desc+'</td><td><bdi>'+esc(l.qty)+'</bdi><br><small>'+esc(units[l.uom]??l.uom)+'</small></td>'+
   [price,rate,money(taxes[i]),money(l.netMinor),money(l.netMinor+taxes[i])].map(v=>'<td dir="ltr">'+v+'</td>').join('')+'</tr>';
 }).join('');
 const headings=[['الرقم','#'],['الوصف','Description'],['الكمية','Qty'],doc.taxInclusive?['سعر شامل','Incl. VAT']:doc.allocatedConsideration?['متوسط الصافي','Avg. net']:['سعر الوحدة','Unit price'],['الضريبة','VAT %'],['مبلغ الضريبة','VAT amount'],['قبل الضريبة','Excl. VAT'],['شامل الضريبة','Incl. VAT']];
 return '<table class="items commercial-unit-items invoice-items"><colgroup>'+[5,27,10,12,8,12,13,13].map(w=>'<col style="width:'+w+'%">').join('')+'</colgroup><thead><tr><th colspan="8" class="repeat-banner">'+esc(doc.type)+' · <bdi>'+esc(doc.id)+'</bdi> · SAR</th></tr><tr>'+headings.map(([a,e])=>'<th>'+a+'<br><bdi>'+e+'</bdi></th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
}
export function invoiceEnd(doc,totals,esc){
 const p=doc.commercial.profile,w=amountWords(doc.totalMinor),sale=doc.type==='Sales Invoice';
 const bank=[['اسم الحساب','Account name',p.bankAccountName],['رقم الحساب','Account number',p.bankAccountNumber],['البنك','Bank name',p.bankName],['الآيبان','IBAN',p.iban]].filter(r=>r[2]);
 return '<section class="invoice-summary"><div class="in-words"><b>إجمالي المبلغ بالحروف</b><div>'+w.ar+'</div><div dir="ltr"><b>Total amount in words</b><br>'+w.en+'</div></div>'+totals+'</section>'+
 (sale&&bank.length?'<section class="invoice-bank">'+bank.map(([a,e,v])=>'<div><small>'+a+' / '+e+'</small><strong dir="auto">'+esc(v)+'</strong></div>').join('')+'</section>':'')+
 (sale&&[p.invoiceNoteAr,p.invoiceNoteEn].some(Boolean)?'<section class="invoice-notes">'+[p.invoiceNoteAr,p.invoiceNoteEn].map((v,i)=>v?'<div dir="'+(i?'ltr':'rtl')+'">'+esc(v).replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'<bdi dir="ltr">$&</bdi>')+'</div>':'').join('')+'</section>':'');
}
export const invoiceStyle='<style>.invoice-summary,.invoice-notes,.invoice-bank{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:5px 0;break-inside:avoid;font-size:8.4pt;line-height:1.35;overflow-wrap:anywhere}.invoice-summary .totals{margin:0;width:100%}.invoice-summary .totals th{width:65%}.in-words,.invoice-bank,.invoice-notes{border:1px solid #ded2c3;padding:5px}.in-words div[dir=ltr]{margin-top:4px;font-size:8pt}.invoice-bank{grid-template-columns:1fr 1fr 1fr 1.65fr;background:#faf9f7}.invoice-bank strong,.invoice-bank small{display:block}.invoice-bank>div:only-child{grid-column:1/-1}.invoice-bank>div{min-width:0}.invoice-bank>div:last-child:not(:first-child){grid-column-end:-1}.invoice-notes div{white-space:pre-wrap}.invoice-notes div:only-child{grid-column:1/-1}.invoice-items td,.invoice-items th{font-size:8.2pt;text-align:center;vertical-align:middle;padding:4px 2px;white-space:normal;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.invoice-items td:nth-child(2){text-align:start}.invoice-items .code{font-size:7pt;display:inline-block!important;max-width:95%;overflow-wrap:anywhere}.invoice-items .repeat-banner{text-align:start}.party-box,.doc-meta,.party-box strong,.footer{overflow-wrap:anywhere}.invoice-items thead{display:table-header-group}.invoice-items tbody tr:last-child{break-after:avoid}.invoice-items{break-after:avoid}.invoice-items td bdi,.invoice-items th bdi{direction:ltr}.invoice-summary .grand td{white-space:normal}</style>';
