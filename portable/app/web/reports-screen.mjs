export const newReportsUI=()=>({id:'',group:'All',from:'',to:'',query:'',selector:'',item:'',month:'',status:'All',page:1,preview:null,busy:false,error:''});
export const reportQueryFor=(u,c)=>({id:u.id,from:u.from||c.open_from,to:u.to||c.open_to,query:u.query,selector:u.selector,item:u.item,month:u.month,status:u.status,page:u.page});
const statuses={All:'الكل',Open:'مفتوح',Closed:'مغلق',Active:'نشط',Inactive:'غير نشط',Disposed:'مستبعد',Reconciled:'مطابق',Partial:'مطابق جزئيًا',Unreconciled:'غير مطابق',Posted:'مرحل',Reversed:'معكوس',Pending:'بانتظار الموافقة',Approved:'معتمد',Rejected:'مرفوض',PartiallyPaid:'مدفوع جزئيًا',Paid:'مسدد',Voided:'ملغى','In Progress':'قيد التنفيذ',Completed:'مكتمل',Cancelled:'ملغى',Credit:'رصيد دائن',Settled:'مسدد',Physical:'حركة مادية',Receive:'قبض',Pay:'صرف',Allocation:'تسوية',Due:'إهلاك مستحق',Complete:'مكتمل',Booked:'محجوز',Dispatched:'تم التسليم',Returned:'تم الإرجاع',Billed:'تمت الفوترة',Unbilled:'غير مفوتر',Overdue:'متأخر'};
export function renderReportsScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,api,draw,go,allow,optional}=ctx,dir=state.reportDirectory;
 if(!dir){root.append(heading('مركز التقارير','أكمل بيانات المنشأة أولًا'));return;}
 const status=t=>{const n=root.querySelector('#status');if(n)n.textContent=t;},err=e=>status(ctx.errors[e.message]??'تعذر تحميل التقرير. أعد المحاولة.');
 const guard=fn=>async()=>{if(ui.busy)return;ui.busy=true;try{await fn();}catch(e){err(e);}finally{ui.busy=false;}};
 async function load(patch={}){const old={...ui};Object.assign(ui,patch);try{const p=await api('reports-preview',reportQueryFor(ui,state.company));ui.preview=p;ui.error='';Object.assign(ui,p.query);draw();}catch(e){Object.assign(ui,old);throw e;}}
 const open=(id,group=ui.group)=>load({id,group,page:1,query:'',selector:'',item:'',status:'All',month:''});
 const groups=Object.entries(dir.groups).filter(([k])=>dir.items.some(i=>i.group===k)),available=dir.items.filter(i=>ui.group==='All'||i.group===ui.group),p=ui.preview,selected=dir.items.find(x=>x.id===ui.id);
 const tools=E('div',null,'actions');
 if(p&&selected?.canPrint){const a=E('a','طباعة التقرير','btn secondary');a.href='/api/reports-print?'+new URLSearchParams(reportQueryFor(ui,state.company));a.target='_blank';a.rel='noopener';tools.append(a);}
 if(p&&selected?.canExport)tools.append(btn('تصدير التقرير',guard(async()=>{const r=await fetch('/api/reports-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(reportQueryFor(ui,state.company))});if(!r.ok)throw Error('Permission denied');const u=URL.createObjectURL(await r.blob()),l=E('a');l.href=u;l.download='NEXT-'+ui.id+'.csv';document.body.append(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);})));
 if(p&&allow(p.source.view))tools.append(btn('فتح الوحدة الأصلية',()=>go(p.source.view,null,p.source.options??{})));
 root.append(heading('مركز التقارير','تقارير المحركات الفعلية في مكان واحد، حسب الصلاحيات والفترة والمصدر',tools));
 const category=select('group','مجموعة التقارير',[['All','جميع التقارير ('+dir.items.length+')'],...groups.map(([g,label])=>[g,label+' ('+dir.items.filter(i=>i.group===g).length+')'])],ui.group);
 const choice=select('id','التقرير',available.map(i=>[i.id,i.title]),ui.id),chooser=add(E('div',null,'workspace-form report-chooser'),category,choice);
 category.querySelector('select').onchange=guard(()=>{const g=category.querySelector('select').value;return open((g==='All'?dir.items:dir.items.filter(i=>i.group===g))[0].id,g);});
 choice.querySelector('select').onchange=guard(()=>open(choice.querySelector('select').value));
 root.append(section('اختيار التقرير',chooser,E('p',dir.items.length+' تقريرًا متاحًا · '+groups.length+' مجموعات · '+(p?.count??0)+' سجل مطابق','field-note report-count')));
 if(!p){root.append(section(selected?.title??'اختر تقريرًا',E('p',ui.error?(ctx.errors[ui.error]??'تعذر فتح التقرير.'):'اختر تقريرًا لعرض البيانات الفعلية.'),btn('إعادة المحاولة',guard(()=>load()))));return;}
 const filters=p.filters,fields=[];
 if(filters.range)fields.push(field('from','من',ui.from,'date'),field('to','إلى',ui.to,'date'));
 else if(filters.asOf)fields.push(field('to','كما في',ui.to,'date'));
 if(filters.month)fields.push(filters.optionalMonth?optional(field('month','الشهر (اختياري)',ui.month,'month')):field('month','الشهر',ui.month,'month'));
 if(filters.search){const x=optional(field('query','البحث',ui.query));x.querySelector('input').maxLength=120;fields.push(x);}
 if(filters.stockItem){const options=dir.stockItems.map(x=>[x.code,x.code+' · '+x.name]);if(!options.length)options.push(['','لا توجد أصناف مخزنية']);fields.push(select('item','الصنف',options,ui.item));}
 if(filters.selector){const rows=dir[filters.selector],optionalPick=!filters.stockItem&&['warehouses','terminals'].includes(filters.selector),options=[...(optionalPick?[['',filters.selector==='terminals'?'كل نقاط البيع':'كل المستودعات']]:[]),...rows.map(x=>[x.code,x.code+' · '+x.name])];if(!options.length)options.push(['','لا توجد بيانات']);const x=select('selector',filters.selector==='banks'?'الحساب البنكي':filters.selector==='accounts'?'الحساب':filters.selector==='terminals'?'نقطة البيع':'المستودع',options,ui.selector);x.querySelector('select').required=false;fields.push(x);}
 if(filters.statuses)fields.push(select('status','الحالة',filters.statuses.map(x=>[x,statuses[x]??x]),ui.status));
 const filterForm=form(fields,v=>guard(()=>load({...v,page:1,query:(v.query??ui.query).trim()}))(),'تحديث التقرير');filterForm.classList.add('report-filters');if(fields.length)root.append(section('مرشحات التقرير',filterForm));
 const m=p.model,metrics=m.summary??[],summary=E('div',null,'insights asset-metrics report-summary'),card=([k,v])=>add(E('div',null,'home-metric'),E('span',k),E('strong',v??'—'));summary.append(...metrics.slice(0,4).map(card));const extra=E('details',null,'report-extra-summary');if(metrics.length>4)extra.append(E('summary','عرض بقية المؤشرات ('+(metrics.length-4)+')'),add(E('div',null,'insights asset-metrics report-summary'),...metrics.slice(4).map(card)));
 const hasLinks=p.rowLinks?.some(l=>l&&allow(l.view)),headers=hasLinks?[...m.headers,'المصدر']:m.headers,rows=hasLinks?m.rows.map((r,i)=>[...r,p.rowLinks[i]&&allow(p.rowLinks[i].view)?btn('فتح',()=>{const l=p.rowLinks[i];go(l.view,l.recordId??null,l.options??null);}):'—']):m.rows;
 const content=section(m.title,E('p',selected.description),E('p',m.range,'field-note'),...(m.notice?[E('p',m.notice,'field-note')]:[]),...(metrics.length?[summary]:[]),...(metrics.length>4?[extra]:[]),add(E('div',null,'report-table'),table(headers,rows)));
 const prev=btn('السابق',guard(()=>load({page:p.page-1}))),next=btn('التالي',guard(()=>load({page:p.page+1})));prev.disabled=p.page<=1;next.disabled=p.page>=p.pages;content.append(add(E('div',null,'pagination'),prev,E('span',p.page+' / '+p.pages+' · '+p.count+' سجل'),next));root.append(content);
}
