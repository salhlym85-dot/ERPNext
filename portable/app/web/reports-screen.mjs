export const newReportsUI=()=>({id:'',group:'All',from:'',to:'',query:'',selector:'',item:'',month:'',status:'All',page:1,preview:null,busy:false,error:'',mode:'catalog',catalogQuery:'',showPrint:false});
export const reportQueryFor=(u,c)=>({id:u.id,from:u.from||c.open_from,to:u.to||c.open_to,query:u.query,selector:u.selector,item:u.item,month:u.month,status:u.status,page:u.page});
const statuses={All:'الكل',Open:'مفتوح',Closed:'مغلق',Active:'نشط',Inactive:'غير نشط',Disposed:'مستبعد',Reconciled:'مطابق',Partial:'مطابق جزئيًا',Unreconciled:'غير مطابق',Posted:'مرحل',Reversed:'معكوس',Pending:'بانتظار الموافقة',Approved:'معتمد',Rejected:'مرفوض',PartiallyPaid:'مدفوع جزئيًا',Paid:'مسدد',Voided:'ملغى','In Progress':'قيد التنفيذ',Completed:'مكتمل',Cancelled:'ملغى',Credit:'رصيد دائن',Settled:'مسدد',Physical:'حركة مادية',Receive:'قبض',Pay:'صرف',Allocation:'تسوية',Due:'إهلاك مستحق',Complete:'مكتمل',Booked:'محجوز',Dispatched:'تم التسليم',Returned:'تم الإرجاع',Billed:'تمت الفوترة',Unbilled:'غير مفوتر',Overdue:'متأخر'};
export function renderReportsScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,api,draw,go,allow,optional}=ctx,dir=state.reportDirectory;
 if(!dir){root.append(heading('مركز التقارير','أكمل بيانات المنشأة أولًا'));return;}
 const status=t=>{const n=root.querySelector('#status');if(n)n.textContent=t;},err=e=>status(ctx.errors[e.message]??'تعذر تحميل التقرير. أعد المحاولة.');
 const guard=fn=>async()=>{if(ui.busy)return;ui.busy=true;try{await fn();}catch(e){err(e);}finally{ui.busy=false;}};
 async function load(patch={}){const old={...ui};Object.assign(ui,patch);try{const p=await api('reports-preview',reportQueryFor(ui,state.company));ui.preview=p;ui.error='';Object.assign(ui,p.query);draw();}catch(e){Object.assign(ui,old);throw e;}}
 const open=(id,group=ui.group)=>load({id,group,page:1,query:'',selector:'',item:'',status:'All',month:'',mode:'detail',showPrint:false});
 const groups=Object.entries(dir.groups).filter(([k])=>dir.items.some(i=>i.group===k)),available=dir.items.filter(i=>ui.group==='All'||i.group===ui.group),p=ui.preview,selected=dir.items.find(x=>x.id===ui.id);
 const tools=E('div',null,'actions');
 if(ui.mode!=='catalog'&&p&&selected?.canPrint){const a=E('a','طباعة التقرير','btn secondary');a.href='/api/reports-document?'+new URLSearchParams(reportQueryFor(ui,state.company));a.target='_blank';a.rel='noopener';tools.append(a,btn(ui.showPrint?'إخفاء المعاينة':'معاينة الطباعة',()=>{ui.showPrint=!ui.showPrint;draw();}));}
 if(ui.mode!=='catalog'&&p&&selected?.canExport)tools.append(btn('تصدير التقرير',guard(async()=>{const r=await fetch('/api/reports-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(reportQueryFor(ui,state.company))});if(!r.ok)throw Error('Permission denied');const u=URL.createObjectURL(await r.blob()),l=E('a');l.href=u;l.download='NEXT-'+ui.id+'.csv';document.body.append(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);})));
 if(ui.mode!=='catalog'&&p&&allow(p.source.view))tools.append(btn('فتح الوحدة الأصلية',()=>go(p.source.view,null,p.source.options??{})));
 if(ui.mode!=='catalog')tools.prepend(btn('جميع التقارير',()=>{ui.mode='catalog';ui.showPrint=false;draw();}));
 root.append(heading('مركز التقارير','تقارير المحركات الفعلية في مكان واحد، حسب الصلاحيات والفترة والمصدر',tools));
 if(ui.mode==='catalog'){
  const controls=E('div',null,'report-catalog-controls'),search=E('input',null,'workspace-input');search.type='search';search.placeholder='بحث باسم التقرير أو الغرض';search.setAttribute('aria-label',search.placeholder);search.value=ui.catalogQuery;
  const nav=E('nav',null,'report-category-nav');nav.setAttribute('aria-label','تصنيف التقارير');
  const box=E('div',null,'report-catalog-grid'),count=E('p',null,'field-note report-count');
  const drawCatalog=()=>{const term=ui.catalogQuery.trim().normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').toLowerCase(),matches=dir.items.filter(x=>(ui.group==='All'||x.group===ui.group)&&[x.title,x.description,x.id].join(' ').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').toLowerCase().includes(term));box.replaceChildren();for(const [key,label] of groups){const items=matches.filter(x=>x.group===key);if(!items.length)continue;const card=E('section',null,'report-category-card card');card.append(add(E('div',null,'report-category-head'),E('h3',label),E('span',items.length+' تقرير','pill')));for(const item of items){const b=btn('',guard(()=>open(item.id,key)));b.className='report-catalog-link';b.dataset.reportId=item.id;b.append(add(E('span'),E('strong',item.title),E('small',item.description)),E('span','‹','report-catalog-arrow'));card.append(b);}box.append(card);}if(!box.children.length)box.append(E('p','لا توجد تقارير مطابقة ضمن الصلاحيات الحالية.','field-note'));count.textContent=matches.length+' من '+dir.items.length+' تقريرًا متاحًا';for(const b of nav.querySelectorAll('button'))b.setAttribute('aria-current',b.dataset.reportGroup===ui.group?'page':'false');};
  for(const [key,label] of [['All','الكل'],...groups]){const b=btn(label,()=>{ui.group=key;drawCatalog();});b.dataset.reportGroup=key;b.className='report-category-button';nav.append(b);}
  search.oninput=()=>{ui.catalogQuery=search.value;drawCatalog();};controls.append(search,count);root.append(controls,nav,box);drawCatalog();return;
 }
 const category=select('group','مجموعة التقارير',[['All','جميع التقارير ('+dir.items.length+')'],...groups.map(([g,label])=>[g,label+' ('+dir.items.filter(i=>i.group===g).length+')'])],ui.group);
 const choice=select('id','التقرير',available.map(i=>[i.id,i.title]),ui.id),chooser=add(E('div',null,'workspace-form report-chooser'),category,choice);
 category.querySelector('select').onchange=guard(()=>{const g=category.querySelector('select').value;return open((g==='All'?dir.items:dir.items.filter(i=>i.group===g))[0].id,g);});
 choice.querySelector('select').onchange=guard(()=>open(choice.querySelector('select').value));
 const selection=section('التقرير الحالي',chooser,E('p',dir.items.length+' تقريرًا متاحًا · '+groups.length+' مجموعات · '+(p?.count??0)+' سجل مطابق','field-note report-count'));selection.classList.add('report-selection-panel');root.append(selection);
 if(!p||!selected){root.append(section(selected?.title??'اختر تقريرًا',E('p',ui.error?(ctx.errors[ui.error]??'تعذر فتح التقرير.'):'اختر تقريرًا لعرض البيانات الفعلية.'),btn('إعادة المحاولة',guard(()=>load()))));return;}
 const filters=p.filters,fields=[];
 if(filters.range)fields.push(field('from','من',ui.from,'date'),field('to','إلى',ui.to,'date'));
 else if(filters.asOf)fields.push(field('to','كما في',ui.to,'date'));
 if(filters.month)fields.push(filters.optionalMonth?optional(field('month','الشهر (اختياري)',ui.month,'month')):field('month','الشهر',ui.month,'month'));
 if(filters.search){const x=optional(field('query','البحث',ui.query));x.querySelector('input').maxLength=120;fields.push(x);}
 if(filters.stockItem){const options=dir.stockItems.map(x=>[x.code,x.code+' · '+x.name]);if(!options.length)options.push(['','لا توجد أصناف مخزنية']);fields.push(select('item','الصنف',options,ui.item));}
 if(filters.selector){const rows=dir[filters.selector],optionalPick=!filters.stockItem&&['warehouses','terminals'].includes(filters.selector),options=[...(optionalPick?[['',filters.selector==='terminals'?'كل نقاط البيع':'كل المستودعات']]:[]),...rows.map(x=>[x.code,x.code+' · '+x.name])];if(!options.length)options.push(['','لا توجد بيانات']);const x=select('selector',filters.selector==='banks'?'الحساب البنكي':filters.selector==='accounts'?'الحساب':filters.selector==='terminals'?'نقطة البيع':'المستودع',options,ui.selector);x.querySelector('select').required=false;fields.push(x);}
 if(filters.statuses)fields.push(select('status','الحالة',filters.statuses.map(x=>[x,statuses[x]??x]),ui.status));
 const filterForm=form(fields,v=>guard(()=>load({...v,page:1,query:(v.query??ui.query).trim()}))(),'تحديث التقرير');filterForm.classList.add('report-filters');
 if(fields.length){const filterPanel=section('مرشحات التقرير',filterForm),quick=E('div',null,'report-quick-dates');
  const today=new Date(Date.now()+3*3600000).toISOString().slice(0,10),year=today.slice(0,4),month=today.slice(0,7),n=Number(month.slice(5)),last=new Date(Date.UTC(Number(year),n-1,0)).toISOString().slice(0,10),quarter=String(Math.floor((n-1)/3)*3+1).padStart(2,'0');
  if(filters.range||filters.asOf){const presets=[['هذا الشهر',month+'-01',today],['الشهر الماضي',last.slice(0,7)+'-01',last],['هذا الربع',year+'-'+quarter+'-01',today],['هذه السنة',year+'-01-01',today],['الفترة المالية',state.company.open_from,state.company.open_to]];
   for(const [label,from,to] of presets)quick.append(btn(label,guard(()=>load({from:filters.range?from:ui.from,to,page:1}))));}
  if(filters.month){quick.append(btn('هذا الشهر',guard(()=>load({month,page:1}))),btn('الشهر الماضي',guard(()=>load({month:last.slice(0,7),page:1}))));}
  quick.append(btn('إعادة ضبط',guard(()=>load({from:state.company.open_from,to:state.company.open_to,query:'',selector:'',item:'',month:'',status:'All',page:1}))));filterPanel.classList.add('report-filter-panel');filterPanel.append(quick);root.append(filterPanel);
 }
 const m=p.model,metrics=m.summary??[],summary=E('div',null,'insights asset-metrics report-summary'),card=([k,v])=>add(E('div',null,'home-metric'),E('span',k),E('strong',v??'—'));summary.append(...metrics.slice(0,4).map(card));const extra=E('details',null,'report-extra-summary');if(metrics.length>4)extra.append(E('summary','عرض بقية المؤشرات ('+(metrics.length-4)+')'),add(E('div',null,'insights asset-metrics report-summary'),...metrics.slice(4).map(card)));
 const hasLinks=p.rowLinks?.some(l=>l&&allow(l.view)),headers=hasLinks?[...m.headers,'المصدر']:m.headers,rows=hasLinks?m.rows.map((r,i)=>[...r,p.rowLinks[i]&&allow(p.rowLinks[i].view)?btn('فتح',()=>{const l=p.rowLinks[i];go(l.view,l.recordId??null,l.options??null);}):'—']):m.rows;
 const content=section(m.title,E('p',selected.description),E('p',m.range,'field-note'),...(m.notice?[E('p',m.notice,'field-note')]:[]),...(metrics.length?[summary]:[]),...(metrics.length>4?[extra]:[]),add(E('div',null,'report-table'),table(headers,rows)));
 const prev=btn('السابق',guard(()=>load({page:p.page-1}))),next=btn('التالي',guard(()=>load({page:p.page+1})));prev.disabled=p.page<=1;next.disabled=p.page>=p.pages;content.append(add(E('div',null,'pagination'),prev,E('span',p.page+' / '+p.pages+' · '+p.count+' سجل'),next));const layout=E('div',null,'report-result-grid');layout.append(content);
 if(ui.showPrint&&selected.canPrint){
  const side=E('aside',null,'card report-print-preview');side.setAttribute('aria-label','المعاينة الطباعية للتقرير');
  const header=add(E('div',null,'report-preview-head'),E('strong','المعاينة قبل الطباعة'),btn('إغلاق المعاينة',()=>{ui.showPrint=false;draw();}));side.append(header);
  const frame=E('iframe',null,'report-preview-frame');frame.title='معاينة '+m.title;frame.setAttribute('sandbox','');frame.src='/api/reports-document-preview?'+new URLSearchParams(reportQueryFor(ui,state.company));const area=E('div',null,'report-preview-area');area.append(frame);side.append(area);
  const zoom=E('div',null,'report-preview-tools');let scale=1,expanded=false;const zoomLabel=E('small','100%'),set=n=>{scale=Math.max(.75,Math.min(1.5,n));frame.style.transform='scale('+scale+')';frame.style.transformOrigin='top right';zoomLabel.textContent=Math.round(scale*100)+'%';};
  const expand=btn('توسيع',()=>toggleExpanded(!expanded));function toggleExpanded(v){expanded=v;side.classList.toggle('report-preview-expanded',v);expand.textContent=v?'إغلاق التوسيع':'توسيع';}
  side.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){toggleExpanded(false);expand.focus();}});
  zoom.append(btn('−',()=>set(scale-.25)),zoomLabel,btn('+',()=>set(scale+.25)),btn('ملاءمة',()=>set(1)),expand);const print=E('a','فتح وطباعة','btn primary');print.href='/api/reports-document?'+new URLSearchParams(reportQueryFor(ui,state.company));print.target='_blank';print.rel='noopener';zoom.append(print);side.append(zoom);layout.append(side);layout.classList.add('with-print-preview');
 }
 root.append(layout);
}
