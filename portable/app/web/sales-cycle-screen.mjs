// Screens of the sales cycle: one activity at a time, the customer's purchase
// order, delivery and return, and what each order has invoiced and collected.
import {uiMessage,uiLabel,setUiAttribute,setUiProperty,setUiText} from './workspace-language.mjs';
// Tabs that mean something for the chosen activity.
export const stageApplies=(path,activity)=>!(activity&&activity!=='Legacy'&&(path==='sales-rental'&&activity!=='EquipmentRental'||path==='salesDelivery'&&activity==='Services'));

const nextDay=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
const monthEnd=m=>{const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);return d.toISOString().slice(0,10);};
// Part of a calendar month during which the equipment was with the customer.
export function billingMonthPeriod(d,month,today){
 const life=d.serviceLifecycle??{},from=[month+'-01',life.handover?.date??''].sort().at(-1),to=[monthEnd(month),life.returned?.date??'9999-12-31'].sort()[0];
 return {from,to:to>today&&from<=today?today:to};
}
// The first period that is neither invoiced nor confirmed without charge.
export function nextBillingPeriod(d,today){
 const life=d.serviceLifecycle;if(!life?.handover)return null;
 const last=[...(d.progress??[]).flatMap(p=>p.result.lines).filter(l=>l.measurement).map(l=>l.measurement.to),...(life.events??[]).filter(e=>e.event==='NoCharge').map(e=>e.details.to)].sort().at(-1);
 const start=last?nextDay(last):life.handover.date;if(life.returned&&start>life.returned.date)return null;
 return {from:start,to:billingMonthPeriod(d,start.slice(0,7),today).to};
}
const facts=(E,add,rows)=>{const box=E('div',null,'document-context-fields');for(const [label,value] of rows)box.append(add(E('div'),E('small',label),value instanceof Node?value:E('strong',value||'—')));return box;};

export function customerPOPanel(ctx,d){
 const {E,add,section,table,field,optional,form,can,operation,save,upload}=ctx,list=d.customerPOHistory??[],number=d.cycle?.customerPO??null,current=list[0];
 const panel=section(uiMessage('أمر شراء العميل'),facts(E,add,[[uiMessage('رقم أمر شراء العميل'),number??E('strong',uiMessage('لم يصل بعد'))],[uiMessage('تاريخ أمر الشراء'),current?.date],[uiMessage('ملف أمر الشراء'),E('strong',d.customerPOEvidence?.length?uiMessage('مرفق'):uiMessage('غير مرفق'))]]));
 panel.dataset.cycleSection='po';
 if(list.length>1)panel.append(table([uiMessage('رقم أمر شراء العميل'),uiMessage('تاريخ أمر الشراء'),uiMessage('المستخدم'),uiMessage('تاريخ التسجيل')],list.map(r=>[r.number,r.date,r.actor,r.created.slice(0,10)])));
 if(can('sales')&&operation('trade')){
  const no=field('poNumber',uiMessage('رقم أمر شراء العميل'),number??''),day=optional(field('poDate',uiMessage('تاريخ أمر الشراء'),current?.date??'','date'));no.querySelector('input').maxLength=100;
  const file=d.linkedInvoice?null:upload(d.id,'trade','CustomerPO',false);
  const f=form([no,day,...(file?[file.field]:[])],async v=>{
   const value=v.poNumber.trim();if(!value)return;
   const proof=file?await file.upload(null):{ok:true};if(!proof.ok)return;
   save('trade',{kind:'Sales Order',order:d.id,requestId:'REQ-'+crypto.randomUUID(),customerPO:{number:value,date:v.poDate||null,evidenceId:proof.evidenceId??current?.evidenceId??null}});
  },uiMessage('حفظ أمر شراء العميل'));
  // Once recorded, a correction is the exception and stays folded.
  if(number&&(current?.evidenceId||d.customerPOEvidence?.length)){const more=E('details',null,'commercial-result-summary');more.append(E('summary',uiMessage('تعديل أو استكمال أمر شراء العميل')),f);panel.append(more);}else panel.append(f);
 }
 return panel;
}

export function salesCyclePanel(ctx,d){
 const {E,add,btn,section,table,money,go,allow}=ctx,c=d.cycle;if(!c)return null;
 const measured=c.invoices.some(x=>x.from),charged=c.invoices.some(x=>x.chargesMinor),link=(view,id,label=id)=>allow(view)?btn(label,()=>void go(view,id)):label,metrics=E('div',null,'home-metrics sales-metrics');
 for(const [label,value] of [[uiMessage('إجمالي المفوتر'),c.billedMinor],[uiMessage('المحصّل والمسوّى'),c.collectedMinor],[uiMessage('المتبقي على العميل'),c.outstandingMinor]])metrics.append(add(E('div',null,'home-metric'),E('span',label),E('strong',money(value))));
 const panel=section(uiMessage('دورة المبيعات والفوترة'),facts(E,add,[...(d.kind==='Quotation'?[[uiMessage('أمر البيع'),link('salesOrders',c.order)]]:c.quotation?[[uiMessage('عرض السعر'),link('quotes',c.quotation.id,c.quotation.number??c.quotation.id)]]:[]),[uiMessage('رقم أمر شراء العميل'),c.customerPO??E('strong',uiMessage('لم يصل بعد'))],...(c.handover||c.returned?[[uiMessage('تاريخ التسليم'),c.handover],[uiMessage('تاريخ الإرجاع'),c.returned??E('strong',uiMessage('لدى العميل'))]]:[])]),metrics,
  table([uiMessage('الفاتورة'),...(measured?[]:[uiMessage('التاريخ')]),...(measured?[uiMessage('فترة العمل'),uiMessage('إجمالي الساعات')]:[]),...(charged?[uiMessage('قيمة الساعات'),uiMessage('تكاليف إضافية')]:[]),uiMessage('الإجمالي'),uiMessage('المتبقي')],c.invoices.map(x=>[(b=>{b.classList?.add('cycle-invoice-link');return b;})(link('sales',x.id)),...(measured?[]:[x.date]),...(measured?[x.from?x.from+' / '+x.to:'—',x.hours.join(' + ')||'—']:[]),...(charged?[money(x.workMinor),x.chargesMinor?money(x.chargesMinor):'—']:[]),money(x.totalMinor),money(x.outstandingMinor)])));
 panel.dataset.cycleSection='cycle';return panel;
}

const statusText={AwaitingHandover:'بانتظار تسليم المعدة',InService:'المعدة لدى العميل',Returned:'تم إرجاع المعدة',Closed:'أمر البيع مقفل',AwaitingDelivery:'بانتظار التسليم',PartialDelivery:'تسليم جزئي',Delivered:'تم التسليم',GoodsReturned:'أُرجعت البضاعة'};
const receiptText={AwaitingDelivery:'بانتظار الاستلام',PartialDelivery:'استلام جزئي',Delivered:'تم الاستلام'};
export const deliveryStatus=(s,purchase=false)=>uiMessage((purchase?receiptText[s]:null)??statusText[s]??'—');
const stages=[['All','الكل'],['Waiting','بانتظار التسليم'],['Active','قيد التسليم أو لدى العميل'],['Done','مكتملة']];
export const newDeliveryUI=()=>({stage:'All',query:'',page:1,notesPage:1,epoch:0,timer:null});
export function renderSalesDelivery(ctx){
 const {E,add,btn,section,table,state,ui,kind,go,openDelivery,reload,listWorkspace,can,operation,purchase=false,title}=ctx,docs=purchase?'purchases':'sales';
 const body=E('div',null,'sales-delivery'),status=E('p','','field-note'),chips=E('div',null,'sales-delivery-stages'),search=E('input',null,'workspace-input'),filters=E('div',null,'sales-filters');
 search.type='search';setUiProperty(search,'placeholder',uiMessage(purchase?'بحث بأمر الشراء أو المورد':'بحث بأمر البيع أو العميل أو أمر الشراء أو المعدة أو اللوحة'));setUiAttribute(search,'aria-label',search.placeholder);search.value=ui.query;filters.append(search);
 const pagerFor=(p,change)=>{const nav=E('div',null,'pagination'),prev=btn(uiMessage('السابق'),()=>change(p.page-1)),next=btn(uiMessage('التالي'),()=>change(p.page+1));prev.disabled=p.page<=1;next.disabled=p.page>=p.pages;nav.append(prev,E('span',uiMessage('{0} مستند · صفحة {1} من {2}',p.total,p.page,p.pages)),next);return nav;};
 async function update(change={}){clearTimeout(ui.timer);Object.assign(ui,change);const gen=++ui.epoch;body.inert=true;setUiText(status,uiMessage('جارٍ التحميل…'));
  try{const next=await reload();if(gen!==ui.epoch||!body.isConnected||!next)return;render(next);body.inert=false;setUiText(status,'');}catch{if(gen===ui.epoch&&body.isConnected)setUiText(status,uiMessage('تعذر تحديث السجل'));}}
 search.oninput=()=>{ui.query=search.value;++ui.epoch;clearTimeout(ui.timer);ui.timer=setTimeout(()=>void update({page:1,notesPage:1}),200);};
 const open=(r,label,primary)=>{const b=btn(label,()=>void openDelivery(r.id),primary);b.classList.add('sales-delivery-action');return b;};
 const order=r=>{const b=btn(r.id,()=>void openDelivery(r.id));b.className='sales-doc-link';return b;};
 const register=(title,headers,rows,cells,openRow)=>{const quick=listWorkspace({E,open:openRow});quick.render(table(headers,rows.map(cells)),rows);return section(title,quick.wrap);};
 function render(s){
  const p=s.deliveryPage,notes=s.deliveryNotes,custody=p.rows.filter(r=>r.mode==='Custody'),stock=p.rows.filter(r=>r.mode==='Stock'),act=can('sales')&&operation('trade'),move=can(purchase?'purchasing':'sales')&&operation('fulfillment');ui.page=p.page;if(notes)ui.notesPage=notes.page;
  chips.replaceChildren(...stages.map(([key,label])=>{const b=E('button',null,'sales-delivery-stage');b.type='button';b.dataset.stageFilter=key;b.setAttribute('aria-pressed',String(ui.stage===key));b.append(E('span',uiMessage(purchase&&key==='Waiting'?'بانتظار الاستلام':purchase&&key==='Active'?'استلام جزئي':label)),E('strong',String(p.counts[key])));b.onclick=()=>void update({stage:key,page:1});return b;}));
  body.replaceChildren();
  if(custody.length)body.append(register(uiMessage('تسليم وإرجاع المعدات'),[uiMessage('أمر البيع'),uiMessage('العميل'),uiMessage('أمر شراء العميل'),uiMessage('المعدة'),uiMessage('رقم اللوحة'),uiMessage('الحالة'),uiMessage('تاريخ التسليم'),uiMessage('تاريخ الإرجاع'),uiMessage('الإجراء')],custody,r=>[order(r),r.party.name,r.customerPO,r.equipment.map(e=>e.number+' · '+e.name).join('، ')||'—',r.equipment.map(e=>e.plate).filter(Boolean).join('، ')||'—',E('span',deliveryStatus(r.status),'pill delivery-'+r.stage.toLowerCase()),r.handover,r.returned,act&&r.status==='AwaitingHandover'?open(r,uiMessage('تسليم المعدة'),true):act&&r.status==='InService'?open(r,uiMessage('إرجاع المعدة'),true):open(r,uiMessage('عرض'))],id=>void openDelivery(id)));
  if(stock.length)body.append(register(uiMessage(purchase?'استلام وإرجاع المواد':'تسليم وإرجاع المواد'),[uiMessage(purchase?'أمر الشراء':'أمر البيع'),uiMessage(purchase?'المورد':'العميل'),...(purchase?[]:[uiMessage('أمر شراء العميل')]),uiMessage('المطلوب'),uiMessage(purchase?'المستلم':'المسلّم'),uiMessage('المرتجع'),uiMessage(purchase?'المتبقي للاستلام':'المتبقي للتسليم'),uiMessage('الحالة'),uiMessage(purchase?'آخر استلام':'آخر تسليم'),uiMessage('الإجراء')],stock,r=>[order(r),r.party.name,...(purchase?[]:[r.customerPO]),String(r.ordered),String(r.delivered),String(r.returnedQuantity),String(r.remaining),E('span',deliveryStatus(r.status,purchase),'pill delivery-'+r.stage.toLowerCase()),r.lastDate,move&&r.remaining>0?open(r,uiMessage(purchase?'استلام المواد':'تسليم المواد'),true):open(r,uiMessage('عرض'))],id=>void openDelivery(id)));
  if(!p.rows.length)body.append(section(uiMessage(purchase?'أوامر الشراء المطلوب استلامها':'أوامر البيع المطلوب تسليمها'),E('p',uiMessage(purchase?'لا توجد أوامر مطابقة.':'لا توجد أوامر مطابقة في هذا النشاط.'),'field-note')));
  if(p.pages>1)body.append(pagerFor(p,page=>void update({page})));
  if(notes){const box=register(uiMessage(purchase?'مستندات الاستلام والإرجاع':'مستندات التسليم والإرجاع'),[uiMessage('رقم المستند'),uiMessage('النوع'),uiMessage('التاريخ'),uiMessage(purchase?'المورد':'العميل'),uiMessage(purchase?'أمر الشراء':'أمر البيع')],notes.rows,x=>{const b=btn(x.id,()=>void go(docs,x.id));b.className='sales-doc-link';return [b,uiLabel(kind[x.kind]),x.date,x.party.name,x.salesOrder??x.purchaseOrder];},id=>void go(docs,id));if(notes.pages>1)box.append(pagerFor(notes,notesPage=>void update({notesPage})));body.append(box);}
 }
 render(state);const head=E('div',null,'register-bar');filters.classList.add('register-search');head.append(add(E('div',null,'register-lead'),E('h1',title)),filters);return [head,chips,status,body];
}
// Short statement of how a monthly amount was reached.
export const hoursStatement=(c,monthlyMinor,money)=>c.billingUnit==='monthly-hours'?uiMessage('{0} ÷ {1} × {2} ساعة = {3}',money(monthlyMinor),c.baseHours,c.hours,money(c.netMinor)):uiMessage('{0} ساعة × {1} = {2}',c.hours,c.hourlyRate,money(c.netMinor));
