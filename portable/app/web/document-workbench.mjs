import {uiMessage,uiLabel,uiTextNode,setUiText,setUiAttribute,setUiProperty,uiOption,translate,setUiLanguage,switchLanguageNodes,markLanguageText} from './workspace-language.mjs';
// Document workspace uses server-authorized workflow records and exact print
// rendering in a sandboxed same-origin frame. No client-calculated totals.
import {commercialRecordRoute} from './workspace-navigation.mjs';
import {ROLE_POLICY,DOCUMENT_TERMS} from './commercial-roles.mjs';
import {activityDocumentStages,salesActivityType,SALES_ACTIVITIES,activityFields,SALES_BILLING_LABELS} from './sales-activity.mjs';
const eventLabels={'trade.service-handover':'تسليم الخدمة','trade.service-return':'إرجاع الخدمة','trade.service-close':'إغلاق أمر البيع','trade.service-nocharge':'إقرار فترة دون فوترة','order.cost.assign':'ربط تكلفة فعلية','order.cost.release':'إلغاء ربط تكلفة','trade.create':'إنشاء المستند التجاري','trade.revise':'تعديل عرض السعر','trade.cancel':'إلغاء عرض السعر','trade.delete':'حذف عرض السعر','trade.invoice':'تحويل إلى فاتورة','invoice.post':'ترحيل الفاتورة','fulfillment.post':'تنفيذ حركة المستودع','fulfillment.bill':'فوترة التنفيذ','fulfillment.credit':'إلغاء فوترة','fulfillment.return':'مرتجع التنفيذ','progress.post':'ترحيل مستخلص','price-note.post':'ترحيل إشعار مالي','return.post':'ترحيل مرتجع','receipt.post':'ترحيل سند قبض','supplier.payment':'ترحيل سند صرف','payment.allocate':'ترحيل دفعة موزعة','credit.allocate':'تسوية رصيد دائن','credit.refund':'استرداد رصيد','payment.reverse':'تصحيح سند'};
export function mountDocumentWorkbench({root,d,panel,E,add,btn,section,table,money,kind,allow,operation,go,previewId,onPreview,back}){
 const activity=d.command?.activity??d.activity,activityType=salesActivityType(activity);const graph=d.workflow??{records:[],history:[],limited:false},current=graph.records.find(r=>r.id===d.id)??{id:d.id,number:d.number,quoteState:d.quoteState,kind:d.kind,date:d.date,party:d.party?.name,totalMinor:d.calculation?.totalMinor};
 const records=graph.records.length?graph.records:[current],selected=records.find(r=>r.id===previewId)??current;
 const wrap=E('div',null,'document-workbench');wrap.dataset.documentId=d.id;
 const header=E('div',null,'document-context');header.append(add(E('div'),E('span',uiMessage("مساحة المستند"),'document-eyebrow'),E('strong',d.number??d.id,'document-context-id')),E('span',uiLabel(kind[d.kind])??d.kind,'pill'));if(activityType)header.append(E('span',uiMessage(SALES_ACTIVITIES[activityType].ar),'pill activity-context-pill'));if(d.invoiceHeader){header.append(E('span',uiMessage('مرحل'),'pill invoice-posted'));const status=d.invoiceHeader.paymentStatus;if(status)header.append(E('span',status==='Settled'?uiMessage('مسدد'):status==='Partial'?uiMessage('مدفوع جزئيًا'):uiMessage('غير مسدد'),'pill invoice-payment-status'));}if(d.kind==='Sales Order')header.append(E('span',uiLabel(d.serviceLifecycle?.closed?'أمر بيع مقفل':d.serviceLifecycle?.returned?'تم إرجاع المعدة':d.serviceLifecycle?.handover?'قيد العمل':d.serviceLifecycle?'بانتظار التسليم':d.billingComplete||d.linkedInvoice?'مكتملة الفوترة':d.fulfillment?.length||d.progress?.length?'تنفيذ جزئي':'بانتظار التنفيذ'),'pill'));if(back)header.append(btn(uiMessage("المستند السابق"),back));if(d.recordPosition){const n=d.recordPosition,nav=E('div',null,'record-position');const prev=btn('‹',()=>void go(commercialRecordRoute(d.kind),n.previous,{adjacent:true})),next=btn('›',()=>void go(commercialRecordRoute(d.kind),n.next,{adjacent:true}));prev.disabled=!n.previous;next.disabled=!n.next;setUiAttribute(prev,'aria-label',uiMessage('السجل السابق في النتائج'));setUiAttribute(next,'aria-label',uiMessage('السجل التالي في النتائج'));nav.append(prev,E('bdi',n.position+' / '+n.total),next);header.append(nav);}

 panel.before(wrap);
 const purchase=d.kind.startsWith('Purchase'),stages=activityDocumentStages(activity,purchase)??(purchase?[['أمر الشراء',['Purchase Order']],['الاستلام',['Purchase Receipt']],['الفوترة',['Purchase Invoice']],['التصحيح',['Purchase Credit Note','Purchase Debit Note','Purchase Return','Purchase Receipt Return']],['السداد',['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal','Supplier Advance']]]:[['عرض السعر',['Quotation']],['أمر البيع',['Sales Order']],['التسليم',['Delivery Note']],['الفوترة',['Sales Invoice']],['التصحيح',['Sales Credit Note','Sales Debit Note','Sales Return','Delivery Return']],['التحصيل',['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal','Customer Advance']]]);
 const workflowBar=E('div',null,'document-progress');setUiAttribute(workflowBar,'aria-label',uiMessage("مسار المستند المرتبط"));
 for(const [label,kinds] of stages){const matches=records.filter(r=>kinds.includes(r.kind)),found=matches.find(r=>r.id===d.id)??matches[0];const step=E('button',null,'document-progress-step');step.type='button';const event=({RentalHandover:'trade.service-handover',RentalReturn:'trade.service-return',RentalClose:'trade.service-close'})[kinds[0]],observed=event&&graph.history.some(h=>h.action===event);step.append(E('strong',uiLabel(label)),E('small',observed?uiMessage('مسجل فعليًا'):matches.length?uiMessage("{0} مستند",matches.length):uiMessage("غير مرتبط")));if(found){step.dataset.previewRecord=found.id;step.onclick=()=>selectRecord(found);}else{step.disabled=true;}workflowBar.append(step);}
 const terms=d.printDetails??d.command?.printDetails,summary=E('div',null,'document-context-fields');
 const roleLabels=terms?.rolePolicy===ROLE_POLICY?DOCUMENT_TERMS[d.kind]:null;
 for(const [k,v] of [[purchase?'المورد':'العميل',d.party?.name],['التاريخ',d.date],[roleLabels?.attention??'عناية',terms?.attention],[roleLabels?.paymentDays??'مدة السداد',terms?.paymentDays===0?uiMessage('فوري'):terms?.paymentDays!=null?uiMessage('{0} يوم',terms.paymentDays):null],[roleLabels?.reference??'المرجع',terms?.reference],['الإجمالي',d.calculation?money(d.calculation.totalMinor):null],['المتبقي',d.outstanding===undefined||d.outstanding===null?null:money(d.outstanding)]])if(v!==null&&v!==undefined&&v!=='')summary.append(add(E('div'),E('small',uiLabel(k)),E('strong',v)));


 const grid=E('div',null,'document-split'),body=E('div',null,'document-center');body.append(header,workflowBar);if(summary.children.length&&!d.invoiceHeader)body.append(summary);if(activityType){const facts=E('div',null,'document-context-fields activity-document-fields');for(const [key,ar] of activityFields[activityType]??[]){const value=key==='billing'?uiLabel(SALES_BILLING_LABELS[activity[key]]?.[0]):activity[key];if(value)facts.append(add(E('div'),E('small',uiMessage(ar)),E('strong',value)));}if(facts.children.length)body.append(facts);}body.append(panel);grid.append(body);
 if(terms){
  const labels=roleLabels??{validUntil:'صالح حتى',paymentDays:'مدة السداد (أيام)',attention:'عناية',reference:'المرجع',intro:'المقدمة',paymentTerms:'شروط السداد',deliveryTerms:'شروط التسليم',conditions:'الشروط والأحكام'};
  const list=E('div',null,'document-term-list');for(const [k,l] of Object.entries(labels))if(terms[k]!==undefined&&terms[k]!==null&&terms[k]!=='')list.append(add(E('div'),E('small',uiLabel(l)),E('p',terms[k])));
  if(list.children.length){const details=E('details',null,'document-term-summary card');details.append(E('summary',(roleLabels?(d.kind==='Purchase Order'?uiMessage("بيانات طلب الشراء"):(d.kind==='Purchase Invoice'?uiMessage("بيانات فاتورة المورد الفعلية"):(d.kind==='Quotation'?uiMessage("بيانات وشروط عرض السعر"):uiMessage("البيانات والشروط المتفق عليها")))):uiMessage("البيانات التجارية والشروط"))),list);body.append(details);}
 }
 const side=E('aside',null,'document-preview-card card');setUiAttribute(side,'aria-label',uiMessage("معاينة المستند"));
 const previewHead=E('div',null,'document-preview-head'),previewTitle=E('strong',uiMessage("معاينة المستند")),previewName=E('span',null,'document-preview-name'),frameArea=E('div',null,'document-preview-area'),toolbar=E('div',null,'document-preview-toolbar');
 previewHead.append(previewTitle,previewName);side.append(previewHead,toolbar,frameArea);grid.append(side);wrap.append(grid);
 let shown=selected,zoom=100,expanded=false;
 const setZoom=value=>{zoom=Math.max(75,Math.min(150,value));const iframe=frameArea.querySelector('iframe');if(iframe){iframe.style.width='100%';iframe.style.minWidth='0';iframe.style.transform='scale('+zoom/100+')';}frameArea.dataset.zoom=String(zoom);const label=toolbar.querySelector('.preview-zoom-label');if(label)setUiText(label,zoom+'%');};
 const setExpanded=value=>{expanded=value;side.classList.toggle('preview-expanded',value);setUiAttribute(side,'aria-label',(value?uiMessage("المعاينة الموسعة للمستند"):uiMessage("معاينة المستند")));const b=toolbar.querySelector('.preview-expand-button');if(b)setUiText(b,(value?uiMessage("إغلاق التوسيع"):uiMessage("توسيع")));};
 side.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){setExpanded(false);toolbar.querySelector('.preview-expand-button')?.focus();}});
 const sideMode=d.kind.startsWith('Purchase')?'purchases':'sales';
 function canOpen(r){const target=commercialRecordRoute(r.kind);return !!(target&&allow(target)||r.payment&&allow('payments')&&operation('state'));}
 function openRecord(r){const target=commercialRecordRoute(r.kind),from={view:commercialRecordRoute(d.kind),id:d.id};if(target&&allow(target))return go(target,r.id,{relatedFrom:from});if(r.payment&&allow('payments')&&operation('state'))return go('payments',r.id,{tab:'history',side:sideMode==='purchases'?'Supplier':'Customer',query:r.id,from:r.date,to:r.date,page:1,commercialMode:sideMode,relatedFrom:from});}

 function selectRecord(r,focus=true){
  shown=r;onPreview(r.id);setUiText(previewName,r.number??r.id);toolbar.replaceChildren();frameArea.replaceChildren();
  if(operation('print')&&r.quoteState!=='Cancelled'){
   const iframe=E('iframe');setUiProperty(iframe,"title",uiMessage("معاينة {0}",r.id));iframe.setAttribute('sandbox','');iframe.src='/api/commercial-preview/'+encodeURIComponent(r.id);iframe.loading='eager';frameArea.append(iframe);
   const zoomLabel=E('span','100%','preview-zoom-label'),expand=btn((expanded?uiMessage("إغلاق التوسيع"):uiMessage("توسيع")),()=>setExpanded(!expanded));expand.classList.add('preview-expand-button');
   toolbar.append(btn('−',()=>setZoom(zoom-25)),zoomLabel,btn('+',()=>setZoom(zoom+25)),btn(uiMessage("ملاءمة"),()=>setZoom(100)),expand);
   toolbar.append(btn(uiMessage("فتح والطباعة"),()=>window.open('/api/print/'+encodeURIComponent(r.id),'_blank','noopener')));
  }else frameArea.append(E('p',uiMessage("المعاينة الطباعية غير متاحة وفق صلاحيات الحساب.")));
  if(operation('print'))setZoom(zoom);
  if(r.id!==d.id&&canOpen(r))toolbar.append(btn(uiMessage("فتح بيانات المستند"),()=>void openRecord(r),true));
  if(r.id!==d.id)toolbar.append(btn(uiMessage("معاينة المستند الحالي"),()=>selectRecord(current)));
  if(focus){const bounds=side.getBoundingClientRect();if(bounds.top<75||bounds.top>innerHeight-180)side.scrollIntoView({block:'start',behavior:'smooth'});}
  for(const b of wrap.querySelectorAll('[data-preview-record]')){const active=b.dataset.previewRecord===shown.id;b.setAttribute('aria-pressed',String(active));b.classList.toggle('active',active);}
 }
 // The linked workflow is below the document, not a navigation away. Each
 // row opens that record's preview in this same document workspace.
 const related=section(uiMessage("المستندات المرتبطة"),E('p',uiMessage("اختر أي مستند لمعاينته هنا دون مغادرة المستند الحالي."),'field-note'));
 related.classList.add('document-related');
 const filter=E('input',null,'workspace-input document-related-filter');filter.type='search';setUiProperty(filter,"placeholder",uiMessage("بحث في المستندات المرتبطة"));setUiAttribute(filter,'aria-label',filter.placeholder);
 const listArea=E('div'),paging=E('div',null,'pagination document-related-pagination');let page=1;
 function renderRows(){
  const q=filter.value.trim().toLowerCase(),matching=records.filter(r=>[r.number??r.id,translate(uiLabel(kind[r.kind])??r.kind),r.party].join(' ').toLowerCase().includes(q)),pages=Math.max(1,Math.ceil(matching.length/8));page=Math.min(page,pages);
  const rows=table([uiMessage("المستند"),uiMessage("النوع"),uiMessage("التاريخ"),uiMessage("الإجمالي"),''],matching.slice((page-1)*8,page*8).map(r=>{const action=btn(r.number??r.id,()=>selectRecord(r));action.dataset.previewRecord=r.id;action.className='document-reference';action.setAttribute('aria-pressed',String(shown.id===r.id));action.classList.toggle('active',shown.id===r.id);
   const controls=E('div',null,'actions document-linked-actions');controls.append(btn(uiMessage("معاينة"),()=>selectRecord(r)));if(r.id!==d.id&&canOpen(r))controls.append(btn(uiMessage("فتح"),()=>void openRecord(r)));
   return [action,uiLabel(kind[r.kind])??r.kind,r.date,money(r.totalMinor),controls];}));
  listArea.replaceChildren(rows);paging.replaceChildren(btn(uiMessage("السابق · المرتبطات"),()=>{page--;renderRows();}),E('small',uiMessage("{0} مستند · {1} / {2}",matching.length,page,pages)),btn(uiMessage("التالي · المرتبطات"),()=>{page++;renderRows();}));paging.firstChild.disabled=page===1;paging.lastChild.disabled=page===pages;paging.hidden=pages===1;
 }
 filter.oninput=()=>{page=1;renderRows();};related.append(filter,listArea,paging);renderRows();if(graph.limited)related.append(E('p',uiMessage("تم عرض أول 500 سجل؛ استخدم مركز المستندات لعرض السجلات الإضافية."),'field-note'));
 const history=section(uiMessage("سجل المستند"),E('p',uiMessage("سجل العمليات الفعلية للمستندات المرتبطة بحسب وقت التسجيل."),'field-note'));
 history.classList.add('document-history');
 if(graph.history.length){const list=E('ol',null,'document-timeline'),events=d.invoiceHeader?[...graph.history].sort((a,b)=>a.seq-b.seq):graph.history;let day='';for(const e of events){const li=E('li'),local=d.invoiceHeader?new Date(Date.parse(e.created)+10800000).toISOString():e.created;if(d.invoiceHeader&&local.slice(0,10)!==day){day=local.slice(0,10);list.append(E('li',day,'document-timeline-day'));}const fromOrder=d.invoiceHeader&&d.commercialReference&&e.entity===d.id&&['invoice.post','trade.invoice','fulfillment.bill','progress.post'].includes(e.action);const label=fromOrder?uiMessage(d.kind==='Purchase Invoice'?'ترحيل الفاتورة من أمر الشراء':'ترحيل الفاتورة من أمر البيع'):e.action==='trade.create'&&e.entity===d.id&&d.kind==='Sales Order'&&d.original?uiMessage('إنشاء أمر البيع من عرض السعر'):uiLabel(eventLabels[e.action]);const record=records.find(r=>r.id===e.entity);li.append(E('span',label??uiMessage("عملية مسجلة"),'document-event-name'),d.invoiceHeader&&record&&record.id!==d.id&&canOpen(record)?btn(e.entity,()=>void openRecord(record)):E('bdi',e.entity),E('small',local.replace('T',' ').slice(0,16)+' · '+e.actor));list.append(li);}history.append(list);}else history.append(E('p',uiMessage("لا توجد أحداث إضافية في سجل المستند.")));
 const bottom=E('div',null,'document-bottom');bottom.append(related,history);wrap.append(bottom);
 // Preserve actual existing forms, controls and ledger sections unchanged.
 // Move them inside this document's workflow rather than changing their
 // posting logic or hiding controls from an authorized operator.
 const tail=[...root.children].filter(n=>n!==wrap&&n.classList.contains('workspace-panel'));
 if(tail.length){const actions=E('div',null,'document-operations');actions.append(E('h2',uiMessage("العمليات والتفاصيل المحاسبية")),...tail);body.append(actions);}
 selectRecord(selected,false);
}
