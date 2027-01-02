import {uiMessage,uiLabel,setUiAttribute} from './workspace-language.mjs';
import {measuredServiceUnit} from './service-usage.mjs';

const decimals=(values)=>{let n=0n;for(const v of values){const [a,b='']=String(v).split('.');n+=BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'));}return String(n/1000000n)+(n%1000000n?'.'+String(n%1000000n).padStart(6,'0').replace(/0+$/,''):'');};
export function orderLineFulfillment(d,line,i,money){
 if(line.warehouse){
  let delivered=0,billed=0;
  for(const e of d.fulfillment??[]){if(e.event==='Credit'){for(const x of e.allocations??[])if(x.orderLineIndex===i)billed-=Number(x.quantity);}else for(const x of e.lines??[])if(x.lineIndex===i){if(e.event==='Bill')billed+=Number(x.quantity);else if(e.event==='Return')delivered-=Number(x.quantity);else if(e.event==='Deliver')delivered+=Number(x.quantity);}}
  return [delivered,billed];
 }
 const lines=(d.progress??[]).flatMap(p=>p.result.lines).filter(x=>x.lineIndex===i);
 if(measuredServiceUnit(line.billingUnit)){
  const actual=decimals(lines.filter(l=>l.measurement).map(l=>l.measurement.hours));
  return ['—',uiMessage('{0} ساعة',actual)];
 }
 if(d.linkedInvoice)return ['—',line.quantity];
 // A progress invoice is an amount, not a quantity/physical delivery.
 return ['—',lines.length?money(lines.reduce((n,l)=>n+l.netMinor,0)):'—'];
}
export function orderDocumentPanel({d,E,add,section,table,money}){
 const c=d.calculation,p=d.orderCustomer,profile=p?.profile??{},terms=d.printDetails??{};
 const legal=[profile.street,profile.building,profile.district,profile.postal,profile.additional,p?.city,profile.region,profile.country].filter(Boolean).join(' · ');
 const meta=E('div',null,'order-document-fields');for(const [label,value] of [
  ['العميل',p?.name??d.party.name],['الاسم النظامي بالعربية',profile.nameAr],['الاسم النظامي بالإنجليزية',profile.nameEn],['الرقم الضريبي',p?.vat],['السجل التجاري',profile.commercialId],['العنوان النظامي',legal],['عنوان الفوترة',terms.invoiceAddress],['عنوان التسليم',terms.deliveryAddress],['مسؤول التواصل لدى العميل',terms.attention||profile.contactPerson],['الهاتف',profile.phone],['البريد الإلكتروني',profile.email],['تاريخ أمر البيع',d.date],['مدة السداد',terms.paymentDays===0?uiMessage('فوري'):terms.paymentDays!=null?uiMessage('{0} يوم',terms.paymentDays):null],['رقم أمر شراء العميل',d.cycle?.customerPO??terms.reference]
 ])if(value||label==='رقم أمر شراء العميل')meta.append(add(E('div'),E('small',uiLabel(label)),E('strong',value||'—')));
 const financialRows=d.lines.map((l,i)=>[l.name,l.quantity,...orderLineFulfillment(d,l,i,money),l.uom,l.unitPrice,d.orderTaxRateBps!=null?(d.orderTaxRateBps/100)+'%':'—',money(c.lines[i].netMinor)]);
 const rows=d.command?.layout?d.command.layout.map(r=>r.kind==='line'?[r.equipment?r.equipment.number+' · '+r.equipment.name:financialRows[r.index][0],...financialRows[r.index].slice(1)]:[E(r.kind==='section'?'strong':'span',r.text,r.kind==='section'?'quote-section-text':'quote-note-text'),'','','','','','','']):financialRows;
 const items=table(['الصنف','الكمية','مسلّم','مفوّتَر','الوحدة','سعر الوحدة','نسبة الضريبة','صافي البند'],rows);
 const totals=table(['الخصم','الصافي','الضريبة',...(c.roundingMinor?['فرق التقريب']:[]),'الإجمالي'],[[money(c.discountMinor),money(c.netMinor),money(c.taxMinor),...(c.roundingMinor?[money(c.roundingMinor)]:[]),money(c.totalMinor)]]);
 const other=E('details',null,'order-document-other');other.append(E('summary',uiMessage('معلومات إضافية')),E('p',uiMessage('العملة: SAR'), 'field-note'),E('p',d.original?uiMessage('تم الإنشاء من عرض السعر {0}',d.original):uiMessage('أمر بيع مباشر'),'field-note'),E('p',uiMessage('سعر الوحدة هو السعر المتفق عليه في المستند؛ لا توجد قائمة أسعار مستقلة مرتبطة به.'),'field-note'));
 return section(uiMessage('بيانات أمر البيع'),meta,E('h4',uiMessage('بنود أمر البيع')),items,E('p',uiMessage('الكميات المسلّمة تخص حركات المخزون الفعلية. بنود الخدمات تعرض المبلغ المفوتر أو ساعات العمل الموثقة، لا كميات افتراضية.'),'field-note'),totals,other);
}
