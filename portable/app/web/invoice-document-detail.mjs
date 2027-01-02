import {uiMessage,uiLabel,setUiAttribute} from './workspace-language.mjs';

// All values are projected from immutable posted invoice records. The UI
// groups the real financial items and related delivery/terms without
// manufacturing draft, approval, or delivery statuses.
export function renderInvoiceRecord({d,panel,E,add,btn,table,section,money,allow,go}){
 const h=d.invoiceHeader,t=d.printDetails??{},purchase=d.kind==='Purchase Invoice';
 const dates=[...new Set((h.deliverySources??[]).map(r=>r.date))],dateText=dates.join(' · ');
 const facts=E('div',null,'document-context-fields invoice-details-head');
 const values=[[purchase?'المورد':'العميل',d.party.name],['العنوان النظامي',h.legalAddress],['الرقم الضريبي',h.vat],['عنوان الفوترة',h.invoiceAddress],['عنوان التسليم',h.deliveryAddress],['تاريخ الفاتورة',d.date],['تاريخ التسليم',dateText],['تاريخ بدء الخدمة الفعلي',h.serviceHandover],['العملة',h.currency],[purchase?'مرجع المورد':'مرجع أمر شراء العميل',t.reference],['مسؤول الفوترة',t.attention],['شروط السداد',t.paymentTerms||(t.paymentDays===0?uiMessage('فوري'):Number.isSafeInteger(t.paymentDays)?uiMessage('{0} يوم',t.paymentDays):null)]];
 for(const [label,value] of values)if(value!==undefined&&value!==null&&value!=='')facts.append(add(E('div'),E('small',uiLabel(label)),E('strong',value)));
 panel.append(facts);
 const tabs=E('div',null,'actions invoice-detail-tabs');setUiAttribute(tabs,'aria-label',uiMessage('أقسام الفاتورة'));const content=E('div',null,'invoice-detail-content');panel.append(tabs,content);
 const options=[['بنود الفاتورة',()=>{
  const headers=[uiMessage('الصنف'),...(h.lineAccount?[uiMessage('حساب الإيراد')]:[]),uiMessage('الكمية'),uiMessage('الوحدة'),uiMessage(h.taxInclusive?'سعر الوحدة شامل الضريبة':'سعر الوحدة'),uiMessage('الضريبة'),uiMessage('الصافي قبل الضريبة')];
  const rows=d.lines.map((l,i)=>[l.name,...(h.lineAccount?[h.lineAccount]:[]),l.measurement?.hours??l.quantity,l.measurement?'Hr':l.uom,l.measurement?.hourlyRate??l.unitPrice??'—',h.taxRateBps===null?'—':(h.taxRateBps/100)+'%',money(d.calculation.lines[i].netMinor)]);
  const lineTable=table(headers,rows);lineTable.classList.add('invoice-items-table');const list=[lineTable];
  if(d.lines.some(l=>l.measurement))list.push(section(uiMessage('ساعات العمل الفعلية المعتمدة'),table([uiMessage('الصنف'),uiMessage('من تاريخ'),uiMessage('إلى تاريخ'),uiMessage('إجمالي الساعات'),uiMessage('سعر الساعة'),uiMessage('قبل الضريبة')],d.lines.map((l,i)=>l.measurement?[l.name,l.measurement.from,l.measurement.to,l.measurement.hours,l.measurement.hourlyRate,money(d.calculation.lines[i].netMinor)]:null).filter(Boolean))));
  if(d.allocatedConsideration)list.push(E('p',uiMessage('الصافي محسوب من القيمة المتفق عليها بعد الخصومات أو فصل الضريبة، حسب الكميات الفعلية المفوترة.'),'field-note'));
  return list;
 }]];
 if(h.canJournal&&d.gl.length)options.push(['عناصر القيد المحاسبي',()=>[table([uiMessage('الحساب'),uiMessage('مدين'),uiMessage('دائن')],d.gl.map(g=>[g.account,money(g.debit),money(g.credit)]))]]);
 options.push(['معلومات أخرى',()=>{
  const nodes=[],conditions=t.conditions||h.linkedConditions;if(conditions)nodes.push(section(uiMessage(t.conditions?'الشروط والأحكام':'شروط أمر البيع أو الشراء المرتبط'),E('p',conditions)));
  if(h.installments?.length)nodes.push(section(uiMessage('جدول السداد'),table([uiMessage('تاريخ الاستحقاق'),uiMessage('المبلغ')],h.installments.map(r=>[r.dueDate,money(r.amountMinor)]))));
  if(h.deliverySources?.length)nodes.push(section(uiMessage('مستندات التسليم الفعلية'),table([uiMessage('المستند'),uiMessage('التاريخ')],h.deliverySources.map(r=>[allow(purchase?'purchases':'sales')?btn(r.id,()=>void go(purchase?'purchases':'sales',r.id)):r.id,r.date]))));
  if(h.serviceHandover)nodes.push(section(uiMessage('تاريخ بدء الخدمة الفعلي'),E('strong',h.serviceHandover)));
  if(h.created)nodes.push(section(uiMessage('بيانات الترحيل'),E('p',new Date(Date.parse(h.created)+3*3600000).toISOString().slice(0,16).replace('T',' ')+' · '+h.actor)));
  return nodes.length?nodes:[E('p',uiMessage('لا توجد بيانات إضافية مسجلة.'),'field-note')];
 }]);
 const buttons=options.map(([label],i)=>btn(uiMessage(label),()=>show(i),i===0));tabs.append(...buttons);
 function show(i){buttons.forEach((b,k)=>{b.classList.toggle('primary',k===i);b.setAttribute('aria-pressed',String(k===i));});content.replaceChildren(...options[i][1]());}
 show(0);
}
