import {uiMessage,uiLabel,setUiText,setUiAttribute,setUiProperty} from './workspace-language.mjs';
// One page for every commercial document: where it sits, what can be done with
// it, its data, and what happened to it. Operations open one at a time; the
// printed form opens over the page only when asked for.
import {commercialRecordRoute} from './workspace-navigation.mjs';
const eventLabels={'journal.post':'تم ترحيل القيد','trade.service-handover':'تسليم الخدمة','trade.service-return':'إرجاع الخدمة','trade.service-close':'إغلاق أمر البيع','trade.service-nocharge':'إقرار فترة دون فوترة','trade.customer-po':'تسجيل أمر شراء العميل','order.cost.assign':'ربط تكلفة فعلية','order.cost.release':'إلغاء ربط تكلفة','trade.create':'إنشاء المستند التجاري','trade.revise':'تعديل عرض السعر','trade.cancel':'إلغاء عرض السعر','trade.delete':'حذف عرض السعر','trade.invoice':'تحويل إلى فاتورة','invoice.post':'ترحيل الفاتورة','fulfillment.post':'تنفيذ حركة المستودع','fulfillment.bill':'فوترة التنفيذ','fulfillment.credit':'إلغاء فوترة','fulfillment.return':'مرتجع التنفيذ','progress.post':'ترحيل مستخلص','price-note.post':'ترحيل إشعار مالي','return.post':'ترحيل مرتجع','receipt.post':'ترحيل سند قبض','supplier.payment':'ترحيل سند صرف','payment.allocate':'ترحيل دفعة موزعة','credit.allocate':'تسوية رصيد دائن','credit.refund':'استرداد رصيد','payment.reverse':'تصحيح سند','draft.Save':'حفظ الفاتورة المسودة','draft.Post':'ترحيل الفاتورة المسودة','draft.Cancel':'حذف الفاتورة المسودة'};
// Both locales stay in sync with the language switch without reloading a form.
function localTime(E,instant,options){
 const time=E('time');time.dateTime=instant.toISOString();
 for(const lang of ['ar','en']){
  const value=new Intl.DateTimeFormat(lang==='ar'?'ar-SA-u-ca-gregory':'en-US',{timeZone:'Asia/Riyadh',...options}).format(instant);
  const text=E('bdi',value,'event-'+lang);text.lang=lang;time.append(text);
 }
 return time;
}
function activityHeader(E,actor,instant){
 const header=E('div',null,'event-meta'),login=String(actor??'').trim();
 const name=/^next-lab-[a-z0-9_-]{18}$/i.test(login)?uiMessage('مالك المنصة · المطور'):login||uiMessage('منفّذ غير محدد');
 header.append(E('bdi',name,'event-author'));
 if(instant)header.append(localTime(E,instant,{hour:'numeric',minute:'2-digit',hour12:true}));
 return header;
}
// Linked documents are grouped the way the work proceeds.
const groups=[['عرض السعر',['Quotation']],['أمر البيع',['Sales Order']],['أمر الشراء',['Purchase Order']],['التسليم',['Delivery Note']],['الاستلام',['Purchase Receipt']],['المرتجعات',['Delivery Return','Purchase Receipt Return','Sales Return','Purchase Return']],['الفواتير',['Sales Invoice','Purchase Invoice']],['إشعارات الفواتير',['Sales Credit Note','Sales Debit Note','Purchase Credit Note','Purchase Debit Note']],['السندات',['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal','Customer Advance','Supplier Advance']]];
export function mountDocumentWorkbench({root,d,page,E,add,btn,table,money,kind,allow,operation,go,back}){
 const purchase=d.kind.startsWith('Purchase')||d.invoiceKind==='Purchase Invoice',graph=d.workflow??{records:[],history:[],limited:false};
 // Orders are for delivering and invoicing; what was collected is not theirs.
 const visible=r=>!(page.hidePayments&&r.payment),records=graph.records.filter(r=>r.id!==d.id&&visible(r));
 const kindOf=r=>r.kind==='Payment Entry'&&purchase?uiMessage('سند صرف'):uiLabel(kind[r.kind])??r.kind;
 const amountOf=r=>r.totalMinor==null?null:r.payment&&['Payment Entry','Allocated Payment'].includes(r.kind)?Math.abs(r.totalMinor):r.totalMinor;
 const canOpen=r=>{const target=commercialRecordRoute(r.kind);return !!(target&&allow(target)||r.payment&&allow('payments')&&operation('state'));};
 const openRecord=r=>{const target=commercialRecordRoute(r.kind),from={view:page.route,id:d.id};if(target&&allow(target))return go(target,r.id,{relatedFrom:from});const mode=purchase?'purchases':'sales';return go('payments',r.id,{tab:'history',side:purchase?'Supplier':'Customer',query:r.id,from:r.date,to:r.date,page:1,commercialMode:mode,relatedFrom:from});};
 const wrap=E('div',null,'document-workbench');wrap.dataset.documentId=d.id;

 const crumbs=E('div',null,'document-crumbs'),trail=E('nav',null,'document-trail');setUiAttribute(trail,'aria-label',uiMessage('مسار الصفحة'));
 const home=E('button',page.register.label,'document-trail-link');home.type='button';home.onclick=page.register.open;trail.append(home);
 if(back){const b=E('button',uiMessage('المستند السابق'),'document-trail-link');b.type='button';b.onclick=back;trail.append(b);}
 trail.append(E('bdi',d.number??d.id,'document-trail-current'));
 const smart=E('div',null,'document-smart');
 function smartButton(label,count,run){const b=E('button',null,'document-smart-button');b.type='button';b.append(E('span',label),E('strong',String(count)));b.onclick=run;smart.append(b);}
 for(const [label,count,run] of page.smart??[])smartButton(label,count,run);
 for(const [label,kinds] of groups){const list=records.filter(r=>kinds.includes(r.kind));if(!list.length)continue;smartButton(uiLabel(label),list.length,()=>{if(list.length===1&&canOpen(list[0]))void openRecord(list[0]);else showTab('related');});}
 crumbs.append(trail,smart);
 if(d.recordPosition&&!page.noPager){const n=d.recordPosition,nav=E('div',null,'record-position'),turn=(t,id,label)=>{const b=btn(t,()=>void go(page.route,id,{adjacent:true}));b.disabled=!id;setUiAttribute(b,'aria-label',label);return b;};nav.append(turn('‹',n.previous,uiMessage('السجل السابق في النتائج')),E('bdi',n.position+' / '+n.total),turn('›',n.next,uiMessage('السجل التالي في النتائج')));crumbs.append(nav);}

 const bar=E('div',null,'document-bar'),buttons=E('div',null,'document-actions-bar'),task=E('section',null,'card workspace-panel document-task');task.hidden=true;let opened=null;
 function closeTask(){opened=null;task.hidden=true;for(const b of buttons.querySelectorAll('[aria-expanded]'))b.setAttribute('aria-expanded','false');}
 function openTask(action,trigger){
  if(opened===action){closeTask();return;}closeTask();opened=action;const head=E('div',null,'document-task-head'),close=btn(uiMessage('إغلاق'),closeTask);head.append(E('h3',action.title??action.label),close);task.replaceChildren(head,action.panel);task.hidden=false;action.prepare?.();trigger?.setAttribute?.('aria-expanded','true');
  task.querySelector('input:not([type=hidden]),select,textarea')?.focus({preventScroll:true});
  const top=task.getBoundingClientRect().top;if(top<70||top>innerHeight-220)task.scrollIntoView({block:'start',behavior:'smooth'});
 }
 const run=(action,trigger)=>action.panel?openTask(action,trigger):action.run();
 for(const action of page.actions??[]){const b=btn(action.label,()=>run(action,b),!!action.primary);if(action.disabled){b.disabled=true;setUiProperty(b,'title',action.disabled);}if(action.panel)b.setAttribute('aria-expanded','false');if(action.key)b.dataset.documentAction=action.key;buttons.append(b);}
 const more=(page.more??[]).filter(Boolean);
 if(more.length){const menu=E('details',null,'document-more'),list=E('div',null,'document-more-list');menu.append(E('summary',uiMessage('المزيد'),'btn'),list);for(const action of more){const b=btn(action.label,()=>{menu.open=false;run(action,b);});if(action.data)Object.assign(b.dataset,action.data);list.append(b);}
  menu.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){e.stopPropagation();menu.open=false;menu.querySelector('summary').focus();}});menu.addEventListener('focusout',e=>{if(e.relatedTarget&&!menu.contains(e.relatedTarget))menu.open=false;});buttons.append(menu);}
 bar.append(buttons);
 if(page.steps?.length){const steps=E('ol',null,'document-steps');setUiAttribute(steps,'aria-label',uiMessage('حالة المستند'));for(const [label,active] of page.steps){const li=E('li',label);if(active)li.setAttribute('aria-current','step');steps.append(li);}bar.append(steps);}

 const sheet=E('article',null,'card document-sheet'),title=E('header',null,'document-title');
 title.append(add(E('div'),E('span',page.type,'document-type'),E('h2',null,'document-context-id')));title.querySelector('h2').textContent=d.number??d.id;
 const flags=E('div',null,'document-flags');for(const [label,tone] of page.flags??[])flags.append(E('span',label,'pill flag-'+tone));title.append(flags);sheet.append(title);
 if(page.notice)sheet.append(E('p',page.notice,'document-notice'));
 const facts=E('div',null,'document-facts');
 for(const column of page.facts??[]){const dl=E('dl');for(const [label,value] of column){if(value===null||value===undefined||value==='')continue;const dd=E('dd');if(value instanceof Node)dd.append(value);else dd.append(E('span',value));dl.append(E('dt',label),dd);}if(dl.children.length)facts.append(dl);}
 if(facts.children.length)sheet.append(facts);
 const tabs=(page.tabs??[]).filter(t=>t&&t.nodes.length),related=records.length?relatedTable():null;if(related)tabs.push({key:'related',label:uiMessage('المستندات المرتبطة'),nodes:[related]});
 const tabBar=E('div',null,'document-tabs'),panels=new Map();tabBar.setAttribute('role','tablist');
 for(const t of tabs){const b=E('button',t.label,'document-tab');b.type='button';b.dataset.documentTab=t.key;b.setAttribute('role','tab');b.onclick=()=>showTab(t.key);tabBar.append(b);const box=E('div',null,'document-tab-panel');box.setAttribute('role','tabpanel');box.append(...t.nodes);panels.set(t.key,box);}
 function showTab(key){if(!panels.has(key))return;for(const [k,box] of panels)box.hidden=k!==key;for(const b of tabBar.children)b.setAttribute('aria-selected',String(b.dataset.documentTab===key));page.onTab?.(key);}
 if(tabs.length){sheet.append(tabBar,...panels.values());showTab(panels.has(page.tab)?page.tab:tabs[0].key);}
 if(page.totals?.length){const totals=E('div',null,'document-totals');for(const [label,value,tone] of page.totals){const b=E('bdi',value);b.dir='ltr';totals.append(add(E('div',null,tone),E('span',label),b));}sheet.append(totals);}

 const side=E('aside',null,'document-history');setUiAttribute(side,'aria-label',uiMessage('سجل المستند'));
 const head=E('div',null,'document-history-head');head.append(E('h3',uiMessage('سجل المستند')));if(page.note){const b=btn(uiMessage('ملاحظة على المستند'),page.note);b.dataset.openCollaboration='1';head.append(b);}side.append(head);
 const events=(page.history??graph.history).filter(e=>{const r=graph.records.find(x=>x.id===e.entity);return !r||visible(r);});
 if(events.length){
  const list=E('ol',null,'document-timeline record-activity');list.setAttribute('role','list');
  let day='';
  for(const e of events){
   const instant=e.created&&Number.isFinite(Date.parse(e.created))?new Date(e.created):null;
   const key=instant?new Date(instant.getTime()+10800000).toISOString().slice(0,10):'';
   if(key&&key!==day){
    const divider=E('li',null,'document-timeline-day');divider.setAttribute('role','presentation');
    divider.append(localTime(E,instant,{day:'numeric',month:'long',year:'numeric'}));list.append(divider);
   }
   day=key;
   const li=E('li'),record=graph.records.find(r=>r.id===e.entity),fromOrder=d.commercialReference&&e.entity===d.id&&['invoice.post','trade.invoice','fulfillment.bill','progress.post'].includes(e.action);
   const label=fromOrder?uiMessage(purchase?'ترحيل الفاتورة من أمر الشراء':'ترحيل الفاتورة من أمر البيع'):e.action==='trade.create'&&e.entity===d.id&&d.kind==='Sales Order'&&d.original?uiMessage('إنشاء أمر البيع من عرض السعر'):uiLabel(eventLabels[e.action]);
   li.className='record-event';
   const icon=E('span',null,'event-avatar');icon.setAttribute('aria-hidden','true');
   li.append(icon,activityHeader(E,e.actor,instant));
   li.append(E('span',label??uiMessage('عملية مسجلة'),'document-event-name'));if(record&&record.id!==d.id){if(canOpen(record)){const b=E('button',null,'document-reference');b.type='button';b.textContent=record.number??record.id;b.onclick=()=>void openRecord(record);li.append(b);}else li.append(E('bdi',record.number??record.id));}
   list.append(li);}
  side.append(list);
  if(list.querySelector('time'))side.append(E('small',uiMessage('توقيت الرياض'),'activity-zone'));}else side.append(E('p',uiMessage('لا توجد أحداث إضافية في سجل المستند.'),'field-note'));
 const grid=E('div',null,'document-layout'),main=E('div',null,'document-main');main.append(bar,task,sheet);grid.append(main,side);wrap.append(crumbs,grid);root.append(wrap);

 function relatedTable(){
  const box=E('div',null,'document-related');let p=1;const draw=()=>{const pages=Math.ceil(records.length/10),rows=records.slice((p-1)*10,p*10);
   const list=table([uiMessage('المستند'),uiMessage('النوع'),uiMessage('التاريخ'),uiMessage('الإجمالي')],rows.map(r=>{let id=E('bdi',r.number??r.id);if(canOpen(r)){id=E('button',null,'document-reference');id.type='button';id.textContent=r.number??r.id;id.onclick=()=>void openRecord(r);}id.dataset.previewRecord=r.id;return [id,kindOf(r),r.date,money(amountOf(r))];}));
   box.replaceChildren(list);if(pages>1){const nav=E('div',null,'pagination'),prev=btn(uiMessage('السابق'),()=>{p--;draw();}),next=btn(uiMessage('التالي'),()=>{p++;draw();});prev.disabled=p===1;next.disabled=p===pages;nav.append(prev,E('small',p+' / '+pages),next);box.append(nav);}
   if(graph.limited)box.append(E('p',uiMessage('تم عرض أول 500 سجل؛ استخدم مركز المستندات لعرض السجلات الإضافية.'),'field-note'));};draw();return box;
 }
 const open=[...(page.actions??[]),...more].find(a=>a.key&&a.key===page.open);if(open?.panel)openTask(open,buttons.querySelector('[data-document-action="'+open.key+'"]'));
 return {grid,side,showTab,openTask:key=>{const a=[...(page.actions??[]),...more].find(x=>x.key===key);if(a?.panel&&opened!==a)openTask(a);}};
}
// The exact printed document, in a sandboxed frame over the page.
export function openDocumentPreview({E,btn,id,name=id}){
 const dialog=E('dialog',null,'document-preview-dialog'),head=E('div',null,'document-preview-head'),area=E('div',null,'document-preview-area'),frame=E('iframe'),label=E('strong',null,'document-preview-name');label.textContent=name;
 setUiProperty(frame,'title',uiMessage('معاينة {0}',name));frame.setAttribute('sandbox','');frame.src='/api/commercial-preview/'+encodeURIComponent(id);area.append(frame);
 const print=btn(uiMessage('طباعة'),()=>window.open('/api/print/'+encodeURIComponent(id),'_blank','noopener'),true),close=btn(uiMessage('إغلاق'),()=>dialog.close());
 head.append(label,print,close);dialog.append(head,area);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});document.body.append(dialog);dialog.showModal();
}
