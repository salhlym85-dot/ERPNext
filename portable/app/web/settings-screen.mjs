import {uiMessage,uiLabel,uiTextNode,setUiText,setUiAttribute,setUiProperty,uiOption,translate,setUiLanguage,switchLanguageNodes,markLanguageText} from './workspace-language.mjs';
// Settings sections use the existing operational settings engine. Company and
// personal revisions remain separate; an uncertain response retries the same ID.
const categoryLabels={inventory:'المخزون',pos:'نقاط البيع',messages:'الرسائل',notes:'الملاحظات',system:'النظام'};
const policyLabels={stockLow:'انخفاض رصيد المخزون',drawerVariance:'فروقات النقد عند إغلاق الوردية',staleDraft:'مسودات نقطة البيع المتأخرة'};
export function preferencesPanel(ctx){
 const {E,add,section,btn,field,select,form,table,api,operation,writeAccess}=ctx;
 const content=E('div'),status=E('p',null,'workspace-status');
 const panel=section(uiMessage("التنبيهات والتفضيلات"),status,content);panel.id='settings-preferences';
 if(!operation('settings-read')){setUiText(content,uiMessage("لا تتوفر صلاحية قراءة التفضيلات."));return panel;}
 let generation=0,saving=false;
 const check=(name,label,checked)=>{const wrapper=E('label',label,'settings-toggle'),input=E('input');input.name=name;input.type='checkbox';input.checked=checked;wrapper.append(input);return wrapper;};
 const checked=(f,key)=>f.elements.namedItem(key).checked;
 const makeHistory=(scope)=>{const box=E('div');return add(E('div'),btn(uiMessage("سجل التعديلات"),async()=>{try{const rows=await api('settings-history',{scope});if(!box.isConnected)return;box.replaceChildren(table([uiMessage("الإصدار"),uiMessage("المستخدم"),uiMessage("التاريخ")],rows.map(r=>[r.revision,r.actor,r.created])));}catch{setUiText(box,uiMessage("تعذر تحميل السجل."));}}),box);};
 function editor(scope,data,actorKey){
  const snapshot=data[scope],pending=commandStore(actorKey,'prefs-'+scope),previous=pending.pending?.command;
  const info=E('p',uiMessage("الإصدار الحالي: {0}",snapshot.revision));
  let fields,build;
  if(scope==='company'){
   const a=snapshot.value.alerts;
   fields=[...Object.entries(policyLabels).map(([k,l])=>check(k,uiLabel(l),a[k])),field('stockThreshold',uiMessage("حد انخفاض المخزون"),a.stockThreshold,'number'),field('staleDraftHours',uiMessage("عدد ساعات تأخر المسودة"),a.staleDraftHours,'number')];
   const n=fields[3].querySelector('input');n.min=0;n.max=1000000;n.step=1;
   const h=fields[4].querySelector('input');h.min=1;h.max=168;h.step=1;
   fields.push(select('density',uiMessage("كثافة العرض الافتراضية"),[['comfortable',uiMessage("مريح")],['compact',uiMessage("مكثف")]],snapshot.value.density),select('pageSize',uiMessage("عدد الصفوف الافتراضي في قوائم الجهات والمبيعات والمشتريات والمخزون"),[[25,'25'],[50,'50'],[100,'100']],String(snapshot.value.pageSize)));
   build=f=>({...snapshot.value,density:f.elements.density.value,pageSize:Number(f.elements.pageSize.value),alerts:{stockLow:checked(f,'stockLow'),drawerVariance:checked(f,'drawerVariance'),staleDraft:checked(f,'staleDraft'),stockThreshold:Number(f.elements.stockThreshold.value),staleDraftHours:Number(f.elements.staleDraftHours.value)}});
  }else{
   fields=Object.entries(categoryLabels).map(([k,l])=>check(k,uiMessage("كتم إشعارات {0}",uiLabel(l)),snapshot.value.mutedCategories.includes(k)));
   fields.push(select('density',uiMessage("كثافة العرض"),[['inherit',uiMessage("تفضيل المنشأة")],['comfortable',uiMessage("مريح")],['compact',uiMessage("مكثف")]],snapshot.value.density??'inherit'),select('pageSize',uiMessage("عدد الصفوف في قوائم الجهات والمبيعات والمشتريات والمخزون"),[['inherit',uiMessage("تفضيل المنشأة")],[25,'25'],[50,'50'],[100,'100']],snapshot.value.pageSize===null?'inherit':String(snapshot.value.pageSize)));
   build=f=>({...snapshot.value,density:f.elements.density.value==='inherit'?null:f.elements.density.value,pageSize:f.elements.pageSize.value==='inherit'?null:Number(f.elements.pageSize.value),mutedCategories:Object.keys(categoryLabels).filter(k=>checked(f,k))});
  }
  async function send(cmd,f){
   if(saving||pending.blocked)return;if(!pending.pending&&!pending.set({path:'settings-save',command:cmd})){setUiText(status,uiMessage("تعذر حفظ معرّف الطلب."));return;}saving=true;cmd=pending.pending.command;setUiText(status,uiMessage("جارٍ حفظ التفضيلات…"));f?.querySelectorAll('input,select,button').forEach(x=>x.disabled=true);
   try{await api('settings-save',cmd);pending.set(null);setUiText(status,uiMessage("تم حفظ التفضيلات."));await refresh();ctx.refreshNotice?.();}
   catch(e){if(e.definitive){pending.set(null);setUiText(status,(e.message==='Settings revision conflict'?uiMessage("تغيرت التفضيلات من جلسة أخرى؛ أعد تحميلها قبل التحرير."):uiMessage("رفض الخادم التعديل؛ تحقق من الصلاحيات والقيم.")));await refresh();}
    else{setUiText(status,uiMessage("لم تتأكد نتيجة الحفظ. تحقق من نفس الطلب قبل إجراء تعديل آخر."));await refresh(false);}}
   finally{saving=false;}
  }
  const f=form(fields,(_,f)=>send({requestId:crypto.randomUUID(),scope,expectedRevision:snapshot.revision,value:build(f)},f),uiMessage("حفظ التفضيلات"));
  const box=add(E('div',null,'settings-preference-block'),E('h4',(scope==='company'?uiMessage("سياسة تنبيهات المنشأة"):uiMessage("إشعاراتي الشخصية"))),info);
  if(pending.blocked){box.append(E('p',uiMessage("تعذر قراءة سجل التعديلات المعلقة في هذه الجلسة.")));}
  else if(previous){box.append(E('p',uiMessage("يوجد تعديل لم تتأكد نتيجته.")),btn(uiMessage("التحقق من نفس التعديل"),()=>send(previous,null),true));}
  else if(operation('settings-save')&&writeAccess())box.append(f);
  else {f.querySelectorAll('input,select,button').forEach(n=>n.disabled=true);box.append(f,E('p',uiMessage("عرض فقط")));}
  if(operation('settings-history'))box.append(makeHistory(scope));
  return box;
 }
 async function refresh(showLoading=true){
  const token=++generation;if(showLoading)setUiText(content,uiMessage("جارٍ تحميل التفضيلات…"));
  try{const data=await api('settings-read',{});if(token!==generation||!panel.isConnected)return;const actorKey=ctx.actorKey;
   ctx.applyAppearance?.(data.effective);content.replaceChildren(E('p',uiMessage("الكتم يقتصر على الإشعارات العادية، وتظل التحذيرات والتنبيهات العاجلة ظاهرة.")),editor('user',data,actorKey));if(data.canEditCompany)content.append(editor('company',data,actorKey));
  }catch{if(token===generation&&panel.isConnected)content.replaceChildren(E('p',uiMessage("تعذر تحميل التفضيلات.")),btn(uiMessage("إعادة المحاولة"),()=>refresh()));}
 }
 queueMicrotask(()=>refresh());return panel;
}
export function settingsNavigation(sections,{E,btn,labelText=E,setLabel=(n,a,v)=>n.setAttribute(a,v),selected,onSelect}){
 const nav=E('nav',null,'settings-navigation');setLabel(nav,'aria-label','أقسام الإعدادات');
 const quick=E('select',null,'settings-mobile-navigation');setLabel(quick,'aria-label','انتقل إلى قسم الإعدادات');
 // Group by the user's task, not by storage or API implementation.
 const groups=[['المنشأة',['account','company','printing']],['المالية',['fiscal']],['الإدارة والصلاحيات',['members','expenseMembers','branches','roles']],['حماية البيانات',['capacity','backup','monthly']],['التفضيلات',['preferences']]];
 for(const [title,keys] of groups){const available=keys.map(k=>sections.find(s=>s.key===k)).filter(Boolean);if(!available.length)continue;const group=E('div',null,'settings-nav-group'),label=labelText('small',uiLabel(title)),items=E('div',null,'settings-nav-items'),optgroup=E('optgroup');setLabel(optgroup,'label',title);group.append(label,items);for(const {key,label} of available){const item=btn(uiLabel(label),()=>onSelect(key),key===selected);item.dataset.settingsSection=key;item.setAttribute('aria-current',key===selected?'page':'false');items.append(item);const option=labelText('option',uiLabel(label));option.value=key;optgroup.append(option);}nav.append(group);quick.append(optgroup);}
 quick.value=selected;quick.onchange=()=>{const key=quick.value;onSelect(key);};nav.append(quick);
 return nav;
}

// Administrative changes are revision guarded on the server. Keep the same
// command through a lost response and store only nonsensitive configuration.
function commandStore(actorKey,prefix){
 const key='next-settings-pending-v1:'+actorKey+':'+prefix;
 let pending=null,blocked=false;
 try{const raw=sessionStorage.getItem(key);if(raw){pending=JSON.parse(raw);if(!pending||typeof pending.path!=='string'||!pending.command?.requestId)throw Error();}}
 catch{blocked=true;}
 return {get pending(){return pending;},get blocked(){return blocked;},set(v){try{if(v)sessionStorage.setItem(key,JSON.stringify(v));else sessionStorage.removeItem(key);pending=v;return true;}catch{blocked=true;return false;}}};
}
function adminController(ctx,prefix,body){
 const {E,btn,api}=ctx,store=commandStore(ctx.actorKey,prefix),status=E('p',null,'workspace-status');let running=false;
 async function send(path,command){if(running||store.blocked)return;
  if(!store.pending&&!store.set({path,command})){setUiText(status,uiMessage("تعذر حفظ معرّف الطلب؛ لم يُرسل أي تعديل."));return;}
  const p=store.pending;running=true;setUiText(status,uiMessage("جارٍ حفظ التعديل…"));body.querySelectorAll('input,select,button').forEach(x=>x.disabled=true);
  try{await api(p.path,p.command);if(!store.set(null)){setUiText(status,uiMessage("تم الحفظ، تعذر تحديث سجل الطلب على الجهاز."));return;}setUiText(status,uiMessage("تم الحفظ بنجاح."));}
  catch(e){if(e.definitive){store.set(null);setUiText(status,(uiLabel(adminErrors[e.message])||uiMessage("رفض الخادم الطلب: {0}",e.message)));}else setUiText(status,uiMessage("الحالة غير مؤكدة. تحقق من نفس الطلب."));}
  finally{running=false;await refresh();}
 }
 let update=async()=>{};
 async function refresh(){if(!body.isConnected)return;if(store.blocked){body.replaceChildren(E('p',uiMessage("تم إيقاف التعديلات لتعذر قراءة سجل الطلبات في هذه الجلسة.")));return;}
  if(store.pending){body.replaceChildren(E('p',uiMessage("يوجد طلب إداري لم تتأكد نتيجته.")),btn(uiMessage("التحقق من نفس الطلب"),()=>send(store.pending.path,store.pending.command),true));return;}
  try{await update();}catch{if(body.isConnected)body.replaceChildren(E('p',uiMessage("تعذر تحميل البيانات.")),btn(uiMessage("إعادة المحاولة"),refresh));}
 }
 return {status,send,refresh,onRefresh(fn){update=fn;}};
}
const adminErrors={'Branch limit reached':'بلغت الحد المسموح للفروع في الباقة.','Branch with warehouse history cannot be archived':'لا يمكن إيقاف فرع له مستودعات مرتبطة وسجل تاريخي.','Branch revision conflict':'تغير الفرع في جلسة أخرى. أعد المراجعة.','Warehouse already exists; historical ownership cannot change':'المستودع موجود مسبقًا ولا يمكن تغيير تبعيته التاريخية.','Role revision conflict':'تغير الدور في جلسة أخرى. أعد المراجعة.','Role assignment revision conflict':'تغير التعيين في جلسة أخرى. أعد المراجعة.','Invalid role assignment':'لا يمكن تعيين هذا الإصدار للمستخدم.','Role base cannot change':'لا يمكن تغيير الدور الأساسي بعد إنشائه.','Invalid role profit policy':'عرض الأرباح يتطلب صلاحية عرض التكلفة.','Permission denied':'لا تتوفر صلاحية إجراء التعديل.'};
function checkField(E,name,label,value){const el=E('label',label,'settings-toggle'),input=E('input');input.type='checkbox';input.name=name;input.checked=!!value;el.append(input);return el;}
function checkValue(form,name){return form.elements.namedItem(name).checked;}
const codeField=(ctx,name,label,value='')=>{const f=ctx.field(name,label,value),input=f.querySelector('input');input.pattern='[A-Za-z0-9][A-Za-z0-9_.:\\-]{0,95}';input.maxLength=96;input.dir='ltr';return f;};
function optionalText(ctx,name,label,value=''){const el=ctx.field(name,label,value);el.querySelector('input').required=false;return el;}
export function branchesPanel(ctx){
 const {E,add,btn,form,field,section,table,api}=ctx,body=E('div');
 const panel=section(uiMessage("الفروع والمستودعات"),body),control=adminController(ctx,'branches',body);panel.prepend(control.status);
 let current=null;
 const modify=(branch,detail)=>{const editing=!!branch;
  const active=checkField(E,'active',uiMessage("فرع نشط"),branch?.active??true);const fields=[...(editing?[]:[codeField(ctx,'code',uiMessage("رمز الفرع"))]),field('nameAr',uiMessage("الاسم بالعربية"),branch?.nameAr),field('nameEn',uiMessage("الاسم بالإنجليزية"),branch?.nameEn),optionalText(ctx,'city',uiMessage("المدينة"),branch?.city),...(editing?[active]:[])];
  detail.replaceChildren(E('h4',(editing?uiMessage("تعديل {0}",branch.code):uiMessage("إنشاء فرع جديد"))),form(fields,(v,f)=>{
   const values={nameAr:v.nameAr.trim(),nameEn:v.nameEn.trim(),city:v.city.trim()},requestId=crypto.randomUUID();
   if(editing)control.send('branch-revise',{requestId,branch:branch.code,expectedRevision:branch.revision,...values,active:checkValue(f,'active')});
   else control.send('branch-create',{requestId,code:v.code.trim(),...values});
  },uiMessage("حفظ الفرع")),btn(uiMessage("إلغاء"),()=>detail.replaceChildren()));
 };
 control.onRefresh(async()=>{const d=await api('branches',{});if(!body.isConnected)return;current=d;const detail=E('div',null,'settings-editor'),warehouses=E('div');const writable=ctx.can('profile')&&ctx.operation('branch-create');
  const view=(b)=>{const rows=d.warehouses.filter(w=>w.branch===b.code);warehouses.replaceChildren(section(uiMessage("مستودعات {0}",b.nameAr),table([uiMessage("الرمز"),uiMessage("المستودع")],rows.map(w=>[w.code,w.name]))));
   if(b.code!=='MAIN'&&b.active&&ctx.can('profile')&&ctx.operation('branch-warehouse'))warehouses.append(form([codeField(ctx,'warehouse',uiMessage("رمز المستودع")),field('name',uiMessage("اسم المستودع"))],v=>control.send('branch-warehouse',{requestId:crypto.randomUUID(),branch:b.code,warehouse:v.warehouse.trim(),name:v.name.trim()}),uiMessage("إضافة مستودع للفرع")));
  };
  const list=table([uiMessage("الرمز"),uiMessage("الفرع"),uiMessage("المدينة"),uiMessage("الحالة"),uiMessage("المستودعات"),uiMessage("الإجراء")],d.branches.map(b=>[b.code,b.nameAr+' / '+b.nameEn,b.city||'—',(b.active?uiMessage("نشط"):uiMessage("موقوف")),d.warehouses.filter(w=>w.branch===b.code).length,add(E('div',null,'actions'),btn('عرض المستودعات',()=>view(b)),...(b.code!=='MAIN'&&ctx.can('profile')&&ctx.operation('branch-revise')?[btn('تعديل',()=>modify(b,detail))]:[]))]));
  body.replaceChildren(E('p',uiMessage("الفروع النشطة: {0} من {1}",d.activeCount,d.maxBranches)),...(writable?[btn(uiMessage("إضافة فرع"),()=>modify(null,detail),true)]:[]),list,detail,warehouses);
 });queueMicrotask(control.refresh);return panel;
}
const moduleNames={accounting:'المحاسبة',bank:'البنوك',sales:'المبيعات',purchasing:'المشتريات',inventory:'المخزون',pos:'نقاط البيع',hr:'الموارد البشرية',payroll:'الرواتب',expenses:'المصروفات',projects:'المشاريع',assets:'الأصول',rental:'التأجير',manufacturing:'التصنيع'};
const roleNames={accountant:'محاسب',sales:'مبيعات',purchasing:'مشتريات',viewer:'عرض فقط'};
const actionWords={read:'قراءة',view:'عرض',print:'طباعة',export:'تصدير',create:'إنشاء',revise:'تعديل',save:'حفظ',post:'ترحيل',reverse:'عكس',delete:'حذف',confirm:'اعتماد',cancel:'إلغاء',pay:'دفع',list:'قائمة',detail:'تفاصيل',prepare:'تجهيز',queue:'قيد المراجعة',invoice:'فاتورة',trade:'مستند تجاري',receipt:'قبض',return:'مرتجع',state:'الوصول لمساحة العمل',account:'حساب',journal:'قيد',warehouse:'مستودع',party:'جهة',item:'صنف',settings:'إعدادات',notification:'إشعار',message:'رسالة',note:'ملاحظة',allocation:'تخصيص',branch:'فرع',bank:'بنك',sales:'مبيعات',supplier:'مورد',payment:'دفعة',stock:'مخزون',entry:'حركة',count:'جرد',approval:'اعتماد',history:'سجل',profile:'ملف',role:'دور',attendance:'حضور',leave:'إجازة',employee:'موظف',expense:'مصروف',claim:'مطالبة',balance:'رصيد',pos:'نقطة بيع',payroll:'رواتب',rental:'تأجير',order:'طلب',manufacturing:'تصنيع',project:'مشروع',asset:'أصل',fulfillment:'تنفيذ',service:'خدمة',progress:'إنجاز',discount:'خصم'};
const actionName=code=>code.split('-').map(x=>actionWords[x]??x).join(' · ');
function checks(ctx,title,name,values,selected,label){
 const {E,add}=ctx,box=E('fieldset',null,'settings-checklist');box.append(E('legend',uiLabel(title)));
 for(const value of values)box.append(checkField(E,name+':'+value,label(value),selected.includes(value)));
 return box;
}
function selectedChecks(form,prefix,allowed){return allowed.filter(k=>!!form.elements.namedItem(prefix+':'+k)?.checked);}
export function rolesPanel(ctx){
 const {E,add,btn,form,field,select,section,table,api}=ctx,body=E('div'),panel=section(uiMessage("الأدوار والصلاحيات التفصيلية"),body),control=adminController(ctx,'roles',body);panel.prepend(control.status);
 let cursor=null;
 control.onRefresh(async()=>{
  const [d,branches]=await Promise.all([api('roles/catalog',cursor?{before:cursor}:{}),api('branches',{})]);if(!body.isConnected)return;
  const {available}=d,editor=E('div',null,'settings-editor'),roleRows=d.profiles.map(r=>({...r,value:JSON.parse(r.input)}));
  const openRole=(row)=>{const v=row?.value??{},scope=checkField(E,'scoped',uiMessage("تقييد الوصول بالفروع"),Array.isArray(v.branchCodes));
   const base=select('baseRole',uiMessage("الدور الأساسي"),available.baseRoles.map(x=>[x,roleNames[x]]),v.baseRole??'viewer');if(row)base.querySelector('select').disabled=true;
   const active=checkField(E,'enabled',uiMessage("الدور متاح للتعيين"),v.enabled??true),costs=checkField(E,'costs',uiMessage("عرض التكاليف"),v.costs),profits=checkField(E,'profits',uiMessage("عرض الأرباح"),v.profits),discounts=checkField(E,'discounts',uiMessage("السماح بالخصومات"),v.discounts);
   const moduleBox=checks(ctx,'الوحدات المتاحة','module',available.modules,v.viewModules??[],x=>moduleNames[x]??x);
   const accessBox=checks(ctx,'العمليات المصرح بها','op',available.operations,v.operations??['state'],x=>actionName(x)+' ('+x+')');
   const branchBox=checks(ctx,'الفروع المسموحة','branch',branches.branches.filter(b=>b.active).map(b=>b.code),v.branchCodes??[],code=>branches.branches.find(b=>b.code===code)?.nameAr??code);
   const opSearch=E('input');opSearch.type='search';setUiProperty(opSearch,"placeholder",uiMessage("ابحث في العمليات…"));setUiAttribute(opSearch,'aria-label',uiMessage("البحث في الصلاحيات"));opSearch.oninput=()=>{const q=opSearch.value.toLowerCase().trim();for(const n of accessBox.querySelectorAll('label'))n.hidden=!n.textContent.toLowerCase().includes(q);};
   const searchWrap=add(E('div',null,'settings-op-search'),opSearch);
   const fields=[...(row?[]:[codeField(ctx,'code',uiMessage("رمز الدور"))]),field('nameAr',uiMessage("الاسم بالعربية"),v.nameAr),field('nameEn',uiMessage("الاسم بالإنجليزية"),v.nameEn),base,active,costs,profits,discounts,scope,branchBox,moduleBox,searchWrap,accessBox];
   const f=form(fields,(val,f)=>{
    const branchCodes=checkValue(f,'scoped')?selectedChecks(f,'branch',branches.branches.filter(b=>b.active).map(b=>b.code)):null,viewModules=selectedChecks(f,'module',available.modules),operations=selectedChecks(f,'op',available.operations);
    if(!operations.includes('state')){setUiText(control.status,uiMessage("صلاحية الوصول لمساحة العمل مطلوبة للدور النشط."));return;}
    if(branchCodes&&!branchCodes.length){setUiText(control.status,uiMessage("اختر فرعًا واحدًا على الأقل."));return;}
    if(branchCodes&&operations.some(x=>!available.branchOperations.includes(x))){setUiText(control.status,uiMessage("بعض العمليات غير متوافقة مع نطاق الفروع؛ أزلها أو ألغِ التقييد."));return;}
    const cmd={requestId:crypto.randomUUID(),code:row?.code??val.code.trim(),expectedRevision:row?.revision??0,nameAr:val.nameAr.trim(),nameEn:val.nameEn.trim(),baseRole:row?v.baseRole:val.baseRole,viewModules,operations,discounts:checkValue(f,'discounts'),costs:checkValue(f,'costs'),profits:checkValue(f,'profits'),enabled:checkValue(f,'enabled'),branchCodes};
    if(row&&v.enabled&&!cmd.enabled&&!confirm(translate(uiMessage("إيقاف هذا الدور يمنع المستخدمين المعينين به من الوصول. هل تريد المتابعة؟"))))return;
    control.send('roles/profile',cmd);
   },uiMessage("حفظ إصدار الدور"));
   branchBox.hidden=!scope.querySelector('input').checked;scope.querySelector('input').onchange=e=>branchBox.hidden=!e.target.checked;
   editor.replaceChildren(E('h4',(row?uiMessage("تعديل {0} · إصدار {1}",row.code,row.revision):uiMessage("إنشاء دور جديد"))),E('p',uiMessage("الدور يقيد الصلاحيات الأساسية ولا يمنح صلاحيات تتجاوزها. تغيير الإصدار يحتاج تعيينه للمستخدمين، وإيقافه يمنع الوصول فورًا.")),f,btn(uiMessage("إلغاء"),()=>editor.replaceChildren()));
  };
  const assign=(member)=>{const eligible=roleRows.filter(r=>r.value.baseRole===member.role&&r.value.enabled);
   const dropdown=select('profile',uiMessage("إصدار الدور المخصص"),[['',uiMessage("إزالة التقييد المخصص (الدور الأساسي)")],...eligible.map(r=>[r.code,r.value.nameAr+' · إصدار '+r.revision])],eligible.some(r=>r.code===member.assignment?.profile)?member.assignment.profile:'');
   const f=form([dropdown],v=>{const r=eligible.find(r=>r.code===v.profile);if(!r&&!confirm(translate(uiMessage("إزالة التقييد تعيد صلاحيات الدور الأساسي كاملة. هل أنت متأكد؟"))))return;control.send('roles/assign',{requestId:crypto.randomUUID(),login:member.login,expectedRevision:member.assignment?.revision??0,profile:r?.code??null,profileRevision:r?.revision??null});},uiMessage("تعيين الدور"));
   editor.replaceChildren(E('h4',uiMessage("تعيين صلاحيات {0}",member.login)),E('p',uiMessage("يُربط المستخدم بإصدار محدد. اختر الإصدار المعروض، ولا ترفع صلاحياته عن الدور الأساسي.")),f,btn(uiMessage("إلغاء"),()=>editor.replaceChildren()));
  };
  const roleTable=table([uiMessage("الرمز"),uiMessage("الدور"),uiMessage("الدور الأساسي"),uiMessage("الإصدار"),uiMessage("الحالة"),uiMessage("الإجراء")],roleRows.map(r=>[r.code,r.value.nameAr,uiLabel(roleNames[r.value.baseRole]),r.revision,(r.value.enabled?uiMessage("متاح"):uiMessage("موقوف")),ctx.writeAccess()?btn('تعديل',()=>openRole(r)):'—']));
  const memberTable=table([uiMessage("المستخدم"),uiMessage("الدور الأساسي"),uiMessage("الدور المخصص"),uiMessage("الحالة"),uiMessage("الإجراء")],d.members.map(m=>[m.login,uiLabel(roleNames[m.role]),(m.assignment?.profile?m.assignment.profile+' · '+m.assignment.profile_revision:uiMessage("الدور الأساسي")),(m.active?uiMessage("نشط"):uiMessage("موقوف")),m.active&&ctx.writeAccess()?btn('تعيين',()=>assign(m)):'—']));
  body.replaceChildren(E('p',uiMessage("التحكم الدقيق في الوحدات والعمليات والفروع والمعلومات المالية، مع سجل إصدارات ثابت.")),...(ctx.writeAccess()?[btn(uiMessage("إنشاء دور"),()=>openRole(null),true)]:[]),roleTable,add(E('div',null,'actions'),...(cursor?[btn(uiMessage("أول صفحة"),()=>{cursor=null;control.refresh();})]:[]),...(d.nextBefore?[btn(uiMessage("التالي"),()=>{cursor=d.nextBefore;control.refresh();})]:[])),E('h4',uiMessage("تعيينات المستخدمين")),memberTable,editor);
 });queueMicrotask(control.refresh);return panel;
}

export function monthlyBackupPanel(ctx){
 const {E,add,btn,field,form,section,table,api,writeAccess}=ctx,body=E('div'),panel=section(uiMessage("النسخ الاحتياطي الشهري"),body),control=adminController(ctx,'monthly-backup',body);panel.prepend(control.status);
 const download=(name,raw)=>{const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=E('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const password=(name,label)=>{const f=field(name,uiLabel(label),'','password'),i=f.querySelector('input');i.minLength=16;i.maxLength=256;i.autocomplete='new-password';return f;};
 control.onRefresh(async()=>{
  const [plan,vault]=await Promise.all([api('backup-plan'),api('backup-history')]);if(!body.isConnected)return;
  const current=E('p',(plan.enabled?uiMessage("النسخ التلقائي مفعّل"):uiMessage("النسخ التلقائي غير مفعّل"))),keyStatus=E('p',(plan.keyId?uiMessage("بصمة مفتاح الاستعادة: {0}",plan.keyId.slice(0,16)):uiMessage("لم يُسجل مفتاح استعادة بعد")));
  const warning=E('p',(plan.enabled&&!plan.scheduleReady?uiMessage("تعذر جدولة التنبيه على الخادم. أعد المحاولة."):(plan.enabled?uiMessage("النسخة التالية: {0}",new Date(plan.nextMonthlyDue).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh',calendar:'gregory'})):uiMessage("لا تُرسل كلمات المرور أو مفتاح الاستعادة الخاص إلى الخادم."))));
  const first=E('div',null,'settings-preference-block');first.append(E('h4',uiMessage("1. إنشاء ملف مفتاح الاستعادة")),E('p',uiMessage("احفظ الملف المشفر وعبارة الحماية بشكل منفصل. لا يمكن استعادة النسخ الشهرية دون الملف والعبارة معًا.")));
  if(writeAccess())first.append(form([password('pass','عبارة حماية مفتاح الاستعادة'),password('confirmPass','تأكيد العبارة')],async(v,f)=>{
   const submit=f.querySelector('button[type=submit]');if(submit.disabled)return;submit.disabled=true;
   try{if(v.pass!==v.confirmPass)throw Error('Mismatch');const {createRecoveryKeyFile}=await import('./monthly-backup-crypto.mjs?v=73');const raw=await createRecoveryKeyFile(v.pass);const id=JSON.parse(raw).keyId.slice(0,16);download('NEXT-recovery-'+id+'.nextkey',raw);setUiText(control.status,uiMessage("تم تجهيز ملف المفتاح المشفر. احتفظ به ثم أعد اختياره لتفعيل الجدولة."));}
   catch{setUiText(control.status,uiMessage("تعذر إنشاء المفتاح. تحقق من تطابق العبارتين."));}finally{f.elements.pass.value='';f.elements.confirmPass.value='';submit.disabled=false;}
  },uiMessage("إنشاء وتنزيل ملف المفتاح")));
  const second=E('div',null,'settings-preference-block');second.append(E('h4',uiMessage("2. تفعيل النسخ الشهرية")),E('p',uiMessage("تحقق من ملف المفتاح المحفوظ قبل التفعيل. إذا غيرت المفتاح، احتفظ بالمفاتيح القديمة لاستعادة النسخ السابقة.")));
  if(writeAccess()){
   const fkey=field('keyFile',uiMessage("ملف مفتاح الاستعادة"),'','file');fkey.querySelector('input').accept='.nextkey,application/json';const acknowledge=checkField(E,'ack',uiMessage("احتفظت بنسخة آمنة من المفتاح وعبارة الحماية"),false);
   second.append(form([fkey,password('keyPass','عبارة حماية المفتاح'),acknowledge],async(v,f)=>{
    const submit=f.querySelector('button[type=submit]');if(submit.disabled)return;submit.disabled=true;
    try{if(!checkValue(f,'ack'))throw Error('Confirm');const file=f.elements.keyFile.files[0];if(!file||file.size>16384)throw Error('File');const {readRecoveryKeyFile,answerBackupChallenge}=await import('./monthly-backup-crypto.mjs?v=73'),key=await readRecoveryKeyFile(await file.text(),v.keyPass);f.elements.keyPass.value='';
     const challenge=await api('backup-challenge',{expectedRevision:plan.revision,spki:key.spki,keyId:key.keyId}),proof=await answerBackupChallenge(key.key,challenge.encrypted);
     await control.send('backup-configure',{requestId:crypto.randomUUID(),expectedRevision:plan.revision,enabled:true,spki:key.spki,keyId:key.keyId,challengeId:challenge.challengeId,proof});
    }catch{setUiText(control.status,uiMessage("تعذر التحقق من المفتاح. تحقق من الملف والعبارة وتأكيد الحفظ."));}finally{f.elements.keyPass.value='';submit.disabled=false;}
   },(plan.enabled?uiMessage("تغيير مفتاح النسخ الشهرية"):uiMessage("تفعيل النسخ التلقائي"))));
   if(plan.enabled)second.append(btn(uiMessage("إيقاف الجدولة"),()=>{if(confirm(translate(uiMessage("إيقاف النسخ الجديدة دون حذف النسخ السابقة؟"))))control.send('backup-configure',{requestId:crypto.randomUUID(),expectedRevision:plan.revision,enabled:false,spki:plan.spki,keyId:plan.keyId});}));
  }
  const retrieval=E('div',null,'settings-preference-block');retrieval.append(E('h4',uiMessage("3. النسخ المحفوظة وسلامتها")),E('p',uiMessage("النسخة تحفظ في خزنة مشفرة منفصلة عن سجلات المنشأة داخل الاستضافة. احتفظ بنسخة خارج الاستضافة أيضًا. السعة الحالية {0} من {1} ميغابايت.",(vault.usedBytes/1024/1024).toFixed(2),(vault.budgetBytes/1024/1024).toFixed(0))));
  if(vault.warning)retrieval.append(E('p',uiMessage("تنبيه: اقتربت مساحة الخزنة من الحد. نزّل النسخ واحفظها خارج الاستضافة. لا تُحذف النسخ تلقائيًا.")));
  if(plan.enabled&&writeAccess())retrieval.append(btn(uiMessage("إنشاء نسخة اختبار اليوم"),async()=>{try{const r=await api('backup-run',{});setUiText(control.status,(r.state==='Stored'?uiMessage("تم التحقق من حفظ النسخة في الخزنة."):(r.state==='Busy'?uiMessage("هناك عملية نسخ جارية. أعد التحقق بعد قليل."):uiMessage("تعذر التحقق من حفظ النسخة."))));await control.refresh();}catch{setUiText(control.status,uiMessage("تعذر تنفيذ عملية النسخ."));}},true));
  const rows=vault.artifacts.map(r=>{const link=E('a',uiMessage("تنزيل"),'btn');link.href='/api/backup-download?slot='+encodeURIComponent(r.slot);link.download='NEXT-'+r.slot+'.nextbackup';return [r.slot.startsWith('baseline-')?'نسخة اختبار '+r.slot.slice(9):r.slot,new Date(r.captured).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh',calendar:'gregory'}),(r.bytes/1024/1024).toFixed(2)+' MB',r.key_id.slice(0,12),r.sha.slice(0,12),link];});
  retrieval.append(rows.length?table([uiMessage("الفترة"),uiMessage("تاريخ الحفظ الفعلي"),uiMessage("الحجم"),uiMessage("المفتاح"),uiMessage("بصمة الملف"),uiMessage("التنزيل")],rows):E('p',uiMessage("لا توجد نسخة محفوظة بعد.")));
  const failed=plan.status.filter(r=>r.state==='Failed'&&!vault.artifacts.some(x=>x.slot===r.slot));if(failed.length)retrieval.append(E('p',uiMessage("تعذر حفظ النسخ التالية؛ ستتم إعادة محاولة النسخ المجدولة:")),table([uiMessage("الفترة"),uiMessage("آخر محاولة"),uiMessage("الحالة")],failed.map(r=>[r.slot,r.attempted,uiMessage("تعذر التحقق")])));
  const savedMonths=new Set(vault.artifacts.map(r=>r.slot)),missing=[];if(plan.enabled&&plan.startMonth){const limit=new Date(Date.now()+10800000).toISOString().slice(0,7);let m=plan.startMonth;while(m<limit&&missing.length<120){if(!savedMonths.has(m))missing.push(m);const [y,n]=m.split('-').map(Number);m=new Date(Date.UTC(y,n,1)).toISOString().slice(0,7);}}if(missing.length)retrieval.append(E('p',uiMessage("فترات لم تُحفظ بعد: {0}؛ النسخ المتأخرة تحمل تاريخ الحفظ الفعلي.",missing.join('، '))));
  const folder=E('div',null,'settings-preference-block');folder.append(E('h4',uiMessage("4. مجلد النسخ على جهازك")),E('p',uiMessage("النسخ الشهرية تحفظ على الخادم حتى عند إغلاق المتصفح. يمكن نسخ الملفات المشفرة إلى مجلد تختاره عند فتح النظام وبقاء صلاحية المجلد متاحة. لا يستطيع المتصفح الكتابة إلى جهاز مغلق.")));
  const fs=await import('./backup-folder.mjs');if(!body.isConnected)return;if(fs.folderSupported()){
   try{const handle=await fs.getFolder(ctx.actorKey);folder.append(E('p',(handle?uiMessage("المجلد المحدد: {0}",handle.name):uiMessage("لم يتم تحديد مجلد محلي"))));
    const sync=async(h)=>{try{const r=await fs.syncBackupFolder({actorKey:ctx.actorKey,tenant:ctx.tenant,api,handle:h,manual:true});setUiText(control.status,(r.state==='Verified'?uiMessage("تم التحقق من {0} ملف محلي.",r.copied+r.verified):(r.state==='PermissionRequired'?uiMessage("يلزم تجديد إذن المجلد."):uiMessage("تعذر التحقق من المجلد المحلي."))));}catch{setUiText(control.status,uiMessage("تعذر التحقق من النسخة المحلية. لم يُستبدل أي ملف موجود."));}};
    folder.append(btn(uiMessage("اختيار مجلد الحفظ"),async()=>{try{const h=await fs.chooseBackupFolder(ctx.actorKey);await sync(h);await control.refresh();}catch{setUiText(control.status,uiMessage("لم يتم اختيار مجلد الحفظ."));}}));
    if(handle)folder.append(btn(uiMessage("مزامنة المجلد الآن"),async()=>{try{if(await handle.requestPermission({mode:'readwrite'})==='granted')await sync(handle);else setUiText(control.status,uiMessage("لا يوجد إذن للمجلد."));}catch{setUiText(control.status,uiMessage("تعذر الوصول إلى المجلد."));}}),btn(uiMessage("إلغاء ربط المجلد"),async()=>{await fs.forgetBackupFolder(ctx.actorKey);await control.refresh();}));
   }catch{folder.append(E('p',uiMessage("تعذر حفظ إعداد المجلد على هذا المتصفح.")));}
  }else folder.append(E('p',uiMessage("اختيار مجلد مباشر غير مدعوم هنا. يمكنك تنزيل ملفات النسخ من الجدول.")));
  body.replaceChildren(current,keyStatus,warning,first,second,retrieval,folder);
 });queueMicrotask(control.refresh);return panel;
}

export function membersPanel(ctx){
 const {E,add,section,btn,field,select,form,table,api,writeAccess}=ctx,body=E('div'),status=E('p',null,'workspace-status'),secret=E('div',null,'settings-member-secret'),list=E('div'),history=E('div'),search=E('input');const panel=section(uiMessage("المستخدمون"),status,secret,body,list,history);
 let members=[],running=false,query='',filter='All';
 search.type='search';setUiProperty(search,"placeholder",uiMessage("ابحث عن مستخدم…"));setUiAttribute(search,'aria-label',uiMessage("البحث عن مستخدم"));
 const showSecret=r=>{const code=E('code',r.key);code.dir='ltr';secret.replaceChildren(E('p',uiMessage("مفتاح جديد لـ {0}، يظهر مرة واحدة فقط. سلّمه للمستخدم بشكل آمن.",r.login)),code,btn(uiMessage("نسخ المفتاح"),async()=>{try{await navigator.clipboard.writeText(r.key);setUiText(status,uiMessage("تم نسخ المفتاح."));}catch{setUiText(status,uiMessage("تعذر النسخ التلقائي؛ انسخ المفتاح الظاهر يدويًا."));}}),btn(uiMessage("إخفاء المفتاح"),()=>secret.replaceChildren()));};
 async function mutate(path,v,f){
  if(running)return;running=true;panel.querySelectorAll('button').forEach(x=>x.disabled=true);secret.replaceChildren();
  try{const r=await api(path,v);setUiText(status,(path==='member/deactivate'?uiMessage("تم إيقاف المستخدم وإغلاق جلساته."):uiMessage("تم إنشاء المفتاح الجديد.")));if(r.key)showSecret(r);f?.reset();}
  catch(e){setUiText(status,(e.definitive?((uiLabel(adminErrors[e.message])||({'Account name unavailable':'اسم المستخدم غير متاح.','Member limit reached':'بلغت الحد المسموح للمستخدمين.','Member inactive':'المستخدم موقوف؛ أعد تفعيله بمفتاح جديد.','Member already active':'المستخدم نشط بالفعل.'})[e.message])||uiMessage("رفض الخادم العملية.")):uiMessage("لم تتأكد نتيجة العملية. حدّث القائمة؛ إذا تغير المفتاح ولم يظهر، استخدم إعادة تعيين المفتاح صراحةً.")));}
  finally{running=false;panel.querySelectorAll('button').forEach(x=>x.disabled=false);await refresh();}
 }
 function render(){
  const shown=members.filter(m=>(filter==='All'||(filter==='active')===!!m.active)&&[m.login,roleNames[m.role]??'مالك المنشأة'].join(' ').toLowerCase().includes(query));
  list.replaceChildren(E('p',uiMessage("المستخدمون: {0} · النشطون: {1}",members.length,members.filter(m=>m.active).length)),table([uiMessage("اسم المستخدم"),uiMessage("الدور الأساسي"),uiMessage("الحالة"),uiMessage("الإجراء")],shown.map(m=>[m.login,(uiLabel(roleNames[m.role])??uiMessage("مالك المنشأة")),(m.active?uiMessage("نشط"):uiMessage("موقوف")),m.role==='owner'?'—':add(E('div',null,'actions'),...(m.active?[btn('إيقاف',()=>{if(confirm('إيقاف '+m.login+' وإغلاق جميع جلساته؟'))mutate('member/deactivate',{login:m.login});}),...(writeAccess()?[btn('إعادة تعيين المفتاح',()=>{if(confirm('إبطال المفتاح الحالي وجميع جلسات '+m.login+' وإصدار مفتاح جديد؟'))mutate('member/reset-key',{login:m.login});})]:[])]:writeAccess()?[btn('إعادة تفعيل',()=>{if(confirm('إعادة تفعيل '+m.login+' بمفتاح جديد، وفق حد الباقة؟'))mutate('member/reactivate',{login:m.login});})]:[]))])));
 }
 async function refresh(){try{const r=await api('members');if(!panel.isConnected)return;members=r.members;render();}catch{if(panel.isConnected)list.replaceChildren(E('p',uiMessage("تعذر تحميل المستخدمين.")),btn(uiMessage("إعادة المحاولة"),refresh));}}
 async function loadHistory(cursor=null){try{const r=await api('member/history',cursor?{before:cursor}:{});if(!history.isConnected)return;const names={create:'إنشاء مستخدم',deactivate:'إيقاف وإغلاق الجلسات','reset-key':'إعادة تعيين المفتاح',reactivate:'إعادة تفعيل'};history.replaceChildren(E('h4',uiMessage("سجل إدارة المستخدمين")),table([uiMessage("العملية"),uiMessage("المستخدم"),uiMessage("نفذها"),uiMessage("التاريخ")],r.events.map(x=>[(uiLabel(names[x.action])??x.action),x.member,x.actor,new Date(x.created).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh',calendar:'gregory'})])),...(cursor?[btn(uiMessage("الصفحة الأولى"),()=>loadHistory())]:[]),...(r.next?[btn(uiMessage("التالي"),()=>loadHistory(r.next))]:[]));}catch{setUiText(history,uiMessage("تعذر تحميل سجل إدارة المستخدمين."));}}
 const filterBox=E('select');for(const [v,t] of [['All','كل الحالات'],['active','نشط'],['inactive','موقوف']]){const o=E('option',uiLabel(t));o.value=v;filterBox.append(o);}setUiAttribute(filterBox,'aria-label',uiMessage("حالة المستخدم"));filterBox.onchange=()=>{filter=filterBox.value;render();};search.oninput=()=>{query=search.value.toLowerCase().trim();render();};
 if(writeAccess()){const login=field('login',uiMessage("اسم المستخدم"));login.querySelector('input').pattern='[a-z][a-z0-9_.\\-]{2,39}';login.querySelector('input').maxLength=40;login.querySelector('input').dir='ltr';body.append(form([login,select('role',uiMessage("الصلاحية الأساسية"),Object.entries(roleNames))],(v,f)=>mutate('member/create',v,f),uiMessage("إنشاء مستخدم")));}
 body.append(add(E('div',null,'actions'),search,filterBox,btn(uiMessage("تحديث القائمة"),refresh),btn(uiMessage("سجل إدارة المستخدمين"),()=>loadHistory())));
 queueMicrotask(refresh);return panel;
}


// Owner-only employee account mapping is administration, not a financial
// register. No subscription/cost-center access is granted by displaying it.
export function expenseMembersPanel(ctx){
 const {E,add,section,btn,select,form,table,api,company,writeAccess}=ctx;
 const body=E('div'),status=E('p',null,'workspace-status'),panel=section(uiMessage("ربط حسابات الموظفين بالمطالبات الشخصية"),E('p',uiMessage("يتيح الربط تقديم المطالبات الشخصية دون صلاحية الاطلاع على سجلات المصروفات. لا يمكن تبديل هوية موظف لحساب قائم."),'field-note'),status,body);let busy=false;
 async function load(){try{
  const [m,b,v]=await Promise.all([api('members'),api('expense-members'),api('expense-view',{tab:'direct',page:1,query:'',from:company.open_from,to:company.open_to,status:'All',category:'All',type:'All',mode:'All',reportGroup:'category'})]);
  if(!panel.isConnected)return;const active=m.members.filter(x=>x.active===1&&x.role!=='owner'),bound=b.members,employees=v.expenses.employees;
  body.replaceChildren(table([uiMessage("الحساب"),uiMessage("الموظف"),uiMessage("الحالة"),''],bound.map(x=>[x.login,employees.find(e=>e.id===x.employee)?.name??x.employee,uiMessage(x.active?'نشط':'موقوف'),writeAccess()?btn(uiMessage(x.active?'إيقاف':'تفعيل'),()=>void change(x.login,x.employee,!x.active)):'—'])));
  const available=active.filter(x=>!bound.some(y=>y.login===x.login)),eligible=employees.filter(x=>x.status==='Active'&&!bound.some(y=>y.employee===x.id));
  if(writeAccess()&&available.length&&eligible.length)body.append(form([select('login',uiMessage("حساب المستخدم"),available.map(x=>[x.login,x.login])),select('employee',uiMessage("ملف الموظف"),eligible.map(x=>[x.id,x.number+' · '+x.name]))],v=>void change(v.login,v.employee,true),uiMessage("ربط")));
  else body.append(E('p',uiMessage("لا توجد حسابات أو ملفات موظفين غير مرتبطة متاحة."),'field-note'));
 }catch{setUiText(status,uiMessage("تعذر تحميل بيانات الربط."));}}
 async function change(login,employee,active){if(busy||!writeAccess())return;busy=true;try{await api('expense-member-bind',{login,employee,active});await load();setUiText(status,uiMessage("تم حفظ بيانات الربط."));}catch{setUiText(status,uiMessage("تعذر حفظ بيانات الربط. حدّث السجل قبل إعادة المحاولة."));}finally{busy=false;}}
 queueMicrotask(()=>void load());return panel;
}
