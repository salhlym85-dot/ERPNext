import {uiMessage,uiLabel,uiTextNode,setUiText,setUiAttribute,setUiProperty,uiOption,translate,setUiLanguage,switchLanguageNodes,markLanguageText} from './workspace-language.mjs';
// Focused inventory workspace. All read/write operations use the actual
// shared accounting, stock, FIFO, count and reservation services.
const tabs=[['balances','الأرصدة'],['catalog','دليل الأصناف'],['entries','الحركات'],['counts','الجرد'],['reservations','الحجوزات'],['warehouses','المستودعات'],['ledger','بطاقة الصنف']];
const purposes={ 'Material Receipt':'استلام مخزني','Material Issue':'صرف مخزني','Material Transfer':'تحويل مخزني','Purchase Invoice':'فاتورة مشتريات','Purchase Receipt':'إذن استلام','Purchase Receipt Return':'مرتجع استلام','Purchase Return':'مرتجع مشتريات','Purchase Credit Note':'إشعار دائن من المورد','Purchase Debit Note':'إشعار مدين من المورد','Sales Invoice':'فاتورة مبيعات','Sales Return':'مرتجع مبيعات','Delivery Note':'إذن تسليم','Delivery Return':'مرتجع تسليم' };
const statuses={All:'الكل',Stock:'مخزني',Service:'خدمة',Available:'متاح',Zero:'صفر',Reserved:'محجوز بالكامل',Low:'قليل المخزون'};
export const newInventoryUI=()=>({tab:'balances',query:'',warehouse:'',status:'All',page:1,epoch:0,timer:null,editor:null,detail:null,detailStack:[],returnDetail:null,master:null,ledger:null,ledgerRequest:null,busy:false,dirty:false});
export const inventoryQueryFor=ui=>Object.fromEntries(['tab','query','warehouse','status','page'].map(k=>[k,ui[k]]));
const integer=s=>{if(!/^\d{1,9}$/.test(String(s)))throw Error('الكمية يجب أن تكون عددًا صحيحًا غير سالب.');return Number(s);};
const cents=s=>{if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(String(s)))throw Error('أدخل مبلغًا بالريال حتى منزلتين عشريتين.');const [r,h='']=String(s).split('.');const n=BigInt(r)*100n+BigInt(h.padEnd(2,'0'));if(n>1000000000000n)throw Error('المبلغ يتجاوز الحد المسموح.');return Number(n);};
const req=()=> 'REQ-'+crypto.randomUUID();
export function renderInventoryScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,optional,money,can,operation,api,save,draw,date,allow,go,writeAccess,branchRestricted}=ctx;
 const inv=state.inventory;if(!inv)return;
 const status=t=>{const el=document.getElementById('status');if(el)setUiText(el,t);};
 const safeError=e=>status((ctx.errors[e?.message]??e?.message??uiMessage("تعذر تنفيذ العملية")));
 const printable=()=>operation('print');
 const print=(type,v)=>window.open('/api/inventory-print?'+new URLSearchParams({type,...v}),'_blank','noopener');
 const exportAllowed=['owner','accountant'].includes(state.user.role)&&operation('export');
 async function exportCSV(path,input,name){try{const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});if(!r.ok)throw Error('تعذر تصدير السجل أو لا توجد صلاحية.');ctx.csvDownload(await r.text(),name);}catch(e){safeError(e);}}
 const stockActions=can('stockPost')&&writeAccess(),masters=can('master')&&!branchRestricted(),branchWrite=can('profile')&&!branchRestricted();
 const resetEditor=()=>{ui.editor=null;ui.detail=null;ui.detailStack=[];ui.returnDetail=null;ui.dirty=false;};
 async function getMaster(){if(ui.busy)return null;ui.busy=true;try{return await api('inventory-form',{});}catch(e){safeError(e);return null;}finally{ui.busy=false;}}
 async function openEditor(type,record=null){
  if(ui.busy||ctx.pendingWrite())return;
  const m=await getMaster();if(!m)return;ui.master=m;ui.detail=null;
  const item=record??null,first=m.items.find(x=>x.stock),wh=m.warehouses[0]?.code??'';
  ui.editor={type,record:item,purpose:'Material Receipt',date:date(),memo:'',account:m.controls.differenceAccounts.find(x=>x.code==='5101')?.code??m.controls.differenceAccounts[0]?.code??'',rows:[{item:first?.code??'',warehouse:first?.warehouse||wh,fromWarehouse:first?.warehouse||wh,toWarehouse:'',quantity:'1',rate:'',counted:'',baseline:null}],event:'Reserve',order:m.candidates[0]?.id??'',branch:m.controls.branches.find(b=>b.code==='MAIN')?.code??m.controls.branches[0]?.code??'' };
  ui.dirty=false;draw();window.scrollTo(0,0);
 }
 async function openDetail(type,id,related=false){
  if(ui.busy)return;ui.busy=true;try{const r=await api('inventory-detail',{type,id});ui.detailStack=related&&ui.detail?[...ui.detailStack,ui.detail]:[];ui.detail={type,...r,showPreview:false};ui.editor=null;draw();window.scrollTo(0,0);}catch(e){safeError(e);}finally{ui.busy=false;}
 }
 async function tab(target){
  if(ui.busy||ctx.pendingWrite())return;if(ui.dirty&&!confirm(translate(uiMessage("إلغاء التعديلات غير المحفوظة؟"))))return;
  resetEditor();ui.tab=target;ui.status='All';ui.query='';ui.warehouse='';ui.page=1;ui.ledger=null;++ui.epoch;clearTimeout(ui.timer);ui.busy=true;
  try{const r=await api('inventory',inventoryQueryFor(ui));ctx.setState(r);if(target==='ledger')ui.master=await api('inventory-form',{});draw();}catch(e){safeError(e);}finally{ui.busy=false;}
 }
 const activeTitle=tabs.find(x=>x[0]===ui.tab)?.[1]??'المخزون';
 let primary=null;
 if(!ui.editor&&!ui.detail){if(ui.tab==='catalog'&&masters&&operation('item'))primary=btn(uiMessage("إضافة صنف"),()=>void openEditor('item'),true);if(ui.tab==='entries'&&stockActions&&operation('stock-entry'))primary=btn(uiMessage("حركة جديدة"),()=>void openEditor('entry'),true);if(ui.tab==='counts'&&stockActions&&operation('stock-count'))primary=btn(uiMessage("جرد جديد"),()=>void openEditor('count'),true);if(ui.tab==='reservations'&&can('sales')&&operation('reservation'))primary=btn(uiMessage("إدارة حجز"),()=>void openEditor('reservation'),true);if(ui.tab==='warehouses'&&branchWrite&&operation('branch-warehouse'))primary=btn(uiMessage("إضافة مستودع"),()=>void openEditor('warehouse'),true);}
 root.append(heading(uiMessage("المخزون والجرد"),uiMessage("الأرصدة الفعلية والمتاحة، الحركات، تقييم FIFO، والتسويات الموثقة"),primary));
 const nav=E('nav',null,'sales-workflow inventory-workflow');setUiAttribute(nav,'aria-label',uiMessage("أقسام المخزون"));for(const [k,l] of tabs){const b=btn(uiLabel(l),()=>void tab(k),ui.tab===k);b.setAttribute('aria-pressed',String(ui.tab===k));nav.append(b);}root.append(nav);
 if(ui.editor){renderEditor();return;}if(ui.detail){renderDetail();return;}if(ui.tab==='ledger'){renderLedger();return;}
 const metrics=E('div',null,'home-metrics sales-metrics'),filters=E('div',null,'inventory-filters'),results=E('div',null,'sales-records'),pager=E('div',null,'pagination'),notice=E('p','', 'field-note'),lowNotice=E('p','', 'field-note');
 const search=E('input',null,'workspace-input');search.type='search';setUiProperty(search,"placeholder",uiMessage("بحث بالرمز أو الاسم أو المستند"));setUiAttribute(search,'aria-label',search.placeholder);search.value=ui.query;
 const wh=select('warehouse',uiMessage("المستودع"),[['',uiMessage("كل المستودعات")],...inv.warehouses.map(x=>[x.code,x.name])],ui.warehouse);
 const validStatuses=ui.tab==='catalog'?['All','Stock','Service']:ui.tab==='balances'?['All','Available','Zero','Reserved','Low']:['All'];
 const st=select('status',uiMessage("الحالة"),validStatuses.map(k=>[k,statuses[k]]),ui.status);
 filters.append(search,wh,st,btn(uiMessage("مسح التصفية"),()=>{ui.query='';ui.warehouse='';ui.status='All';ui.page=1;search.value='';wh.querySelector('select').value='';st.querySelector('select').value='All';void update();}));
 if(exportAllowed)filters.append(btn(uiMessage("تصدير النتائج"),()=>void exportCSV('inventory-export',inventoryQueryFor(ui),'NEXT-inventory-'+ui.tab+'.csv')));
 function renderList(r){
  const data=r.inventory;ui.page=data.page;const m=data.metrics;lowNotice.hidden=m.low===null||m.low===0;setUiText(lowNotice,uiMessage("{0} أرصدة عند أو تحت حد التنبيه المحدد ({1}).",m.low,data.controls.stockThreshold));
  metrics.replaceChildren();for(const [l,v] of [['أصناف مخزنية',m.stockItems],['خدمات غير مخزنية',m.services],['المستودعات',m.warehouses],['أرصدة محجوزة',m.reservedItems],['قيمة المخزون',money(m.totalValue)]])metrics.append(add(E('div',null,'home-metric'),E('span',uiLabel(l)),E('strong',v)));
  let headers=[],rows=[];
  if(ui.tab==='catalog'){headers=['رمز الصنف','الاسم','النوع','المستودع الافتراضي','الفعلي','محجوز','المتاح',...(data.controls.costs?['القيمة']:[]),''];rows=data.rows.map(x=>[x.code,x.name,statuses[x.status],x.warehouse||'—',x.quantity,x.reserved,x.available,...(data.controls.costs?[money(x.value)]:[]),masters&&operation('item')?btn(uiMessage("تعديل الاسم"),()=>void openEditor('item',x)):'—']);}
  if(ui.tab==='balances'){headers=['رمز الصنف','الصنف','المستودع','الفعلي','المحجوز','المتاح',...(data.controls.costs?['القيمة']:[]),'الحالة',''];rows=data.rows.map(x=>[x.item,x.name,x.warehouseName,x.qty,x.reserved,x.available,...(data.controls.costs?[money(x.value)]:[]),E('span',uiLabel(statuses[x.status]),'pill'),btn(uiMessage("بطاقة الصنف"),()=>void openLedger(x.item,x.warehouse))]);}
  if(ui.tab==='entries'){headers=['المستند','التاريخ','نوع الحركة','البيان','البنود',...(data.controls.costs?['القيمة']:[]),''];rows=data.rows.map(x=>{const ops=E('div',null,'actions');ops.append(btn(uiMessage("فتح"),()=>void openDetail('entry',x.id)));if(printable())ops.append(btn(uiMessage("طباعة"),()=>print('entry',{id:x.id})));return [x.id,x.date,purposes[x.purpose],x.memo,x.lines.length,...(data.controls.costs?[money(x.valueMinor)]:[]),ops];});}
  if(ui.tab==='counts'){headers=['محضر الجرد','التاريخ','البيان','عدد البنود','فروقات','استلام','صرف',''];rows=data.rows.map(x=>{const ops=E('div',null,'actions');ops.append(btn(uiMessage("فتح"),()=>void openDetail('count',x.id)));if(printable())ops.append(btn(uiMessage("طباعة"),()=>print('count',{id:x.id})));return [x.id,x.date,x.memo,x.lines.length,x.lines.filter(l=>l.difference!==0).length,x.receiptDoc||'—',x.issueDoc||'—',ops];});}
  if(ui.tab==='reservations'){headers=['الرقم','أمر البيع','التاريخ','الحركة','البنود','مرجع الفاتورة',''];rows=data.rows.map(x=>[x.id,x.order,x.date,({Reserve:'حجز',Release:'تحرير',Consume:'استهلاك'})[x.event]??x.event,x.lines.length,x.invoice||'—',allow('salesOrders')?btn(uiMessage("أمر البيع"),()=>void go('salesOrders',x.order)):'—']);}
  if(ui.tab==='warehouses'){headers=['الرمز','المستودع','الفرع',''];rows=data.rows.map(x=>[x.code,x.name,x.branch,masters&&operation('warehouse')?btn(uiMessage("تعديل الاسم"),()=>void openEditor('warehouse',x)):'—']);}
  results.replaceChildren(table(headers,rows));
  pager.replaceChildren(btn(uiMessage("السابق"),()=>{if(ui.page>1){ui.page--;void update();}}),E('span',uiMessage("{0} سجل · صفحة {1} من {2}",data.total,data.page,data.pages)),btn(uiMessage("التالي"),()=>{if(ui.page<data.pages){ui.page++;void update();}}));pager.firstChild.disabled=data.page<=1;pager.lastChild.disabled=data.page>=data.pages;
 }
 async function update(){const gen=++ui.epoch;setUiText(notice,uiMessage("جارٍ التحميل…"));try{const r=await api('inventory',inventoryQueryFor(ui));if(gen!==ui.epoch||!results.isConnected)return;ctx.setState(r);setUiText(notice,'');renderList(r);}catch(e){if(gen===ui.epoch)setUiText(notice,(ctx.errors[e.message]??uiMessage("تعذر تحديث السجل.")));}}
 search.oninput=()=>{ui.query=search.value;ui.page=1;++ui.epoch;clearTimeout(ui.timer);ui.timer=setTimeout(update,180);};
 for(const [n,k] of [[wh,'warehouse'],[st,'status']])n.querySelector('select').onchange=e=>{ui[k]=e.target.value;ui.page=1;void update();};
 renderList(state);root.append(metrics,section(activeTitle,lowNotice,filters,notice,results,pager));

 function renderDetail(){
  const {type,record:r,costs}=ui.detail,ops=E('div',null,'actions');const context=E('div',null,'inventory-detail-context');
  const title=type==='entry'?(purposes[r.purpose]??'حركة مخزنية'):'محضر الجرد والتسوية';
  const back=btn(uiMessage("رجوع"),()=>{ui.detail=ui.detailStack.pop()??null;draw();});ops.append(back);
  if(printable()){ops.append(btn((ui.detail.showPreview?uiMessage("إخفاء المعاينة"):uiMessage("معاينة المستند")),()=>{ui.detail.showPreview=!ui.detail.showPreview;draw();}),btn(uiMessage("معاينة وطباعة"),()=>print(type,{id:r.id})));}
  context.append(add(E('div'),E('small',uiLabel(title)),E('strong',r.id,'inventory-document-id'),E('span',uiMessage("مرحل · {0}",r.date),'pill')),ops);
  const info=E('div',null,'inventory-detail-facts');
  for(const [k,v] of [['نوع المستند',title],['تاريخ العملية',r.date],['البيان',r.memo||'—'],['عدد البنود',r.lines.length],...(type==='entry'&&costs?[['قيمة الحركة',money(r.valueMinor)]]:[]),...(type==='count'?[['بنود بفروقات',r.lines.filter(l=>l.difference!==0).length]]:[])])info.append(add(E('div',null,'inventory-fact'),E('small',uiLabel(k)),E('strong',v)));
  let header,rows;
  if(type==='entry'){header=['الصنف','الكمية','من المستودع','إلى',...(costs?['تكلفة الوحدة المدخلة','قيمة الحركة']:[])];rows=r.lines.map(l=>[l.name||l.item,l.quantity,l.fromWarehouse??l.warehouse??'—',l.toWarehouse??'—',...(costs?[money(l.rateMinor),money(l.lineValueMinor)]:[])]);}
  else{header=['الصنف','المستودع','دفتري','فعلي','فرق',...(costs?['قيمة التسوية']:[]),'المستند'];rows=r.lines.map(l=>[l.item,l.warehouse,l.expectedQuantity,l.countedQuantity,l.difference,...(costs?[money(l.adjustmentValueMinor)]:[]),l.adjustmentDoc??'—']);}
  const central=E('div',null,'inventory-detail-center');central.append(context,section(uiMessage("بيانات المستند"),info,E('p',uiMessage("هذا مستند مرحل؛ أي تصحيح يتم من خلال حركة أو تسوية موثقة."),'field-note')),section(uiMessage("البنود والتفاصيل"),table(header,rows)));
  const links=E('div',null,'inventory-linked-records'),seen=new Set();
  for(const l of r.lines){for(const w of [l.warehouse,l.fromWarehouse,l.toWarehouse].filter(Boolean)){const key=l.item+'|'+w;if(seen.has(key))continue;seen.add(key);links.append(btn(uiMessage("بطاقة {0} · {1}",l.item,w),()=>void openLedger(l.item,w,true)));}}
  if(type==='count'){for(const [label,id] of [['سند الاستلام',r.receiptDoc],['سند الصرف',r.issueDoc]])if(id)links.append(btn(label+' · '+id,()=>void openDetail('entry',id,true)));}
  const history=E('div',null,'inventory-history');history.append(add(E('div'),E('strong',uiMessage("ترحيل المستند")),E('span',r.date+(r.created?' · '+r.created.replace('T',' ').slice(0,19)+' UTC':'')),...(r.actor?[E('small',uiMessage("بواسطة {0}",r.actor))]:[])));
  central.append(section(uiMessage("المستندات والبيانات المرتبطة"),links),section(uiMessage("السجل والتتبع"),history));
  const layout=E('div',null,'inventory-detail-grid');layout.append(central);
  if(printable()&&ui.detail.showPreview){
   const side=E('aside',null,'card document-preview-card inventory-preview-card'),frame=E('iframe'),area=E('div',null,'document-preview-area'),tools=E('div',null,'document-preview-toolbar');setUiProperty(frame,"title",uiMessage("معاينة {0}",r.id));frame.setAttribute('sandbox','');frame.src='/api/inventory-preview?'+new URLSearchParams({type,id:r.id});area.append(frame);
   let scale=1,expanded=false;const label=E('small','100%'),zoom=n=>{scale=Math.max(.75,Math.min(1.5,n));frame.style.transform='scale('+scale+')';setUiText(label,Math.round(scale*100)+'%');};const expand=btn(uiMessage("توسيع"),()=>setExpanded(!expanded));function setExpanded(v){expanded=v;side.classList.toggle('preview-expanded',v);setUiText(expand,(v?uiMessage("إغلاق التوسيع"):uiMessage("توسيع")));}
   side.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){setExpanded(false);expand.focus();}});
   tools.append(btn('−',()=>zoom(scale-.25)),uiTextNode(uiLabel(label)),btn('+',()=>zoom(scale+.25)),btn(uiMessage("ملاءمة"),()=>zoom(1)),expand,btn(uiMessage("طباعة المستند"),()=>print(type,{id:r.id})));
   side.append(add(E('div',null,'document-preview-head'),E('strong',uiMessage("معاينة المستند")),btn(uiMessage("إغلاق المعاينة"),()=>{ui.detail.showPreview=false;draw();})),E('div',r.id,'document-preview-name'),area,tools);layout.append(side);layout.classList.add('inventory-has-preview');
  }
  root.append(layout);
 }
 async function openLedger(item,warehouse,related=false){
  const prior=related&&ui.detail?{detail:ui.detail,tab:ui.tab,stack:ui.detailStack}:null;resetEditor();ui.returnDetail=prior;ui.tab='ledger';ui.ledger=null;ui.ledgerRequest={item,warehouse,from:state.company.open_from,to:state.company.open_to,page:1};ui.master=await getMaster();if(!ui.master)return;draw();await fetchLedger();
 }
 async function fetchLedger(){
  if(!ui.ledgerRequest)return;ui.busy=true;try{ui.ledger=await api('stock-ledger',ui.ledgerRequest);draw();}catch(e){safeError(e);}finally{ui.busy=false;}
 }
 function renderLedger(){
  if(!ui.master){queueMicrotask(async()=>{ui.master=await getMaster();if(ui.master)draw();});return;}
  const m=ui.master,prev=ui.ledgerRequest??{},f=form([select('item',uiMessage("الصنف"),[['',uiMessage("اختر الصنف")],...m.items.filter(i=>i.stock).map(i=>[i.code,i.name])],prev.item),select('warehouse',uiMessage("المستودع"),m.warehouses.map(w=>[w.code,w.name]),prev.warehouse),field('from',uiMessage("من تاريخ"),prev.from??state.company.open_from,'date'),field('to',uiMessage("إلى تاريخ"),prev.to??state.company.open_to,'date')],v=>{ui.ledgerRequest={...v,page:1};void fetchLedger();},uiMessage("عرض بطاقة الصنف"));
  if(ui.returnDetail)root.append(btn(uiMessage("العودة إلى المستند"),()=>{const prior=ui.returnDetail;ui.returnDetail=null;ui.tab=prior.tab;ui.detail=prior.detail;ui.detailStack=prior.stack;draw();}));
  root.append(section(uiMessage("بطاقة حركة الصنف"),f));const l=ui.ledger;if(!l)return;
  const ops=E('div',null,'actions');if(printable())ops.append(btn(uiMessage("طباعة كامل التقرير"),()=>print('ledger',{item:l.item,warehouse:l.warehouse,from:l.from,to:l.to})));if(exportAllowed)ops.append(btn(uiMessage("تصدير كامل التقرير"),()=>void exportCSV('stock-ledger-export',{item:l.item,warehouse:l.warehouse,from:l.from,to:l.to},'NEXT-stock-ledger.csv')));
  const heads=['التاريخ','المستند','الحركة','الكمية','الرصيد',...(l.costs?['فرق القيمة','قيمة الرصيد','معدل تقييم الرصيد']:[])];
  const rows=l.rows.map(r=>[r.date,r.printable&&printable()?btn(r.id,()=>void openDetail('entry',r.id)):r.linkedView&&allow(r.linkedView)?btn(r.id,()=>void go(r.linkedView,r.id)):r.id,purposes[r.purpose]??r.kind,r.quantity,r.balance,...(l.costs?[money(r.valueDiff),money(r.value),money(r.rate)]:[])]);
  const pg=E('div',null,'pagination');pg.append(btn(uiMessage("السابق"),()=>{if(l.page>1){ui.ledgerRequest.page=l.page-1;void fetchLedger();}}),E('span',uiMessage("صفحة {0} من {1} · {2} حركة",l.page,l.pages,l.total)),btn(uiMessage("التالي"),()=>{if(l.page<l.pages){ui.ledgerRequest.page=l.page+1;void fetchLedger();}}));pg.firstChild.disabled=l.page<=1;pg.lastChild.disabled=l.page>=l.pages;
  root.append(section(uiMessage("السجل · {0}",l.item),table([uiMessage("الرصيد الافتتاحي"),uiMessage("الرصيد الختامي"),...(l.costs?['القيمة الافتتاحية','القيمة الختامية']:[])],[[l.opening,l.closing,...(l.costs?[money(l.openingValue),money(l.closingValue)]:[])]]),ops,table(heads,rows),pg,table([uiMessage("طبقات FIFO المتبقية"),uiMessage("الكمية"),...(l.costs?['تكلفة الوحدة','القيمة']:[])],l.layers.map((x,i)=>[i+1,x.quantity,...(l.costs?[money(x.rate),money(x.value)]:[])]))));
 }

 function renderEditor(){
  const d=ui.editor,m=ui.master;if(!m){resetEditor();draw();return;}
  const cancel=btn(uiMessage("إلغاء"),()=>{if(ui.dirty&&!confirm(translate(uiMessage("إلغاء التعديلات غير المحفوظة؟"))))return;resetEditor();draw();});
  const finish=()=>{resetEditor();ui.master=null;};
  const title={item:'بيانات الصنف',warehouse:'بيانات المستودع',entry:'ترحيل حركة المخزون',count:'جرد وتسوية الكميات',reservation:'حجز أو تحرير كمية'}[d.type];
  const stockItems=m.items.filter(x=>x.stock),ws=m.warehouses.map(w=>[w.code,w.name]),itemOptions=[['','اختر الصنف'],...stockItems.map(i=>[i.code,i.name])],warehouseOptions=[['','اختر المستودع'],...ws];
  const mark=f=>{f.addEventListener('input',()=>{ui.dirty=true;});f.addEventListener('change',()=>{ui.dirty=true;});return f;};
  if(d.type==='item'){
   const r=d.record,code=field('code',uiMessage("رمز الصنف"),r?.code??''),name=field('name',uiMessage("اسم الصنف"),r?.name??''),type=select('type',uiMessage("النوع"),[['stock',uiMessage("مخزني")],['service',uiMessage("خدمة غير مخزنية")]],r?(r.stock?'stock':'service'):'stock'),unit=select('unit',uiMessage("سياسة الكمية"),[['whole',uiMessage("وحدات صحيحة")],['decimal',uiMessage("كمية عشرية للخدمات")]],r?.wholeUnit?'whole':'decimal'),wh=select('warehouse',uiMessage("المستودع الافتراضي"),warehouseOptions,r?.warehouse??'');
   if(r){code.querySelector('input').readOnly=true;type.querySelector('select').disabled=true;unit.querySelector('select').disabled=true;wh.querySelector('select').disabled=true;}
   const f=mark(form([code,name,type,unit,wh],v=>{try{const stock=r?.stock??(v.type==='stock'),wholeUnit=r?.wholeUnit??(stock||v.unit==='whole'),warehouse=r?.warehouse??(stock?v.warehouse:'');if(stock&&!warehouse)throw Error('حدد المستودع الافتراضي.');save('item',{code:v.code.trim(),name:v.name.trim(),stock,wholeUnit,warehouse,expected:r?.name??null},finish);}catch(e){safeError(e);}},(r?uiMessage("حفظ اسم الصنف"):uiMessage("حفظ الصنف"))));
   const toggle=()=>{if(r)return;const stock=f.elements.type.value==='stock';f.elements.warehouse.disabled=!stock;f.elements.warehouse.required=stock;f.elements.unit.disabled=stock;if(stock)f.elements.unit.value='whole';};
   type.querySelector('select').onchange=toggle;toggle();root.append(section(uiLabel(title),E('p',uiMessage("رمز الصنف ونوعه وسياسة المخزون ثابتة بعد إنشائه. يمكن تعديل الاسم دون تغيير المستندات التاريخية."),'field-note'),f,cancel));return;
  }
  if(d.type==='warehouse'){
   const r=d.record,code=field('code',uiMessage("رمز المستودع"),r?.code??'');if(r)code.querySelector('input').readOnly=true;
   const fields=[code,field('name',uiMessage("اسم المستودع"),r?.name??'')];
   if(!r)fields.push(select('branch',uiMessage("الفرع"),m.controls.branches.filter(b=>b.active&&(b.code!=='MAIN'||(masters&&operation('warehouse')))).map(b=>[b.code,b.nameAr||b.nameEn]),d.branch));
   root.append(section(uiLabel(title),E('p',uiMessage("ملكية المستودع للفرع ثابتة حفاظًا على تاريخ الحركات والأرصدة."),'field-note'),mark(form(fields,v=>{if(r)save('warehouse',{code:r.code,name:v.name.trim(),expected:r.name},finish);else if(v.branch==='MAIN'){if(!operation('warehouse')||!masters)throw Error('إنشاء مستودع رئيسي يحتاج صلاحية إدارة المستودعات.');save('warehouse',{code:v.code.trim(),name:v.name.trim(),expected:null},finish);}else save('branch-warehouse',{requestId:req(),branch:v.branch,warehouse:v.code.trim(),name:v.name.trim()},finish);},(r?uiMessage("حفظ الاسم"):uiMessage("إنشاء المستودع")))),cancel));return;
  }
  const current=(row,warehouse=row.warehouse)=>m.stocks.find(x=>x.item===row.item&&x.warehouse===warehouse)??{qty:0,reserved:0,available:0,seq:0};
  const baseline=row=>{const b=current(row);row.baseline={seq:b.seq,quantity:b.qty};row.counted='';row.rate='';};
  const newRow=()=>({item:'',warehouse:'',fromWarehouse:'',toWarehouse:'',quantity:'1',counted:'',rate:'',baseline:null});
  if(d.type==='entry'||d.type==='count'){
   const count=d.type==='count',costs=m.controls.costs;
   if(!stockItems.length||!m.warehouses.length){root.append(section(uiLabel(title),E('p',uiMessage("أضف صنفًا مخزنيًا ومستودعًا صالحًا أولًا.")),btn(uiMessage("الأصناف"),()=>void tab('catalog')),cancel));return;}
   if(!costs&&d.purpose==='Material Receipt'&&!count)d.purpose='Material Issue';
   const f=E('form',null,'workspace-form inventory-editor');
   const day=field('date',uiMessage("التاريخ"),d.date,'date'),memo=field('memo',uiMessage("البيان / السبب"),d.memo),account=select('account',uiMessage("حساب فروقات المخزون"),m.controls.differenceAccounts.map(v=>[v.code,v.name]),d.account);
   day.querySelector('input').onchange=e=>d.date=e.target.value;memo.querySelector('input').oninput=e=>d.memo=e.target.value;account.querySelector('select').onchange=e=>d.account=e.target.value;
   f.append(day,memo);
   if(!count){const options=Object.entries(purposes).filter(([k])=>costs||k!=='Material Receipt'),purpose=select('purpose',uiMessage("نوع الحركة"),options,d.purpose);purpose.querySelector('select').onchange=e=>{d.purpose=e.target.value;ui.dirty=true;draw();};f.append(purpose);}
   if(count||d.purpose!=='Material Transfer')f.append(account);
   const transfer=!count&&d.purpose==='Material Transfer',receipt=!count&&d.purpose==='Material Receipt';
   const rows=d.rows.map((r,i)=>{
    const item=select('item','',itemOptions,r.item).querySelector('select'),wh=select('warehouse','',warehouseOptions,transfer?r.fromWarehouse:r.warehouse).querySelector('select'),qty=field('quantity','',count?r.counted:r.quantity).querySelector('input'),rate=field('rate','',r.rate).querySelector('input'),to=select('toWarehouse','',warehouseOptions,r.toWarehouse).querySelector('select'),actual=E('span','—','field-note'),diff=E('span','—','field-note');
    setUiAttribute(item,'aria-label',uiMessage("الصنف {0}",i+1));setUiAttribute(wh,'aria-label',uiMessage("المستودع {0}",i+1));setUiAttribute(qty,'aria-label',(count?'الكمية الفعلية ':'الكمية ')+(i+1));setUiAttribute(rate,'aria-label',uiMessage("تكلفة الوحدة {0}",i+1));setUiAttribute(to,'aria-label',uiMessage("المستودع المستلم {0}",i+1));
    const update=()=>{const b=current(r,transfer?r.fromWarehouse:r.warehouse);setUiText(actual,(count?uiMessage("دفتري: {0}",r.baseline?.quantity??b.qty):uiMessage("متاح: {0}",b.available)));
     if(count){const valid=/^\d+$/.test(r.counted),delta=valid?Number(r.counted)-(r.baseline?.quantity??b.qty):NaN;setUiText(diff,Number.isFinite(delta)?String(delta):'—');rate.disabled=!(delta>0&&costs);rate.required=!rate.disabled;if(rate.disabled){rate.value='';r.rate='';}}
    };
    item.onchange=()=>{r.item=item.value;const b=stockItems.find(x=>x.code===r.item);if(b?.warehouse&&m.warehouses.some(x=>x.code===b.warehouse)){if(transfer)r.fromWarehouse=b.warehouse;else r.warehouse=b.warehouse;wh.value=b.warehouse;}if(count){baseline(r);qty.value='';rate.value='';}update();};
    wh.onchange=()=>{if(transfer)r.fromWarehouse=wh.value;else r.warehouse=wh.value;if(count){baseline(r);qty.value='';rate.value='';}update();};
    qty.oninput=()=>{if(count){r.counted=qty.value;update();}else r.quantity=qty.value;};rate.oninput=()=>r.rate=rate.value;to.onchange=()=>r.toWarehouse=to.value;
    if(count&&!r.baseline)r.baseline={seq:current(r).seq,quantity:current(r).qty};
    update();const remove=btn(uiMessage("حذف"),()=>{if(d.rows.length>1){d.rows.splice(i,1);ui.dirty=true;draw();}});
    return count?[item,wh,actual,qty,diff,rate,remove]:transfer?[item,wh,to,actual,qty,remove]:receipt?[item,wh,actual,qty,rate,remove]:[item,wh,actual,qty,remove];
   });
   const headers=count?['الصنف','المستودع','الرصيد الدفتري','العد الفعلي','الفرق','تكلفة الزيادة بالريال','']:transfer?['الصنف','من','إلى','المتاح','الكمية','']:receipt?['الصنف','المستودع','المتاح','الكمية','تكلفة الوحدة بالريال','']:['الصنف','المستودع','المتاح','الكمية',''];
   const t=table(headers,rows);t.classList.add('wide','sales-records');f.append(t,btn(uiMessage("إضافة بند"),()=>{if(d.rows.length<100){d.rows.push(newRow());ui.dirty=true;draw();}}));
   const submit=btn((count?uiMessage("اعتماد محضر الجرد"):uiMessage("ترحيل الحركة")),()=>{},true);submit.type='submit';f.append(submit,cancel);
   f.onsubmit=e=>{e.preventDefault();try{
    if(count||!transfer)if(!d.account)throw Error('حدد حساب فروقات المخزون.');
    const seen=new Set(),withdraw=new Map(),lines=d.rows.map(r=>{
     if(!r.item)throw Error('حدد الصنف.');if(count){if(!r.warehouse||!r.baseline)throw Error('حدد المستودع والرصيد الدفتري.');const key=r.item+'|'+r.warehouse;if(seen.has(key))throw Error('لا تكرر الصنف في المستودع نفسه.');seen.add(key);const countedQuantity=integer(r.counted),difference=countedQuantity-r.baseline.quantity;if(difference>0&&!costs)throw Error('زيادة المخزون تحتاج صلاحية التكلفة والتقييم.');const receiptRateMinor=difference>0?cents(r.rate):null;return {item:r.item,warehouse:r.warehouse,expectedSeq:r.baseline.seq,expectedQuantity:r.baseline.quantity,countedQuantity,receiptRateMinor};}
     const quantity=integer(r.quantity);if(!quantity)throw Error('الكمية يجب أن تكون أكبر من صفر.');const warehouse=transfer?r.fromWarehouse:r.warehouse;if(!warehouse)throw Error('حدد المستودع.');if(transfer&&(!r.toWarehouse||r.toWarehouse===warehouse))throw Error('حدد مستودعًا مستلمًا مختلفًا.');
     if(!receipt){const key=r.item+'|'+warehouse;const n=(withdraw.get(key)??0)+quantity;withdraw.set(key,n);if(n>current(r,warehouse).available)throw Error('الكمية تتجاوز الرصيد المتاح بعد الحجوزات.');}
     if(receipt){const rateMinor=cents(r.rate);return {item:r.item,warehouse,quantity:String(quantity),rateMinor};}
     if(transfer)return {item:r.item,fromWarehouse:warehouse,toWarehouse:r.toWarehouse,quantity:String(quantity)};
     return {item:r.item,warehouse,quantity:String(quantity)};
    });
    if(!d.memo.trim())throw Error('أدخل سبب الحركة أو الجرد.');if(!confirm(translate((count?uiMessage("اعتماد الجرد وترحيل الفروقات فقط؟"):uiMessage("تأكيد ترحيل الحركة المخزنية؟")))))return;
    const input={requestId:req(),date:d.date,differenceAccount:transfer?null:d.account,lines,memo:d.memo.trim()};
    if(count)save('stock-count',input,finish);else save('stock-entry',{...input,purpose:d.purpose},finish);
   }catch(err){safeError(err);}};
   mark(f);root.append(section(uiLabel(title),E('p',(count?uiMessage("العد الفعلي يرحّل الفرق فقط. أي حركة لاحقة للرصيد الدفتري تمنع الاعتماد حتى إعادة المراجعة."):uiMessage("الاستلام يزيد الرصيد، الصرف يستخدم FIFO، والتحويل يحافظ على القيمة دون قيد إيراد أو مصروف.")),'field-note'),f));return;
  }
  if(d.type==='reservation'){
   if(!m.candidates.length){root.append(section(uiLabel(title),E('p',uiMessage("لا توجد أوامر بيع مخزنية مفتوحة ومصرح بها."),'field-note'),cancel));return;}
   const order=m.candidates.find(x=>x.id===d.order)??m.candidates[0],options=select('order',uiMessage("أمر البيع"),m.candidates.map(x=>[x.id,x.id+' · '+x.party]),order.id),event=select('event',uiMessage("الحركة"),[['Reserve',uiMessage("حجز كمية")],['Release',uiMessage("تحرير الحجز")]],d.event),inputs=order.lines.map(l=>field('line'+l.lineIndex,l.item+' · '+l.warehouse+' · '+(d.event==='Reserve'?'متاح '+Math.min(l.available,Number(l.quantity)-l.fulfilled-l.reserved):'محجوز '+l.reserved),'0'));
   const f=mark(form([options,event,field('date',uiMessage("التاريخ"),d.date,'date'),...inputs],v=>{try{const lines=order.lines.map(l=>({lineIndex:l.lineIndex,quantity:integer(v['line'+l.lineIndex])})).filter(l=>l.quantity>0);if(!lines.length)throw Error('حدد الكميات أولًا.');for(const line of lines){const l=order.lines.find(x=>x.lineIndex===line.lineIndex),cap=d.event==='Reserve'?Math.min(l.available,Number(l.quantity)-l.fulfilled-l.reserved):l.reserved;if(line.quantity>cap)throw Error('الكمية تتجاوز الحد المتاح لهذا الأمر.');}if(!confirm(translate(uiMessage("تأكيد {0}؟",(d.event==='Reserve'?uiMessage("الحجز"):uiMessage("تحرير الحجز"))))))return;save('reservation',{requestId:req(),order:order.id,date:v.date,event:d.event,lines},finish);}catch(e){safeError(e);}},(d.event==='Reserve'?uiMessage("حجز"):uiMessage("تحرير"))));
   options.querySelector('select').onchange=e=>{d.order=e.target.value;draw();};event.querySelector('select').onchange=e=>{d.event=e.target.value;draw();};root.append(section(uiLabel(title),E('p',uiMessage("الحجز لا يغيّر الرصيد الفعلي ولا ينشئ قيدًا محاسبيًا. يمنع صرف الكمية لأمر آخر."),'field-note'),f,cancel));return;
  }
 }
}
