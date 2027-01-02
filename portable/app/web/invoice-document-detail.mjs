import {uiMessage} from './workspace-language.mjs';

// All values are projected from immutable posted invoice records, grouped into
// facts, lines, journal and other data without manufacturing any status.
export function invoiceRecordParts({d,E,btn,table,section,money,allow,go,party}){
 const h=d.invoiceHeader,t=d.printDetails??{},purchase=d.kind==='Purchase Invoice',dates=[...new Set((h.deliverySources??[]).map(r=>r.date))].join(' · ');
 const terms=t.paymentTerms||(t.paymentDays===0?uiMessage('فوري'):Number.isSafeInteger(t.paymentDays)?uiMessage('{0} يوم',t.paymentDays):null);
 const facts=[
  [[uiMessage(purchase?'المورد':'العميل'),party],[uiMessage('العنوان النظامي'),h.legalAddress],[uiMessage('الرقم الضريبي'),h.vat],[uiMessage('عنوان الفوترة'),h.invoiceAddress],[uiMessage('عنوان التسليم'),h.deliveryAddress],[uiMessage('مسؤول الفوترة'),t.attention]],
  [[uiMessage('تاريخ الفاتورة'),d.date],[uiMessage('تاريخ الاستحقاق'),h.dueDate],[uiMessage('شروط السداد'),terms],[uiMessage('تاريخ التسليم'),dates],[uiMessage('تاريخ بدء الخدمة الفعلي'),h.serviceHandover],[uiMessage(purchase?'مرجع المورد':'مرجع أمر شراء العميل'),t.reference],[uiMessage('العملة'),h.currency]]
 ];
 const headers=[uiMessage('الصنف'),...(h.lineAccount?[uiMessage('حساب الإيراد')]:[]),uiMessage('الكمية'),uiMessage('الوحدة'),uiMessage(h.taxInclusive?'سعر الوحدة شامل الضريبة':'سعر الوحدة'),uiMessage('الضريبة'),uiMessage('الصافي قبل الضريبة')];
 const lines=table(headers,d.lines.map((l,i)=>[l.name,...(h.lineAccount?[h.lineAccount]:[]),l.measurement?.hours??l.quantity,l.measurement?'Hr':l.uom,l.measurement?.hourlyRate??l.unitPrice??'—',h.taxRateBps===null?'—':(h.taxRateBps/100)+'%',money(d.calculation.lines[i].netMinor)]));lines.classList.add('invoice-items-table');
 const items=[lines],measured=measuredHours({d,table,section,money});if(measured)items.push(measured);
 if(d.allocatedConsideration)items.push(E('p',uiMessage('الصافي محسوب من القيمة المتفق عليها بعد الخصومات أو فصل الضريبة، حسب الكميات الفعلية المفوترة.'),'field-note'));
 const other=[],conditions=t.conditions||h.linkedConditions;if(conditions)other.push(section(uiMessage(t.conditions?'الشروط والأحكام':'شروط أمر البيع أو الشراء المرتبط'),E('p',conditions)));
 if(h.installments?.length)other.push(section(uiMessage('جدول السداد'),table([uiMessage('تاريخ الاستحقاق'),uiMessage('المبلغ')],h.installments.map(r=>[r.dueDate,money(r.amountMinor)]))));
 if(h.deliverySources?.length)other.push(section(uiMessage('مستندات التسليم الفعلية'),table([uiMessage('المستند'),uiMessage('التاريخ')],h.deliverySources.map(r=>[allow(purchase?'purchases':'sales')?btn(r.id,()=>void go(purchase?'purchases':'sales',r.id)):r.id,r.date]))));
 return {facts,items,other,journal:h.canJournal&&d.gl.length?[table([uiMessage('الحساب'),uiMessage('مدين'),uiMessage('دائن')],d.gl.map(g=>[g.account,money(g.debit),money(g.credit)]))]:[]};
}
// Hours the customer confirmed, with the rate that turned them into an amount.
export function measuredHours({d,table,section,money}){
 return d.lines.some(l=>l.measurement)?section(uiMessage('ساعات العمل الفعلية المعتمدة'),table([uiMessage('الصنف'),uiMessage('من تاريخ'),uiMessage('إلى تاريخ'),uiMessage('إجمالي الساعات'),uiMessage('سعر الساعة'),uiMessage('قبل الضريبة')],d.lines.map((l,i)=>l.measurement?[l.name,l.measurement.from,l.measurement.to,l.measurement.hours,l.measurement.hourlyRate,money(d.calculation.lines[i].netMinor)]:null).filter(Boolean))):null;
}
// Posted state of an invoice as one word, for the register and the page.
export const invoiceState=(r,today)=>r.outstanding==null?null:r.outstanding===0?['مدفوعة','ok']:r.outstanding<0?['رصيد دائن','info']:r.dueDate&&r.dueDate<today?['متأخرة السداد','bad']:r.outstanding<Math.abs(r.totalMinor)?['مدفوعة جزئيًا','warn']:['مرحّلة','info'];
