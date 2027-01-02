// Document workspace uses server-authorized workflow records and exact print
// rendering in a sandboxed same-origin frame. No client-calculated totals.
import {commercialRecordRoute} from './workspace-navigation.mjs';
import {ROLE_POLICY,DOCUMENT_TERMS} from './commercial-roles.mjs';
const eventLabels={'trade.create':'إنشاء المستند التجاري','trade.revise':'تعديل عرض السعر','trade.invoice':'تحويل إلى فاتورة','invoice.post':'ترحيل الفاتورة','fulfillment.post':'تنفيذ حركة المستودع','fulfillment.bill':'فوترة التنفيذ','fulfillment.credit':'إلغاء فوترة','fulfillment.return':'مرتجع التنفيذ','progress.post':'ترحيل مستخلص','price-note.post':'ترحيل إشعار مالي','return.post':'ترحيل مرتجع','receipt.post':'ترحيل سند قبض','supplier.payment':'ترحيل سند صرف','payment.allocate':'ترحيل دفعة موزعة','credit.allocate':'تسوية رصيد دائن','credit.refund':'استرداد رصيد','payment.reverse':'تصحيح سند'};
export function mountDocumentWorkbench({root,d,panel,E,add,btn,section,table,money,kind,allow,operation,go,previewId,onPreview,back}){
 const graph=d.workflow??{records:[],history:[],limited:false},current=graph.records.find(r=>r.id===d.id)??{id:d.id,kind:d.kind,date:d.date,party:d.party?.name,totalMinor:d.calculation?.totalMinor};
 const records=graph.records.length?graph.records:[current],selected=records.find(r=>r.id===previewId)??current;
 const wrap=E('div',null,'document-workbench');wrap.dataset.documentId=d.id;
 const header=E('div',null,'document-context');header.append(add(E('div'),E('span','مساحة المستند','document-eyebrow'),E('strong',d.id,'document-context-id')),E('span',kind[d.kind]??d.kind,'pill'));if(back)header.append(btn('المستند السابق',back));
 panel.before(wrap);
 const purchase=d.kind.startsWith('Purchase'),stages=purchase?[['أمر الشراء',['Purchase Order']],['الاستلام',['Purchase Receipt']],['الفوترة',['Purchase Invoice']],['التصحيح',['Purchase Credit Note','Purchase Debit Note','Purchase Return','Purchase Receipt Return']],['السداد',['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal','Supplier Advance']]]:[['عرض السعر',['Quotation']],['أمر البيع',['Sales Order']],['التسليم',['Delivery Note']],['الفوترة',['Sales Invoice']],['التصحيح',['Sales Credit Note','Sales Debit Note','Sales Return','Delivery Return']],['التحصيل',['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal','Customer Advance']]];
 const workflowBar=E('div',null,'document-progress');workflowBar.setAttribute('aria-label','مسار المستند المرتبط');
 for(const [label,kinds] of stages){const matches=records.filter(r=>kinds.includes(r.kind)),found=matches.find(r=>r.id===d.id)??matches[0];const step=E('button',null,'document-progress-step');step.type='button';step.append(E('strong',label),E('small',matches.length?matches.length+' مستند':'غير مرتبط'));if(found){step.dataset.previewRecord=found.id;step.onclick=()=>selectRecord(found);}else{step.disabled=true;}workflowBar.append(step);}
 const terms=d.printDetails??d.command?.printDetails,summary=E('div',null,'document-context-fields');
 const roleLabels=terms?.rolePolicy===ROLE_POLICY?DOCUMENT_TERMS[d.kind]:null;
 for(const [k,v] of [[purchase?'المورد':'العميل',d.party?.name],['التاريخ',d.date],[roleLabels?.attention??'عناية',terms?.attention],[roleLabels?.paymentDays??'مدة السداد',terms?.paymentDays===0?'فوري':terms?.paymentDays!=null?terms.paymentDays+' يوم':null],[roleLabels?.reference??'المرجع',terms?.reference],['الإجمالي',d.calculation?money(d.calculation.totalMinor):null],['المتبقي',d.outstanding===undefined||d.outstanding===null?null:money(d.outstanding)]])if(v!==null&&v!==undefined&&v!=='')summary.append(add(E('div'),E('small',k),E('strong',v)));


 const grid=E('div',null,'document-split'),body=E('div',null,'document-center');body.append(header,workflowBar);if(summary.children.length)body.append(summary);body.append(panel);grid.append(body);
 if(terms){
  const labels=roleLabels??{validUntil:'صالح حتى',paymentDays:'مدة السداد (أيام)',attention:'عناية',reference:'المرجع',intro:'المقدمة',paymentTerms:'شروط السداد',deliveryTerms:'شروط التسليم',conditions:'الشروط والأحكام'};
  const list=E('div',null,'document-term-list');for(const [k,l] of Object.entries(labels))if(terms[k]!==undefined&&terms[k]!==null&&terms[k]!=='')list.append(add(E('div'),E('small',l),E('p',terms[k])));
  if(list.children.length){const details=E('details',null,'document-term-summary card');details.append(E('summary',roleLabels?(d.kind==='Purchase Order'?'بيانات طلب الشراء':d.kind==='Purchase Invoice'?'بيانات فاتورة المورد الفعلية':d.kind==='Quotation'?'بيانات وشروط عرض السعر':'البيانات والشروط المتفق عليها'):'البيانات التجارية والشروط'),list);body.append(details);}
 }
 const side=E('aside',null,'document-preview-card card');side.setAttribute('aria-label','معاينة المستند');
 const previewHead=E('div',null,'document-preview-head'),previewTitle=E('strong','معاينة المستند'),previewName=E('span',null,'document-preview-name'),frameArea=E('div',null,'document-preview-area'),toolbar=E('div',null,'document-preview-toolbar');
 previewHead.append(previewTitle,previewName);side.append(previewHead,toolbar,frameArea);grid.append(side);wrap.append(grid);
 let shown=selected,zoom=100,expanded=false;
 const setZoom=value=>{zoom=Math.max(75,Math.min(150,value));const iframe=frameArea.querySelector('iframe');if(iframe){iframe.style.width='100%';iframe.style.minWidth='0';iframe.style.transform='scale('+zoom/100+')';}frameArea.dataset.zoom=String(zoom);const label=toolbar.querySelector('.preview-zoom-label');if(label)label.textContent=zoom+'%';};
 const setExpanded=value=>{expanded=value;side.classList.toggle('preview-expanded',value);side.setAttribute('aria-label',value?'المعاينة الموسعة للمستند':'معاينة المستند');const b=toolbar.querySelector('.preview-expand-button');if(b)b.textContent=value?'إغلاق التوسيع':'توسيع';};
 side.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){setExpanded(false);toolbar.querySelector('.preview-expand-button')?.focus();}});
 const sideMode=d.kind.startsWith('Purchase')?'purchases':'sales';
 function canOpen(r){const target=commercialRecordRoute(r.kind);return !!(target&&allow(target)||r.payment&&allow('payments')&&operation('state'));}
 function openRecord(r){const target=commercialRecordRoute(r.kind),from={view:commercialRecordRoute(d.kind),id:d.id};if(target&&allow(target))return go(target,r.id,{relatedFrom:from});if(r.payment&&allow('payments')&&operation('state'))return go('payments',r.id,{tab:'history',side:sideMode==='purchases'?'Supplier':'Customer',query:r.id,from:r.date,to:r.date,page:1,commercialMode:sideMode,relatedFrom:from});}

 function selectRecord(r,focus=true){
  shown=r;onPreview(r.id);previewName.textContent=r.id;toolbar.replaceChildren();frameArea.replaceChildren();
  if(operation('print')){
   const iframe=E('iframe');iframe.title='معاينة '+r.id;iframe.setAttribute('sandbox','');iframe.src='/api/commercial-preview/'+encodeURIComponent(r.id);iframe.loading='eager';frameArea.append(iframe);
   const zoomLabel=E('span','100%','preview-zoom-label'),expand=btn(expanded?'إغلاق التوسيع':'توسيع',()=>setExpanded(!expanded));expand.classList.add('preview-expand-button');
   toolbar.append(btn('−',()=>setZoom(zoom-25)),zoomLabel,btn('+',()=>setZoom(zoom+25)),btn('ملاءمة',()=>setZoom(100)),expand);
   toolbar.append(btn('فتح والطباعة',()=>window.open('/api/print/'+encodeURIComponent(r.id),'_blank','noopener')));
  }else frameArea.append(E('p','المعاينة الطباعية غير متاحة وفق صلاحيات الحساب.'));
  if(operation('print'))setZoom(zoom);
  if(r.id!==d.id&&canOpen(r))toolbar.append(btn('فتح بيانات المستند',()=>void openRecord(r),true));
  if(r.id!==d.id)toolbar.append(btn('معاينة المستند الحالي',()=>selectRecord(current)));
  if(focus){const bounds=side.getBoundingClientRect();if(bounds.top<75||bounds.top>innerHeight-180)side.scrollIntoView({block:'start',behavior:'smooth'});}
  for(const b of wrap.querySelectorAll('[data-preview-record]')){const active=b.dataset.previewRecord===shown.id;b.setAttribute('aria-pressed',String(active));b.classList.toggle('active',active);}
 }
 // The linked workflow is below the document, not a navigation away. Each
 // row opens that record's preview in this same document workspace.
 const related=section('المستندات المرتبطة',E('p','اختر أي مستند لمعاينته هنا دون مغادرة المستند الحالي.','field-note'));
 related.classList.add('document-related');
 const filter=E('input',null,'workspace-input document-related-filter');filter.type='search';filter.placeholder='بحث في المستندات المرتبطة';filter.setAttribute('aria-label',filter.placeholder);
 const listArea=E('div'),paging=E('div',null,'pagination document-related-pagination');let page=1;
 function renderRows(){
  const q=filter.value.trim().toLowerCase(),matching=records.filter(r=>[r.id,kind[r.kind]??r.kind,r.party].join(' ').toLowerCase().includes(q)),pages=Math.max(1,Math.ceil(matching.length/8));page=Math.min(page,pages);
  const rows=table(['المستند','النوع','التاريخ','الإجمالي',''],matching.slice((page-1)*8,page*8).map(r=>{const action=btn(r.id,()=>selectRecord(r));action.dataset.previewRecord=r.id;action.className='document-reference';action.setAttribute('aria-pressed',String(shown.id===r.id));action.classList.toggle('active',shown.id===r.id);
   const controls=E('div',null,'actions document-linked-actions');controls.append(btn('معاينة',()=>selectRecord(r)));if(r.id!==d.id&&canOpen(r))controls.append(btn('فتح',()=>void openRecord(r)));
   return [action,kind[r.kind]??r.kind,r.date,money(r.totalMinor),controls];}));
  listArea.replaceChildren(rows);paging.replaceChildren(btn('السابق · المرتبطات',()=>{page--;renderRows();}),E('small',matching.length+' مستند · '+page+' / '+pages),btn('التالي · المرتبطات',()=>{page++;renderRows();}));paging.firstChild.disabled=page===1;paging.lastChild.disabled=page===pages;paging.hidden=pages===1;
 }
 filter.oninput=()=>{page=1;renderRows();};related.append(filter,listArea,paging);renderRows();if(graph.limited)related.append(E('p','تم عرض أول 500 سجل؛ استخدم مركز المستندات لعرض السجلات الإضافية.','field-note'));
 const history=section('سجل المستند',E('p','سجل العمليات الفعلية للمستندات المرتبطة بحسب وقت التسجيل.','field-note'));
 history.classList.add('document-history');
 if(graph.history.length){const list=E('ol',null,'document-timeline');for(const e of graph.history){const li=E('li');li.append(E('span',eventLabels[e.action]??'عملية مسجلة','document-event-name'),E('bdi',e.entity),E('small',e.created.replace('T',' ').slice(0,16)+' · '+e.actor));list.append(li);}history.append(list);}else history.append(E('p','لا توجد أحداث إضافية في سجل المستند.'));
 const bottom=E('div',null,'document-bottom');bottom.append(related,history);wrap.append(bottom);
 // Preserve actual existing forms, controls and ledger sections unchanged.
 // Move them inside this document's workflow rather than changing their
 // posting logic or hiding controls from an authorized operator.
 const tail=[...root.children].filter(n=>n!==wrap&&n.classList.contains('workspace-panel'));
 if(tail.length){const actions=E('div',null,'document-operations');actions.append(E('h2','العمليات والتفاصيل المحاسبية'),...tail);body.append(actions);}
 selectRecord(selected,false);
}
