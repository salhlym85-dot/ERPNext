'use strict';
import {submissionCoordinator,FISCAL_PATHS} from './submission-state.mjs?v=fiscal4';
import {modules,tradeTypes,tradeStatus,overview} from './overview.mjs';
const $=id=>document.getElementById(id),root=$('screen');
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;if(cls)n.className=cls;return n;};
const add=(n,...children)=>{for(const c of children)n.append(c instanceof Node?c:document.createTextNode(String(c??'—')));return n;};
const btn=(t,f,primary=false)=>{const b=E('button',t,'btn'+(primary?' primary':''));b.type='button';b.onclick=f;return b;};
const field=(name,label,value='',type='text')=>{const w=E('label',label),i=E('input');i.name=name;i.type=type;i.value=value??'';if(type!=='checkbox')i.required=true;if(type==='date'&&name==='date'&&state?.company){i.min=state.company.open_from;i.max=state.company.open_to;}if(type==='checkbox') i.checked=!!value;w.append(i);return w;};
const select=(name,label,options,value)=>{const w=E('label',label),i=E('select');i.name=name;i.required=true;for(const [v,t] of options){const o=E('option',t);o.value=v;i.append(o);}if(value!==undefined)i.value=value;w.append(i);return w;};
const money=n=>n==null?'—':new Intl.NumberFormat('en-SA',{style:'currency',currency:'SAR'}).format(n/100);
const labels={home:'الرئيسية',...Object.fromEntries(modules.map(([key,label])=>[key,label]))};
const kind={'Sales Invoice':'فاتورة مبيعات','Purchase Invoice':'فاتورة مشتريات','Sales Return':'إشعار دائن','Purchase Return':'مرتجع مشتريات','Payment Entry':'سند قبض'};
const roles={owner:'مالك المنشأة',accountant:'محاسب',sales:'موظف مبيعات',purchasing:'موظف مشتريات',viewer:'عرض فقط'};
let state,view='home',draft=null,detail=null,message='',busy=false,noticeGeneration=0,loading=false,coordinator=null,completion=null,storageProblem=false,nonFiscalRefresh=false,capacityInfo=null,capacityLoading=false,homeScope='period',searchGeneration=0,searchTimer=null;
const moduleAccess=m=>(!state.entitlement?.managed||state.entitlement.modules.includes(m))&&(!state.roleProfile||state.roleProfile.viewModules.includes(m)&&(state.roleProfile.costs||['sales','pos','inventory'].includes(m)));
const operation=p=>!state.roleProfile||state.roleProfile.operations.includes(p);
const writeAccess=()=>state.entitlement?.canWrite!==false;
const financial=()=>['owner','accountant','viewer'].includes(state.user.role);
const branchRestricted=()=>Array.isArray(state.roleProfile?.branchCodes);
const salesAccess=()=>moduleAccess('sales')&&(financial()||state.user.role==='sales');
const purchaseAccess=()=>moduleAccess('purchasing')&&(financial()||state.user.role==='purchasing');
const activeModules=()=>Object.keys(labels).filter(v=>v!=='home'&&allow(v));
const can=c=>state?.capabilities.includes(c)&&state.entitlement?.canWrite!==false;
const date=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Riyadh'});
const outsidePeriod=d=>state?.company&&(d<state.company.open_from||d>state.company.open_to);
async function api(path,input){const r=await fetch('/api/'+path,input===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});if(r.status===401){location.assign('/login');throw Error('انتهت الجلسة');}const j=await r.json();if(!r.ok){const error=Error(j.error||'تعذر إتمام العملية');error.definitive=[400,403,404,409,422,429].includes(r.status);throw error;}return j;}
const errs={'Fiscal close review changed; prepare again':'تغيّرت نتائج الفحص. أعد التجهيز والمراجعة قبل الاعتماد.','Fiscal close blocked by unresolved errors':'الإقفال موقوف لوجود موانع لم تتم معالجتها.','Fiscal close review acknowledgements required':'يجب استكمال نتائج المراجعة وإثباتاتها لجميع البنود.','Posting period and tax policy are locked after documents':'لا يمكن تغيير تواريخ الفترة أو الضريبة بعد الترحيل. استخدم إدارة الفترات المالية.','Fiscal period revision changed':'تغيرت الفترة النشطة. حدّث الشاشة قبل إعادة المحاولة.','Close open POS shifts before changing the fiscal period':'أغلق جميع ورديات نقاط البيع قبل تغيير الفترة المالية.','Workspace archive capacity reached':'بلغت البيانات حد السعة الآمنة للاستعادة. لم تُرحّل العملية؛ يلزم توسيع التخزين أو خطة الأرشفة.','Insufficient stock':'الكمية المتاحة في المخزون غير كافية','Permission denied':'لا توجد صلاحية لهذا الإجراء','Invalid VAT number format':'الرقم الضريبي غير مطابق للصيغة المطلوبة'};
function lockWrites(value){root.querySelectorAll('button[type=submit]').forEach(b=>b.disabled=value);}
const pendingWrite=()=>!!coordinator?.pending||nonFiscalRefresh||storageProblem;
function showPending(){const s=$('status');if(!s)return;lockWrites(true);s.replaceChildren();
 if(storageProblem){s.append(E('p','تعذر التحقق من سجل العمليات المعلقة. تم إيقاف الترحيل لحماية السجلات.'));return;}
 const confirmed=nonFiscalRefresh||coordinator?.pending?.phase==='confirmed';s.append(E('p',confirmed?'تم ترحيل العملية بنجاح، لكن تعذر تحديث الشاشة. لا تعِد تسجيلها.':'لم تتأكد نتيجة إرسال العملية. لا تنشئ سندًا بديلًا؛ تحقق من العملية نفسها.'));
 s.append(btn(confirmed?'استكمال تحديث الشاشة':'التحقق من نفس العملية',recoverPending,true));}
async function finishMutation(result){if(result.status==='complete'){const after=completion;completion=null;message='تم الحفظ بنجاح';if(after)after();if(view==='home'&&!state.home){try{await load('home');}catch{nonFiscalRefresh=true;showPending();return;}}draw();void refreshUnread();return;}
 if(result.status==='rejected'){completion=null;const s=$('status');if(s)s.textContent=errs[result.error.message]||'تعذر الحفظ: '+result.error.message;return;}
 showPending();}
async function recoverPending(){if(busy||storageProblem)return;busy=true;lockWrites(true);try{if(nonFiscalRefresh){try{await load();nonFiscalRefresh=false;await finishMutation({status:'complete'});}catch{showPending();}}else if(coordinator?.pending)await finishMutation(await coordinator.retry());}finally{busy=false;lockWrites(pendingWrite());}}
async function save(path,input,after){if(busy||loading||pendingWrite())return;if(input.date&&outsidePeriod(input.date)){$('status').textContent='التاريخ خارج الفترة المالية المفتوحة. اختر تاريخًا صالحًا أو افتح فترة جديدة من الإدارة.';return;}busy=true;lockWrites(true);completion=after??null;
 try{if(FISCAL_PATHS.has(path)){if(!coordinator){storageProblem=true;showPending();return;}await finishMutation(await coordinator.submit(path,input));return;}
  try{await api(path,input);}catch(e){completion=null;const s=$('status');if(s)s.textContent=errs[e.message]||'تعذر الحفظ: '+e.message;return;}
  try{await load();await finishMutation({status:'complete'});}catch{nonFiscalRefresh=true;showPending();}
 }finally{busy=false;lockWrites(pendingWrite());}}
async function load(target=view){const next=target==='home'?await api('home',{scope:homeScope}):await api('state');state=next;$('rail-company').textContent=$('top-company').textContent=state.company?.name||'مساحة العمل';$('avatar').textContent=state.user.login.slice(0,1).toUpperCase();}
function section(title,...children){return add(E('section',null,'card workspace-panel'),E('h3',title),...children);}
function table(headers,rows){const t=E('table'),head=E('thead'),tr=E('tr');for(const h of headers)tr.append(E('th',h));head.append(tr);t.append(head);const body=E('tbody');if(!rows.length){const cell=E('td','لا توجد سجلات بعد');cell.colSpan=headers.length;body.append(add(E('tr'),cell));}else for(const row of rows)body.append(add(E('tr'),...row.map(c=>add(E('td'),c??'—'))));t.append(body);return add(E('div',null,'workspace-table'),t);}
function form(fields,onSubmit,title='حفظ'){const f=add(E('form',null,'workspace-form'),...fields),b=btn(title,()=>{},true);b.type='submit';f.append(b);f.onsubmit=e=>{e.preventDefault();onSubmit(Object.fromEntries(new FormData(f)),f);};return f;}
function allow(v){if(!state)return false;if(v==='home'||v==='settings')return true;
 if(['sales','quotes','salesOrders'].includes(v))return salesAccess();if(['purchases','purchaseOrders'].includes(v))return purchaseAccess();if(v==='inventory')return moduleAccess('inventory');
 if(v==='contacts')return ['sales','purchasing','pos','inventory','rental','manufacturing','expenses'].some(moduleAccess);
 if(v==='accounting')return financial()&&!branchRestricted()&&moduleAccess('accounting')&&state.roleProfile?.profits!==false&&state.roleProfile?.costs!==false;
 if(v==='payments')return financial()&&(salesAccess()||purchaseAccess());return false;}
function menuOpen(open){
 $('menu').setAttribute('aria-expanded',String(open));
 $('module-menu').classList.toggle('expanded',open);
 $('scrim').hidden=!open;
}
$('menu').onclick=()=>menuOpen($('menu').getAttribute('aria-expanded')!=='true');
$('scrim').onclick=()=>menuOpen(false);
function moduleLink([key,title,icon],launch){
 const b=E('button',null,launch?'app-icon':'rail-item');
 b.type='button';
 b.dataset.view=key;
 const img=E('img');img.alt='';img.src='/icon'+icon+'.svg';
 const art=add(E('span',null,'orb'),img);
 return add(b,art,E('span',title,'app-title'));
}
function syncNavigation(){
 const home=view==='home'||!state.company;
 document.body.classList.toggle('launcher',home);
 $('module-menu').hidden=home;
 $('menu').hidden=home;
 $('rail-user').textContent=state.user.login+' · '+roles[state.user.role];
 $('rail-links').replaceChildren();
 menuOpen(false);
 if(home)return;
 for(const m of modules){
  if(!allow(m[0]))continue;
  const link=moduleLink(m,false);
  if(m[0]===view){link.classList.add('selected');link.setAttribute('aria-current','page');}
  $('rail-links').append(link);
 }
}
function closeSearch(){++searchGeneration;clearTimeout(searchTimer);const q=$('global-search');q.value='';q.setAttribute('aria-expanded','false');$('search-results').hidden=true;$('search-clear').hidden=true;}
function normalized(v){return String(v).normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').toLowerCase().trim();}
function renderSearch(){if(!state)return;const input=$('global-search'),q=normalized(input.value),box=$('search-results'),generation=++searchGeneration;clearTimeout(searchTimer);box.replaceChildren();$('search-clear').hidden=!q;box.hidden=!q;input.setAttribute('aria-expanded',String(!!q));if(!q)return;
 const moduleResults=['home',...activeModules()].filter(v=>normalized(labels[v]+' '+v).includes(q));for(const v of moduleResults){const b=btn(labels[v],()=>{void go(v);closeSearch();});b.className='search-result';box.append(b);}
 if(!moduleResults.length)box.append(E('p','لا توجد وحدات مطابقة متاحة لحسابك'));
 if(q.length<2||!state.company)return;
 const records=E('div',null,'search-records');box.append(records);searchTimer=setTimeout(async()=>{try{const r=await api('home',{query:input.value.trim()});if(generation!==searchGeneration||!records.isConnected)return;const visible=r.results.filter(x=>allow(x.view));if(!visible.length){records.append(E('small','لا توجد مستندات مطابقة'));return;}records.append(E('small','المستندات'));for(const x of visible){const b=btn('',()=>{void go(x.view,x.id);closeSearch();});b.className='search-result record-search';b.append(E('strong',x.id),E('span',labels[x.view]+' · '+x.party+' · '+x.date));records.append(b);}}catch{if(generation===searchGeneration&&records.isConnected)records.append(E('small','تعذر البحث في المستندات. حاول مجددًا.'));}},220);
}
function notifyButton(){if(!state)return;$('notice-button').hidden=!state.company||!operation('notifications');if($('notice-button').hidden)closeNotices();}
async function refreshUnread(){if(!state?.company||!operation('notifications'))return;const generation=noticeGeneration;try{const feed=await api('notifications',{includeMuted:false,includeDismissed:false,limit:1});if(generation!==noticeGeneration)return;const count=$('notice-count');count.hidden=!feed.unread;count.textContent=feed.unread>99?'99+':String(feed.unread);}catch{}}

function closeNotices(){++noticeGeneration;$('notice-panel').hidden=true;$('notice-button').setAttribute('aria-expanded','false');}
async function showNotices(before=null){const generation=++noticeGeneration,panel=$('notice-panel');panel.hidden=false;$('notice-button').setAttribute('aria-expanded','true');panel.replaceChildren(E('h3','الإشعارات'),E('p','جارٍ التحميل…'));try{const feed=await api('notifications',{includeMuted:false,includeDismissed:false,limit:10,before});if(generation!==noticeGeneration)return;const count=$('notice-count');count.hidden=!feed.unread;count.textContent=feed.unread>99?'99+':String(feed.unread);panel.replaceChildren(add(E('div',null,'notice-head'),E('h3','الإشعارات'),btn('إغلاق',closeNotices)));if(!feed.entries.length)panel.append(E('p','لا توجد إشعارات جديدة'));for(const n of feed.entries){const row=add(E('article',null,'notice-row'+(n.status==='Unread'?' unread':'')),add(E('div',null,'notice-label'),E('strong',n.titleAr),E('span',({Urgent:'عاجل',Warning:'تنبيه',Info:'معلومة'})[n.priority]||'إشعار','notice-priority '+String(n.priority).toLowerCase())),E('small',new Date(n.created).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh'})));if(n.sourceType==='StockLow'&&n.business?.target&&n.business?.fact){row.append(E('small','الصنف '+n.business.target.item+' · المستودع '+n.business.target.warehouse+' · الكمية '+n.business.fact.quantity));if(allow('inventory'))row.append(btn('فتح المخزون',()=>void go('inventory')));}if(n.status==='Unread'&&operation('notification-mark')&&writeAccess())row.append(btn('تحديد كمقروء',async()=>{try{await api('notification-mark',{requestId:'REQ-'+crypto.randomUUID(),notice:n.id,state:'Read'});await showNotices(before);}catch(e){row.append(E('p','تعذر تحديث الإشعار'));}}));panel.append(row);}if(feed.nextBefore)panel.append(btn('الإشعارات الأقدم',()=>showNotices(feed.nextBefore)));if(before)panel.append(btn('الأحدث',()=>showNotices()));}catch(e){if(generation===noticeGeneration)panel.replaceChildren(E('h3','الإشعارات'),E('p','تعذر تحميل الإشعارات'),btn('إعادة المحاولة',()=>showNotices()));}}

async function go(v,recordId=null){if(!state||!allow(v)||busy||loading||pendingWrite())return;if(draft&&!confirm('مغادرة المستند غير المحفوظ؟'))return;const prev=view,oldState=state;loading=true;root.setAttribute('aria-busy','true');lockWrites(true);$('refresh').disabled=true;const status=$('status');if(status)status.textContent='جارٍ فتح '+labels[v]+'…';closeSearch();closeNotices();try{if(v!==view||recordId)await load(v);if(!allow(v)){await load('home');view='home';draft=null;detail=null;message='لم تعد هذه الوحدة متاحة لحسابك.';draw();return;}view=v;draft=null;detail=recordId?[...state.documents,...state.commercial].find(r=>r.id===recordId)??null:null;message=recordId&&!detail?'لم يعد المستند متاحًا في هذه الشاشة.':'';draw();window.scrollTo(0,0);}catch(e){view=prev;state=oldState;if(status?.isConnected)status.textContent='تعذر فتح '+labels[v]+'، أعد المحاولة.';}finally{loading=false;root.setAttribute('aria-busy','false');$('refresh').disabled=false;lockWrites(pendingWrite());}}
function heading(title,subtitle,action){const h=add(E('div',null,'pagehead'),add(E('div'),E('h1',title),E('p',subtitle)));if(action)h.append(add(E('div',null,'actions'),action));return h;}
function optional(n){n.querySelector('input').required=false;return n;}
function companyForm(){const c=state.company||{},year=new Date().getFullYear();return form([field('name','اسم المنشأة',c.name),field('legalName','الاسم القانوني',c.legal_name),optional(field('vat','الرقم الضريبي',c.vat)),optional(field('city','المدينة',c.city)),field('openFrom','بداية الفترة',c.open_from||year+'-01-01','date'),field('openTo','نهاية الفترة',c.open_to||year+'-12-31','date'),select('taxRateBps','المعدل الضريبي العام',[['0','0%'],['1500','15%']],String(c.tax_bps??1500))],v=>save('company',{...v,taxRateBps:Number(v.taxRateBps)},()=>{view='home';}));}
async function fiscalDueBanner(banner){if(!state?.company||!can('profile'))return;const out=outsidePeriod(date()),warning=out?'تنبيه: تاريخ اليوم خارج الفترة المالية المفتوحة. لا يتم تغيير التاريخ تلقائيًا. ':'';try{const r=await api('fiscal-periods');if(!banner.isConnected)return;const due=r.periods.filter(p=>!p.financiallyClosed&&p.to<date());if(!due.length&&!out)return;banner.hidden=false;const prepared=(r.preparations??[]).filter(p=>due.some(d=>d.id===p.period));banner.replaceChildren(E('p',warning+(due.length?'توجد '+due.length+' فترة انتهت ولم تعتمد مراجعة إقفالها. '+(prepared.length?'تم إنشاء تجهيز آلي أولي.':'يتم تجهيز الفحص آليًا عند المراجعة.'):'راجع إدارة الفترات المالية.')),btn(due.length?'تجهيز الإقفال ومراجعة التنبيهات':'إدارة الفترات المالية',()=>void go('settings'),true));}catch{if(banner.isConnected){banner.hidden=false;banner.textContent=warning+'تعذر التحقق من حالة الإقفال السنوي. راجع إدارة الفترات المالية.';}}}
function home(){
 const today=new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Riyadh'}).format(new Date());
 const title=add(E('div',null,'launch-title'),add(E('div'),E('h1','مساحة العمل'),E('p',state.company.name+' · '+roles[state.user.role])),E('time',today));
 const grid=E('nav',null,'modulegrid');grid.setAttribute('aria-label','وحدات النظام');for(const m of modules)if(allow(m[0]))grid.append(moduleLink(m,true));root.append(title,grid);
 const due=E('div',null,'fiscal-due-banner');due.hidden=true;root.append(due);void fiscalDueBanner(due);
 const data=state.home;if(!data)return;
 const scope=select('scope','نطاق الملخص',[['period','الفترة المالية الحالية'],['today','اليوم'],['month','الشهر الحالي حتى اليوم'],['all','جميع الفترات']],data.scope);
 scope.querySelector('select').onchange=async e=>{if(busy||loading||pendingWrite())return;const prior=homeScope;homeScope=e.target.value;loading=true;e.target.disabled=true;try{await load('home');draw();}catch{homeScope=prior;e.target.value=prior;const status=$('status');if(status)status.textContent='تعذر تحديث الملخص؛ بقيت البيانات السابقة كما هي.';}finally{loading=false;e.target.disabled=false;}};
 const period=data.from?data.from+' — '+data.to:'جميع الفترات المسجلة';
 const dashboard=E('section',null,'home-dashboard');dashboard.append(add(E('div',null,'home-dashboard-head'),add(E('div'),E('h2','نظرة على الأعمال'),E('p',period+' · الأعداد والقيم من السجلات المصرح بها فقط')),scope));
 const cards=E('div',null,'home-metrics home-summary-grid');
 for(const x of data.cards.filter(c=>allow(c.view))){const b=btn('',()=>void go(x.view));b.className='home-metric';b.append(add(E('span',null,'home-metric-copy'),E('span',x.label),E('strong',String(x.count)),E('small',x.catalog?'كل السجلات':x.amountMinor===undefined?'في النطاق المحدد':x.amountMinor===null?'تعذر جمع الإجمالي':money(x.amountMinor)+' · إجمالي الفواتير قبل المرتجعات')));cards.append(b);}
 if(cards.children.length)dashboard.append(cards);
 const recent=E('div',null,'home-recent');recent.append(E('h3','أحدث المستندات'),E('p','إفتح المستند مباشرة من سجله الأصلي.'));
 if(!data.recent.length)recent.append(E('p','لا توجد مستندات في النطاق المحدد.','home-empty'));
 else for(const row of data.recent.filter(r=>allow(r.view))){const b=btn('',()=>void go(row.view,row.id));b.className='home-recent-row';const icon=E('img');icon.alt='';icon.src='/icon'+(modules.find(m=>m[0]===row.view)?.[2]??0)+'.svg';b.append(icon,add(E('span'),E('strong',row.id),E('small',row.party+' · '+(kind[row.kind]||labels[row.view]))),add(E('span',null,'recent-end'),E('strong',money(row.totalMinor)),E('small',row.date)),E('span','‹','recent-arrow'));recent.append(b);}
 dashboard.append(recent);root.append(dashboard);
}
function summaryStrip(){
 const metrics=overview(view,state,money);
 if(!metrics.length)return;
 const section=E('section',null,'insights');
 section.setAttribute('aria-label','ملخص '+labels[view]+' حسب السجلات المتاحة');
 for(const [name,value] of metrics){
  const n=E('strong',value??'—');n.dir='auto';
  section.append(add(E('div'),E('span',name),n));
 }
 root.querySelector('.pagehead')?.after(section);
}
function startDraft(type){
 draft={kind:type,requestId:'REQ-'+crypto.randomUUID(),date:date(),party:'',lines:[{item:'',quantity:'1',unitPrice:'0'}],discount:'0',included:false};
 if(tradeTypes[view])draft.original=null;
 detail=null;draw();
}
function tradeList(){
 const type=tradeTypes[view],purchase=view==='purchaseOrders',q=view==='quotes';
 const canCreate=can(purchase?'purchasing':'sales')&&operation('trade');
 const action=canCreate&&!draft&&!detail?btn(q?'عرض سعر جديد':purchase?'أمر شراء جديد':'أمر بيع جديد',()=>startDraft(type),true):null;
 root.append(heading(labels[view],q?'العروض وقيمتها وحالة التحويل إلى أوامر بيع':'متابعة التنفيذ والفوترة المباشرة',action));
 if(draft){invoiceForm();return;}
 if(detail){
  const d=detail,c=d.calculation;
  const panel=section(d.id,E('p',d.party.name+' · '+d.date+' · '+tradeStatus(d)),
    table(['الصنف','الكمية','سعر الوحدة','المستودع'],d.lines.map(l=>[l.name,l.quantity,l.unitPrice,l.warehouse])),
    table(['الخصم','الصافي','الضريبة','الإجمالي'],[[money(c.discountMinor),money(c.netMinor),money(c.taxMinor),money(c.totalMinor)]]));
  for(const id of [d.original,d.linkedOrder,d.linkedInvoice].filter(Boolean)){
   const record=state.commercial.find(r=>r.id===id)??state.documents.find(r=>r.id===id);
   const target=record&&({'Quotation':'quotes','Sales Order':'salesOrders','Purchase Order':'purchaseOrders','Sales Invoice':'sales','Purchase Invoice':'purchases'})[record.kind];
   if(target&&allow(target))panel.append(btn('عرض المستند المرتبط · '+id,()=>{
    if(busy||loading||pendingWrite())return;
    void go(target,record.id);
   }));
  }
  if(d.fulfillment?.length)panel.append(table(['التاريخ','المستند','الحركة'],d.fulfillment.map(x=>[x.date,x.doc,x.event])));
  panel.append(btn('رجوع',()=>{detail=null;draw();}));
  root.append(panel);
  const invoiceAllowed=!q&&can(purchase?'purchasing':'sales')&&operation('trade-invoice')&&!d.linkedInvoice&&!d.fulfillment?.length;
  if((q&&canCreate&&!d.linkedOrder)||invoiceAllowed){
   const label=q?'تحويل إلى أمر بيع':'ترحيل فاتورة كاملة';
   const day=field('date','تاريخ المستند الجديد',date(),'date');
   day.querySelector('input').min=d.date>state.company.open_from?d.date:state.company.open_from;
   root.append(section(label,form([day],v=>{
    if(!confirm(label+' · '+d.id+' · '+money(c.totalMinor)+'؟'))return;
    const requestId='REQ-'+crypto.randomUUID();
    if(q){
     const {party,lines,discount,included}=d.command;
     save('trade',{kind:'Sales Order',requestId,party,lines,discount,included,original:d.id,date:v.date},()=>{detail=null;view='salesOrders';});
    }else save('trade-invoice',{order:d.id,date:v.date,requestId},()=>{detail=null;view=purchase?'purchases':'sales';});
   },label)));
  }
  return;
 }
 const docs=state.commercial.filter(d=>d.kind===type),find=E('input',null,'workspace-input'),box=E('div');
 find.placeholder='بحث بالرقم أو الجهة أو الحالة';find.type='search';find.setAttribute('aria-label',find.placeholder);
 const update=()=>box.replaceChildren(table(['الرقم','التاريخ','الجهة','الإجمالي','الحالة',q?'أمر البيع':'الفاتورة المباشرة',''],
  docs.filter(d=>normalized([d.id,d.party.name,tradeStatus(d),d.linkedOrder,d.linkedInvoice].join(' ')).includes(normalized(find.value)))
  .map(d=>[d.id,d.date,d.party.name,money(d.calculation.totalMinor),E('span',tradeStatus(d),'pill'),q?d.linkedOrder:d.linkedInvoice,btn('فتح',()=>{detail=d;draw();})])));
 find.oninput=update;update();root.append(section('السجل',find,box));
}
function contacts(){root.append(heading(labels.contacts,'سجل موحد للعملاء والموردين'));if(can('master')&&operation('party'))root.append(section('إضافة أو تحديث جهة',form([field('code','رمز الجهة'),select('kind','النوع',[['Customer','عميل'],['Supplier','مورد']]),field('name','الاسم'),optional(field('vat','الرقم الضريبي')),optional(field('city','المدينة'))],v=>save('party',v))));root.append(section('جهات الاتصال',table(['الرمز','النوع','الاسم','الرقم الضريبي','المدينة'],state.parties.map(p=>[p.code,p.kind==='Customer'?'عميل':'مورد',p.name,p.vat,p.city]))));}
function inventory(){root.append(heading(labels.inventory,'الأصناف والمستودعات والأرصدة المحسوبة من الحركات'));if(can('master')&&operation('item'))root.append(section('إضافة صنف',form([field('code','الرمز'),field('name','الاسم'),select('type','نوع الصنف',[['stock','مخزني (وحدات صحيحة)'],['service','خدمة']]),select('warehouse','المستودع',state.warehouses.map(w=>[w.code,w.name]))],v=>save('item',{code:v.code,name:v.name,stock:v.type==='stock',wholeUnit:v.type==='stock',warehouse:v.type==='stock'?v.warehouse:''}))));if(can('master')&&operation('warehouse'))root.append(section('المستودعات',form([field('code','الرمز'),field('name','الاسم')],v=>save('warehouse',v)),table(['الرمز','الاسم'],state.warehouses.map(w=>[w.code,w.name]))));root.append(section('الأصناف',table(['الرمز','الاسم','النوع','المستودع'],state.items.map(i=>[i.code,i.name,i.stock?'مخزني':'خدمة',i.warehouse]))),section('رصيد المخزون',table(['الصنف','المستودع','الكمية','القيمة'],state.stocks.map(s=>[s.item,s.warehouse,s.qty,money(s.value)]))));}
function invoiceList(sales){const type=sales?'Sales Invoice':'Purchase Invoice',has=can(sales?'sales':'purchasing')&&operation('invoice');root.append(heading(labels[view],'الفواتير والمرتجعات المترابطة',has&&!draft&&!detail?btn('فاتورة جديدة',()=>startDraft(type),true):null));if(draft){invoiceForm();return;}if(detail){documentDetail(detail);return;}const find=E('input',null,'workspace-input');find.placeholder='بحث برقم المستند أو الجهة';const box=E('div'),rows=state.documents.filter(d=>d.kind===type||d.kind===(sales?'Sales Return':'Purchase Return'));const update=()=>{box.replaceChildren(table(['الرقم','النوع','التاريخ','الجهة','الإجمالي','المتبقي',''],rows.filter(d=>(d.id+' '+d.party.name).toLowerCase().includes(find.value.toLowerCase())).map(d=>[d.id,kind[d.kind],d.date,d.party.name,money(d.calculation?.totalMinor),money(d.outstanding),btn('فتح',()=>{detail=d;draw();})])));};find.oninput=update;update();root.append(section('السجل',find,box));}
function invoiceForm(){const d=draft,sales=!['Purchase Invoice','Purchase Order'].includes(d.kind);if(!state.items.length||!state.parties.some(p=>p.kind===(sales?'Customer':'Supplier'))){root.append(section('استكمل البيانات أولاً',E('p','يلزم إضافة جهة وصنف من الوحدات ذات العلاقة.'),btn('الجهات',()=>go('contacts')),btn('الأصناف',()=>go('inventory'))));return;}const f=E('form',null,'workspace-form'),party=select('party','الجهة',[['','اختر الجهة'],...state.parties.filter(p=>p.kind===(sales?'Customer':'Supplier')).map(p=>[p.code,p.name])],d.party),day=field('date','التاريخ',d.date,'date'),discount=field('discount','الخصم',d.discount),tax=select('included','الأسعار',[['false','غير شاملة الضريبة'],['true','شاملة الضريبة']],String(d.included));
if(state.roleProfile?.discounts===false)discount.querySelector('input').readOnly=true;
for(const n of [party,day,discount,tax])n.querySelector('input,select').onchange=e=>{const k=e.target.name;d[k]=k==='included'?e.target.value==='true':e.target.value;};f.append(party,day,discount,tax);
const lines=table(['الصنف','الكمية','سعر الوحدة',''],d.lines.map((r,i)=>{const item=select('item','',[['','اختر الصنف'],...state.items.map(x=>[x.code,x.name])],r.item).querySelector('select'),q=field('quantity','',r.quantity).querySelector('input'),p=field('unitPrice','',r.unitPrice).querySelector('input');item.onchange=()=>r.item=item.value;q.oninput=()=>r.quantity=q.value;p.oninput=()=>r.unitPrice=p.value;return [item,q,p,btn('حذف',()=>{if(d.lines.length>1){d.lines.splice(i,1);draw();}})];}));lines.classList.add('wide');f.append(lines,btn('إضافة بند',()=>{if(d.lines.length<100){d.lines.push({item:'',quantity:'1',unitPrice:'0'});draw();}}));const submit=btn(tradeTypes[view]?'حفظ المستند':'ترحيل وحفظ',()=>{},true);submit.type='submit';f.append(submit,btn('إلغاء',()=>{draft=null;draw();}));f.onsubmit=e=>{e.preventDefault();const data={...d,lines:d.lines.map(r=>{const i=state.items.find(x=>x.code===r.item);return {...r,...(i?.stock?{warehouse:i.warehouse}:{})};})};save(tradeTypes[view]?'trade':'invoice',data,()=>draft=null);};root.append(section('بيانات المستند',f));}
function documentDetail(d){root.append(section(d.id,E('p',kind[d.kind]+' · '+d.party.name+' · '+d.date),table(['الصنف','الكمية','السعر'],d.lines.map(l=>[l.name,l.quantity,l.unitPrice])),table(['الصافي','الضريبة','الإجمالي','المتبقي'],[[money(d.calculation.netMinor),money(d.calculation.taxMinor),money(d.calculation.totalMinor),money(d.outstanding)]]),btn('معاينة وطباعة',()=>window.open('/api/print/'+encodeURIComponent(d.id),'_blank','noopener')),btn('رجوع',()=>{detail=null;draw();})));if(d.gl.length)root.append(section('القيود المرتبطة',table(['الحساب','مدين','دائن'],d.gl.map(g=>[g.account,money(g.debit),money(g.credit)]))));if(can('return')&&operation('return')&&!d.fulfillmentLinked&&['Sales Invoice','Purchase Invoice'].includes(d.kind)){const fields=d.lines.map((l,i)=>field('line'+i,l.name+' · '+l.quantity,'0'));root.append(section('إشعار تصحيح / مرتجع',form([field('date','التاريخ',date(),'date'),...fields],v=>{const lines=d.lines.map((_,i)=>({originalLineIndex:i,quantity:v['line'+i]})).filter(x=>Number(x.quantity)>0);save('return',{requestId:'REQ-'+crypto.randomUUID(),original:d.id,date:v.date,lines},()=>detail=null);},'ترحيل المرتجع')));}}
function accounting(){root.append(heading(labels.accounting,'ميزان المراجعة استنادًا إلى القيود المرحلة'),section('ميزان المراجعة',table(['الحساب','مدين','دائن'],[...state.ledger.map(l=>[l.account,money(l.debit),money(l.credit)]),['الإجمالي',money(state.ledger.reduce((n,l)=>n+l.debit,0)),money(state.ledger.reduce((n,l)=>n+l.credit,0))]])));}
function payments(){
 root.append(heading(labels.payments,'سندات القبض والصرف المرتبطة بالفواتير، وترحيل القيود مباشرة'));
 const receipts=state.documents.filter(d=>d.kind==='Sales Invoice'&&d.outstanding>0),payables=state.documents.filter(d=>d.kind==='Purchase Invoice'&&d.outstanding>0);
 function paymentForm(invoices,path,title){
  return section(title,form([select('invoice','الفاتورة',invoices.map(d=>[d.id,d.id+' · '+d.party.name+' · '+money(d.outstanding)])),field('date','التاريخ',date(),'date'),field('amount','المبلغ بالريال')],v=>{
   if(!/^\d+(\.\d{1,2})?$/.test(v.amount)){$('status').textContent='أدخل مبلغًا صحيحًا حتى منزلتين';return;}
   const [a,b='']=v.amount.split('.'),amountMinor=Number(a)*100+Number(b.padEnd(2,'0'));
   save(path,{requestId:'REQ-'+crypto.randomUUID(),invoice:v.invoice,date:v.date,amountMinor});
  },path==='receipt'?'ترحيل سند القبض':'ترحيل سند الصرف'));
 }
 if(can('receipt')&&operation('receipt')&&receipts.length)root.append(paymentForm(receipts,'receipt','سند قبض جديد'));
 if(can('supplierPayment')&&operation('supplier-payment')&&payables.length)root.append(paymentForm(payables,'supplier-payment','سند صرف جديد'));
 root.append(section('السندات',table(['الرقم','النوع','التاريخ','الجهة','مرجع الفاتورة','المبلغ',''],state.documents.filter(d=>d.kind==='Payment Entry').map(d=>[d.id,d.paymentType==='Pay'?'صرف':'قبض',d.date,d.party.name,d.original,money(d.amountMinor),btn('معاينة وطباعة',()=>window.open('/api/print/'+encodeURIComponent(d.id),'_blank','noopener'))]))));
}
function backupPanel(recover=false){
 const status=E('p','', 'workspace-status'),pass=field('passphrase','عبارة حماية النسخة (16 حرفًا فأكثر)','','password');
 const passInput=pass.querySelector('input');passInput.minLength=16;passInput.maxLength=256;passInput.autocomplete='new-password';
 if(recover){
  const file=field('archive','ملف النسخة المشفرة','','file');file.querySelector('input').accept='.nextbackup,application/json';
  return section('استعادة نسخة محفوظة',E('p','الاستعادة لمساحة جديدة فارغة فقط، ولا تستبدل أي بيانات. لن تتغير بيانات الحساب والمستخدمين، ولا يُستعاد مفتاح الدخول. يدعم الاستيراد المرحلي حتى 16 ميغابايت من البيانات غير المشفرة، ويمكن إعادة المحاولة دون تكرار السجلات.'),status,form([file,pass],async(_,f)=>{
   if(busy)return;busy=true;const b=f.querySelector('button[type=submit]');b.disabled=true;
   try{const {uploadRecoveryArchive,RESTORE_MAX_ENCRYPTED}=await import('/restore-client.mjs');const chosen=f.elements.archive.files[0];if(!chosen||chosen.size>RESTORE_MAX_ENCRYPTED)throw Error('حجم ملف الاستعادة يتجاوز الحد الحالي');status.textContent='جارٍ فك التشفير والتحقق من البيانات…';
    const {decryptWorkspaceArchive}=await import('/archive-crypto.mjs'),raw=await decryptWorkspaceArchive(await chosen.text(),passInput.value);passInput.value='';
    const result=await uploadRecoveryArchive(raw,api,(done,total)=>{status.textContent='جارٍ نقل أجزاء النسخة والتحقق منها: '+done+' / '+total;});status.textContent='تمت الاستعادة بنجاح. جارٍ تحديث الشاشة…';try{await load();}catch{nonFiscalRefresh=true;showPending();status.textContent='تمت الاستعادة بنجاح، لكن تعذر تحديث الشاشة. استخدم زر التحديث، ولا تُعد الاستيراد.';return;}view='home';message='تمت الاستعادة والتحقق من '+result.result.restored+' مستند؛ لم تتغير مساحة المصدر';draw();
   }catch(e){status.textContent='تعذرت الاستعادة: '+e.message;}finally{passInput.value='';busy=false;b.disabled=false;}
  },'استعادة والتحقق'),btn('إلغاء جلسة استعادة معلقة',async()=>{if(busy||!confirm('إلغاء الأجزاء المرفوعة من محاولة الاستعادة فقط؟ لن تحذف هذه العملية أي بيانات أعمال.'))return;try{await api('restore-stage-abort',{});status.textContent='تم إلغاء جلسة الاستعادة المعلقة.';}catch(e){status.textContent='تعذر إلغاء الجلسة: '+e.message;}}));
 }
 const repeat=field('repeat','تأكيد عبارة الحماية','','password');repeat.querySelector('input').autocomplete='new-password';
 return section('نسخة احتياطية مشفرة',E('p','تحفظ جميع سجلات هذه المساحة دون مفاتيح الدخول. التشفير على متصفحك؛ احتفظ بعبارة الحماية والملف في مكانين آمنين. الاستعادة المرحلية إلى حساب مالك جديد فارغ متاحة للنسخ حتى 16 ميغابايت.'),status,form([pass,repeat],async(v,f)=>{
  if(busy)return;busy=true;const b=f.querySelector('button[type=submit]');b.disabled=true;
  try{if(v.passphrase!==v.repeat)throw Error('عبارتا الحماية غير متطابقتين');status.textContent='جارٍ إعداد النسخة والتحقق…';const res=await fetch('/api/export');if(!res.ok)throw Error('تعذر تصدير البيانات');
   const raw=await res.text(),{encryptWorkspaceArchive}=await import('/archive-crypto.mjs'),encrypted=await encryptWorkspaceArchive(raw,v.passphrase),url=URL.createObjectURL(new Blob([encrypted],{type:'application/json'}));const link=E('a');link.href=url;link.download='NEXT-'+new Date().toISOString().slice(0,10)+'.nextbackup';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);status.textContent='تم إعداد النسخة المشفرة وتنزيلها. احتفظ بها وعبارة الحماية.';
  }catch(e){status.textContent='تعذر إنشاء النسخة: '+e.message;}finally{passInput.value='';repeat.querySelector('input').value='';busy=false;b.disabled=false;}
 },'تنزيل نسخة مشفرة'));
}
function capacityText(v){const mb=n=>(n/1024/1024).toFixed(2);return 'استخدام بيانات الأرشيف: '+mb(v.usedBytes)+' من '+mb(v.budgetBytes)+' ميغابايت. '+(v.warning?'تنبيه: اقتربت السعة من الحد الآمن للاستعادة.':'السعة الحالية ضمن الحد الآمن.');}
function displayCapacity(){const banner=$('capacity-warning'),status=$('capacity-details');if(banner){banner.hidden=!capacityInfo?.warning;if(capacityInfo?.warning)banner.textContent=capacityText(capacityInfo);}if(status)status.textContent=capacityInfo?capacityText(capacityInfo):'جارٍ التحقق من السعة…';}
async function refreshCapacity(){if(!state?.capabilities.includes('backup')||!operation('export')||capacityLoading)return;capacityLoading=true;try{capacityInfo=await api('capacity');displayCapacity();}catch{const status=$('capacity-details');if(status)status.textContent='تعذر التحقق من السعة';}finally{capacityLoading=false;}}
function capacityPanel(){const status=E('p',capacityInfo?capacityText(capacityInfo):'جارٍ التحقق من السعة…');status.id='capacity-details';return section('سعة البيانات والاستعادة',status);}
function fiscalPanel(){
 const box=E('div',null,'fiscal-period-list'),details=E('div',null,'fiscal-period-detail');const panel=section('إدارة السنوات والفترات المالية',E('p','تفعيل فترة جديدة لا ينشئ أرصدة افتتاحية مكررة. الإقفال إجراء مستقل ومعتمد ينقل صافي الربح أو الخسارة إلى الأرباح المبقاة.','field-note'),box,details);box.textContent='جارٍ تحميل الفترات…';
 async function balance(p){details.replaceChildren(E('p','جارٍ احتساب الأرصدة من القيود…'));try{const balance=await api('fiscal-balance',{period:p.id});if(!details.isConnected)return;const rows=balance.rows;let page=1;const target=E('div'),pager=E('div',null,'pagination');function list(){const max=Math.max(1,Math.ceil(rows.length/50));page=Math.max(1,Math.min(page,max));const displayed=rows.slice((page-1)*50,page*50);target.replaceChildren(table(['الحساب','افتتاحي مدين','افتتاحي دائن','حركة مدين','حركة دائن','ختامي مدين','ختامي دائن'],displayed.map(r=>[r.account,money(r.openingDebit),money(r.openingCredit),money(r.debit),money(r.credit),money(r.endingDebit),money(r.endingCredit)])));pager.replaceChildren(btn('السابق',()=>{page--;list();}),E('span',page+' / '+max),btn('التالي',()=>{page++;list();}));pager.firstChild.disabled=page===1;pager.lastChild.disabled=page===max;}list();const total=k=>money(rows.reduce((n,r)=>n+r[k],0));details.replaceChildren(section('الأرصدة الفعلية · '+p.from+' / '+p.to,table(['افتتاحي مدين','افتتاحي دائن','حركة مدين','حركة دائن','ختامي مدين','ختامي دائن'],[[...['openingDebit','openingCredit','debit','credit','endingDebit','endingCredit'].map(total)]]),target,pager,btn('إغلاق العرض',()=>details.replaceChildren())));}catch(e){details.textContent='تعذر احتساب الأرصدة: '+e.message;}}
 async function preview(p,mode='automatic'){
  details.replaceChildren(E('p','جارٍ تجهيز مراجعة الإقفال وفحص السجلات والتسويات…'));
  try{const result=await api('fiscal-close-preview',{period:p.id});if(!details.isConnected)return;const checks=result.review.checks,review=checks.filter(c=>c.status==='REVIEW'),labelsStatus={PASS:'مجتاز',BLOCK:'مانع للإقفال',REVIEW:'يتطلب مراجعة',NOT_APPLICABLE:'لا ينطبق'},net=result.plan.netMinor;
   const checkList=E('div',null,'close-checks');for(const c of checks){const label=E('span',labelsStatus[c.status],'close-badge '+c.status.toLowerCase()),item=add(E('article',null,'close-check'),add(E('div',null,'close-check-head'),E('strong',c.titleAr),label),E('p',c.detail));const m=c.metrics??{};const facts=[];for(const [k,name] of [['count','عدد الحالات'],['open','وردية مفتوحة'],['variances','فروقات'],['pendingStatements','بنود كشوف معلقة'],['pendingLedgerLegs','قيود بنكية معلقة'],['differenceMinor','الفرق'],['amountMinor','المبلغ'],['statementAmountMinor','مبالغ الكشوف'],['ledgerAmountMinor','مبالغ القيود'],['invalidDocuments','مستندات غير مطابقة'],['invalidLayers','طبقات غير مطابقة']])if(Number.isSafeInteger(m[k]))facts.push(name+': '+(k.endsWith('Minor')?money(m[k]):m[k]));if(facts.length)item.append(E('small',facts.join(' · ')));if(Array.isArray(m.refs)&&m.refs.length)item.append(E('small','مراجع للفحص: '+m.refs.join('، ')));if(c.status==='BLOCK'){const target={GL:'accounting',ARAP:'payments',STOCK:'inventory'}[c.id];if(target&&allow(target))item.append(btn('انتقال للفحص',()=>go(target)));}checkList.append(item);}
   const plans=E('details',null,'close-journal-plan');plans.append(E('summary','معاينة قيد الإقفال المحسوب ('+result.plan.batches.length+')'),table(['القيد','الحساب','مدين','دائن'],result.plan.batches.flatMap((batch,i)=>batch.map(l=>[i+1,(state.chart.find(a=>a.code===l.account)?.name??l.account)+' · '+l.account,money(l.debit),money(l.credit)]))));
   const headingPanel=section('تجهيز الإقفال · '+p.id,E('p',mode==='automatic'?'تجهيز وفحص تلقائي دون ترحيل':'مراجعة يدوية موجهة دون ترحيل'),E('p','النتيجة: '+checks.filter(c=>c.status==='PASS').length+' مجتاز · '+result.blockers+' مانع · '+review.length+' يتطلب مراجعة'),E('p',(net>=0?'صافي الربح المحسوب: ':'صافي الخسارة المحسوبة: ')+money(Math.abs(net))),checkList,plans);
   if(!result.eligible)headingPanel.append(E('p','جهّز المراجعة الآن. للاعتماد افتح الفترة التالية أولاً وأقفل الفترات السابقة بالترتيب.','workspace-status'));
   if(result.blockers)headingPanel.append(E('p','الإقفال موقوف حتى معالجة جميع الموانع وإعادة الفحص.','workspace-status'));
   if(result.canApprove){const fields=[select('reportingFramework','إطار التقرير المالي المعتمد للمنشأة',[['','اختر الإطار بعد التحقق من أهلية المنشأة'],['SA_IFRS_FULL','المعايير الدولية الكاملة المعتمدة في السعودية'],['SA_IFRS_SME','معيار المنشآت الصغيرة والمتوسطة المعتمد في السعودية'],['OTHER_APPLICABLE','إطار نظامي آخر موثق']])];for(const c of review){const reason=field('reason_'+c.id,'نتيجة المراجعة: '+c.titleAr),evidence=field('evidence_'+c.id,'مرجع الإثبات أو سبب عدم الانطباق');reason.querySelector('input').minLength=8;reason.querySelector('input').maxLength=500;evidence.querySelector('input').minLength=3;evidence.querySelector('input').maxLength=300;fields.push(reason,evidence);}const confirmForm=form(fields,values=>{if(!confirm('أقر بمراجعة البنود والإثباتات واعتماد الإقفال النهائي. لا يمكن إعادة تفعيل هذه الفترة.'))return;const acknowledgements=review.map(c=>({id:c.id,reason:values['reason_'+c.id],evidence:values['evidence_'+c.id]}));save('fiscal-close',{requestId:'REQ-'+crypto.randomUUID(),expectedRevision:result.revision,period:p.id,expectedPlan:result.expectedPlan,reviewMode:mode,reportingFramework:values.reportingFramework,expectedChecks:result.expectedChecks,acknowledgements});},'اعتماد الإقفال النهائي');headingPanel.append(E('h4','إثباتات المراجعة الإلزامية'),E('p','أدخل نتيجة المراجعة ومرجع الإثبات لكل بند. لا تُعتمد أرصدة أو تسويات خارجية لم تُفحص.','field-note'),confirmForm);}
   headingPanel.append(btn('إعادة الفحص',()=>preview(p,mode)),btn(mode==='automatic'?'مراجعة يدوية موجهة':'التجهيز التلقائي',()=>preview(p,mode==='automatic'?'manual':'automatic')),btn('إغلاق العرض',()=>details.replaceChildren()));details.replaceChildren(headingPanel);if(pendingWrite())lockWrites(true);
  }catch(e){details.textContent='تعذرت معاينة الإقفال: '+e.message;}}
 api('fiscal-periods').then(data=>{if(!box.isConnected)return;const active=data.periods.find(p=>p.active),rows=data.periods.map(p=>{const actions=E('div',null,'actions');actions.append(btn('الأرصدة',()=>balance(p)));if(p.financiallyClosed){const close=data.history.find(e=>e.kind==='Close'&&e.period===p.id);if(close)actions.append(btn('عرض الإقفال',()=>{const r=JSON.parse(close.result);details.replaceChildren(section('سجل الإقفال · '+p.id,E('p',(r.netMinor>=0?'صافي الربح: ':'صافي الخسارة: ')+money(Math.abs(r.netMinor))),E('p',r.review?'نمط المراجعة: '+(r.review.mode==='automatic'?'تجهيز تلقائي':'يدوي موجّه')+' · إطار التقرير: '+({'SA_IFRS_FULL':'IFRS المعتمدة','SA_IFRS_SME':'IFRS للمنشآت الصغيرة والمتوسطة','OTHER_APPLICABLE':'آخر موثق'}[r.review.framework]||'غير محدد'):'إقفال سابق قبل تفعيل المراجعة الشاملة'),E('p','اعتمد بواسطة '+close.actor+' · '+new Date(close.created).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh'})),table(['رقم القيد'],r.journals.map(x=>[x])),btn('إغلاق العرض',()=>details.replaceChildren())));}));}if(!p.active&&!p.financiallyClosed){actions.append(btn('تفعيل',()=>{if(confirm('تفعيل الفترة '+p.from+' إلى '+p.to+' للترحيل لجميع المستخدمين؟'))save('fiscal-activate',{requestId:'REQ-'+crypto.randomUUID(),expectedRevision:data.revision,from:p.from,to:p.to});}));if(active&&p.to<active.from&&p.to<date())actions.append(btn('معاينة الإقفال',()=>preview(p,'automatic')));}if(p.active&&!p.financiallyClosed&&p.to<date())actions.append(btn('معاينة الإقفال',()=>preview(p,'automatic')));return [p.id,p.from,p.to,p.financiallyClosed?'مقفلة محاسبيًا':p.active?'نشطة للترحيل':'غير نشطة، غير مقفلة',actions];});const last=data.periods.at(-1),from=new Date(Date.parse(last.to)+86400000).toISOString().slice(0,10),end=new Date(from);end.setUTCFullYear(end.getUTCFullYear()+1);end.setUTCDate(end.getUTCDate()-1);box.replaceChildren(E('p',data.preparationSchedule==='unavailable'?'تعذر جدولة التجهيز التلقائي؛ يمكنك إعادة الفحص يدويًا.':'التجهيز التلقائي قبل الاعتماد مفعّل للفترات المسجلة.','field-note'),...(data.preparations??[]).map(p=>E('p','تجهيز آلي '+p.period+' · '+new Date(p.preparedAt).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh'})+(p.possiblyStale?' · يحتاج تحديث الفحص بعد تغييرات السجلات':' · بانتظار المراجعة'),'field-note')),table(['الفترة','من','إلى','الحالة',''],rows),E('h4','فتح الفترة التالية'),form([field('from','من',from,'date'),field('to','إلى',end.toISOString().slice(0,10),'date')],v=>{if(confirm('فتح الفترة التالية وتفعيلها لجميع المستخدمين دون إقفال السنة السابقة محاسبيًا؟'))save('fiscal-activate',{...v,requestId:'REQ-'+crypto.randomUUID(),expectedRevision:data.revision});},'فتح وتفعيل الفترة'));if(pendingWrite())lockWrites(true);else{const due=data.periods.find(p=>!p.financiallyClosed&&p.to<date());if(due)void preview(due,'automatic');}}).catch(()=>box.textContent='تعذر تحميل الفترات المالية');return panel;}
function settings(){root.append(heading(labels.settings,'الهوية والبيانات والصلاحيات'));root.append(section('الحساب',E('p',state.user.login+' · '+roles[state.user.role])));if(can('profile'))root.append(section('بيانات المنشأة',companyForm()),fiscalPanel());if(state.capabilities.includes('backup')&&operation('export'))root.append(capacityPanel(),backupPanel());if(can('team')){const box=E('div'),members=E('div');async function refreshMembers(){try{const r=await api('members');members.replaceChildren(table(['المستخدم','الصلاحية','الحالة',''],r.members.map(m=>[m.login,roles[m.role],m.active?'نشط':'متوقف',m.active&&m.role!=='owner'?btn('إيقاف',async()=>{if(!confirm('إيقاف وصول '+m.login+'؟'))return;try{await api('member/deactivate',{login:m.login});await refreshMembers();}catch(e){$('status').textContent=e.message;}}):'—'])));}catch(e){members.textContent=e.message;}}root.append(section('المستخدمون',form([field('login','اسم المستخدم'),select('role','الصلاحية',Object.entries(roles).filter(([k])=>k!=='owner'))],async v=>{try{const r=await api('member/create',v);box.replaceChildren(E('p','تم إنشاء المستخدم. احفظ المفتاح الآن.'),E('code',r.key));await refreshMembers();}catch(e){$('status').textContent=e.message;}},'إنشاء مستخدم'),box,members));refreshMembers();}}
function draw(){if(!allow(view)){view='home';draft=null;detail=null;}root.setAttribute('aria-busy','false');root.replaceChildren();syncNavigation();notifyButton();root.append(E('div',message,'workspace-status'));root.firstChild.id='status';message='';const capacityBanner=E('p','', 'workspace-status');capacityBanner.id='capacity-warning';capacityBanner.hidden=true;root.append(capacityBanner);displayCapacity();if(view!=='home')void refreshCapacity();if(state.company&&outsidePeriod(date())&&(view!=='home'||!can('profile')))root.append(E('p','تنبيه: تاريخ اليوم خارج الفترة المالية المفتوحة. لا يتم تغيير التاريخ تلقائيًا.','workspace-status'));if(!state.company){root.append(heading('إعداد مساحة العمل','ابدأ بإكمال بيانات المنشأة'));if(can('profile')){root.append(section('المنشأة',companyForm()));if(can('backup'))root.append(backupPanel(true));}else root.append(section('بانتظار إعداد المنشأة من المالك'));return;}({home,contacts,inventory,quotes:tradeList,salesOrders:tradeList,purchaseOrders:tradeList,sales:()=>invoiceList(true),purchases:()=>invoiceList(false),accounting,payments,settings }[view]||home)();
 if(view!=='home'&&!draft&&!detail)summaryStrip();
 document.title='NEXT ERP | '+labels[view];
}
document.addEventListener('click',e=>{const t=e.target.closest('[data-view]');if(t&&!t.disabled)go(t.dataset.view);});
$('global-search').oninput=renderSearch;$('search-clear').onclick=()=>{closeSearch();$('global-search').focus();};
$('notice-button').onclick=()=>{$('notice-panel').hidden?showNotices():closeNotices();};
document.addEventListener('click',e=>{if(!e.target.closest('.search'))closeSearch();if(!e.target.closest('#notice-panel,#notice-button'))closeNotices();});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('global-search').focus();}if(e.key==='Escape'){menuOpen(false);closeSearch();closeNotices();}if(e.key==='Enter'&&e.target===$('global-search')){$('search-results').querySelector('button')?.click();}});
$('refresh').onclick=async()=>{if(pendingWrite()){void recoverPending();return;}if(loading||busy)return;loading=true;$('refresh').disabled=true;try{await load();if(detail)detail=[...state.documents,...state.commercial].find(r=>r.id===detail.id)??null;draw();void refreshUnread();}catch(e){$('status').textContent='تعذر التحديث';}finally{loading=false;$('refresh').disabled=false;}};
$('logout').onclick=async()=>{if(pendingWrite()){showPending();return;}try{await api('logout',{});location.assign('/login');}catch(e){$('status').textContent=e.message;}};
load().then(()=>{try{coordinator=submissionCoordinator({storage:sessionStorage,login:state.user.login,tenant:state.user.tenant,post:api,refresh:load});}catch{storageProblem=true;}draw();if(pendingWrite())showPending();void refreshUnread();}).catch(e=>root.textContent='تعذر تحميل مساحة العمل: '+e.message);
