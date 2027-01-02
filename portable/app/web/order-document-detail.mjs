import {uiMessage,uiLabel} from './workspace-language.mjs';
import {measuredServiceUnit} from './service-usage.mjs';
import {SALES_ACTIVITIES,activityFields,SALES_BILLING_LABELS,salesActivityType} from './sales-activity.mjs';
import {ROLE_POLICY,DOCUMENT_TERMS} from './commercial-roles.mjs';

const decimals=(values)=>{let n=0n;for(const v of values){const [a,b='']=String(v).split('.');n+=BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'));}return String(n/1000000n)+(n%1000000n?'.'+String(n%1000000n).padStart(6,'0').replace(/0+$/,''):'');};
export function orderLineFulfillment(d,line,i,money){
 if(line.warehouse){
  let delivered=0,billed=0;
  for(const e of d.fulfillment??[]){if(e.event==='Credit'){for(const x of e.allocations??[])if(x.orderLineIndex===i)billed-=Number(x.quantity);}else for(const x of e.lines??[])if(x.lineIndex===i){if(e.event==='Bill')billed+=Number(x.quantity);else if(e.event==='Return')delivered-=Number(x.quantity);else if(['Deliver','Receive'].includes(e.event))delivered+=Number(x.quantity);}}
  return d.linkedInvoice?[line.quantity,line.quantity]:[delivered,billed];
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
// Lines of a quotation or an order, in the order the document was written.
export function orderLines({d,E,table,money}){
 const c=d.calculation,quote=d.kind==='Quotation',purchase=d.kind==='Purchase Order',stock=d.lines.some(l=>l.warehouse),done=quote?0:stock?2:1;
 const cells=d.lines.map((l,i)=>[l.name,l.quantity,...(quote?[]:stock?orderLineFulfillment(d,l,i,money):[orderLineFulfillment(d,l,i,money)[1]]),l.uom,l.unitPrice,money(c.lines[i].netMinor)]);
 const headers=[uiMessage('الصنف'),uiMessage('الكمية'),...(quote?[]:[...(stock?[uiMessage(purchase?'مستلم':'مسلّم')]:[]),uiMessage('مفوّتَر')]),uiMessage('الوحدة'),uiMessage('سعر الوحدة'),uiMessage('صافي البند')];
 const rows=d.command?.layout?d.command.layout.map(r=>r.kind==='line'?[r.equipment?r.equipment.number+' · '+r.equipment.name:cells[r.index][0],...cells[r.index].slice(1)]:[E(r.kind==='section'?'strong':'span',r.text,r.kind==='section'?'quote-section-text':'quote-note-text'),...Array(4+done).fill('')]):cells;
 const view=table(headers,rows);view.classList.add('invoice-items-table');return view;
}
export function orderFacts({d,party}){
 const quote=d.kind==='Quotation',purchase=d.kind==='Purchase Order',p=d.orderCustomer,profile=p?.profile??{},terms=d.printDetails??{},activity=d.command?.activity,type=salesActivityType(activity);
 const address=[profile.street,profile.building,profile.district,profile.postal,p?.city,profile.region,profile.country].filter(Boolean).join(' · ');
 const pay=terms.paymentDays===0?uiMessage('فوري'):terms.paymentDays!=null?uiMessage('{0} يوم',terms.paymentDays):terms.paymentTerms;
 return [
  [[uiMessage(purchase?'المورد':'العميل'),party],[uiMessage('العنوان النظامي'),address],[uiMessage('الرقم الضريبي'),p?.vat],[uiMessage('مسؤول التواصل لدى العميل'),terms.attention||profile.contactPerson]],
  [[uiMessage(quote?'تاريخ العرض':purchase?'تاريخ طلب الشراء':'تاريخ أمر البيع'),d.date],[uiMessage('صالح حتى'),quote?terms.validUntil:null],[uiMessage('شروط السداد'),pay],[uiMessage(purchase?'المرجع':'رقم أمر شراء العميل'),d.cycle?.customerPO??terms.reference],...(type?[[uiMessage('نوع النشاط'),uiMessage(SALES_ACTIVITIES[type].ar)],...(activityFields[type]??[]).map(([key,ar])=>[uiMessage(ar),key==='billing'?uiLabel(SALES_BILLING_LABELS[activity[key]]?.[0]):activity[key]])]:[])]
 ];
}
export function orderTerms({d,E,add}){
 const terms=d.printDetails??d.command?.printDetails;if(!terms)return [];
 const labels=(terms.rolePolicy===ROLE_POLICY?DOCUMENT_TERMS[d.kind]:null)??{intro:'المقدمة',paymentTerms:'شروط السداد',deliveryTerms:'شروط التسليم',conditions:'الشروط والأحكام'},list=E('div',null,'document-term-list');
 for(const [k,l] of Object.entries(labels))if(!['validUntil','paymentDays','attention','reference'].includes(k)&&terms[k]!==undefined&&terms[k]!==null&&terms[k]!=='')list.append(add(E('div'),E('small',uiLabel(l)),E('p',terms[k])));
 return list.children.length?[list]:[];
}
