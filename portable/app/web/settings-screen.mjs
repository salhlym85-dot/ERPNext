// Settings sections use the existing operational settings engine. Company and
// personal revisions remain separate; an uncertain response retries the same ID.
const categoryLabels={inventory:'المخزون',pos:'نقاط البيع',messages:'الرسائل',notes:'الملاحظات',system:'النظام'};
const policyLabels={stockLow:'انخفاض رصيد المخزون',drawerVariance:'فروقات النقد عند إغلاق الوردية',staleDraft:'مسودات نقطة البيع المتأخرة'};
const revisions=new Map();
export function preferencesPanel(ctx){
 const {E,add,section,btn,field,form,table,api,operation,writeAccess}=ctx;
 const content=E('div'),status=E('p',null,'workspace-status');
 const panel=section('التنبيهات والتفضيلات',status,content);panel.id='settings-preferences';
 if(!operation('settings-read')){content.textContent='لا تتوفر صلاحية قراءة التفضيلات.';return panel;}
 let generation=0,saving=false;
 const check=(name,label,checked)=>{const wrapper=E('label',label,'settings-toggle'),input=E('input');input.name=name;input.type='checkbox';input.checked=checked;wrapper.append(input);return wrapper;};
 const checked=(f,key)=>f.elements.namedItem(key).checked;
 const makeHistory=(scope)=>{const box=E('div');return add(E('div'),btn('سجل التعديلات',async()=>{try{const rows=await api('settings-history',{scope});if(!box.isConnected)return;box.replaceChildren(table(['الإصدار','المستخدم','التاريخ'],rows.map(r=>[r.revision,r.actor,r.created])));}catch{box.textContent='تعذر تحميل السجل.';}}),box);};
 function editor(scope,data,actorKey){
  const snapshot=data[scope],id=actorKey+':'+scope,previous=revisions.get(id);
  const info=E('p','الإصدار الحالي: '+snapshot.revision);
  let fields,build;
  if(scope==='company'){
   const a=snapshot.value.alerts;
   fields=[...Object.entries(policyLabels).map(([k,l])=>check(k,l,a[k])),field('stockThreshold','حد انخفاض المخزون',a.stockThreshold,'number'),field('staleDraftHours','عدد ساعات تأخر المسودة',a.staleDraftHours,'number')];
   const n=fields[3].querySelector('input');n.min=0;n.max=1000000;n.step=1;
   const h=fields[4].querySelector('input');h.min=1;h.max=168;h.step=1;
   build=f=>({...snapshot.value,alerts:{stockLow:checked(f,'stockLow'),drawerVariance:checked(f,'drawerVariance'),staleDraft:checked(f,'staleDraft'),stockThreshold:Number(f.elements.stockThreshold.value),staleDraftHours:Number(f.elements.staleDraftHours.value)}});
  }else{
   fields=Object.entries(categoryLabels).map(([k,l])=>check(k,'كتم إشعارات '+l,snapshot.value.mutedCategories.includes(k)));
   build=f=>({...snapshot.value,mutedCategories:Object.keys(categoryLabels).filter(k=>checked(f,k))});
  }
  async function send(cmd,f){
   if(saving)return;saving=true;revisions.set(id,cmd);status.textContent='جارٍ حفظ التفضيلات…';f?.querySelectorAll('input,button').forEach(x=>x.disabled=true);
   try{await api('settings-save',cmd);revisions.delete(id);status.textContent='تم حفظ التفضيلات.';await refresh();}
   catch(e){if(e.definitive){revisions.delete(id);status.textContent=e.message==='Settings revision conflict'?'تغيرت التفضيلات من جلسة أخرى؛ أعد تحميلها قبل التحرير.':'رفض الخادم التعديل؛ تحقق من الصلاحيات والقيم.';await refresh();}
    else{status.textContent='لم تتأكد نتيجة الحفظ. تحقق من نفس الطلب قبل إجراء تعديل آخر.';await refresh(false);}}
   finally{saving=false;}
  }
  const f=form(fields,(_,f)=>send({requestId:crypto.randomUUID(),scope,expectedRevision:snapshot.revision,value:build(f)},f),'حفظ التفضيلات');
  const box=add(E('div',null,'settings-preference-block'),E('h4',scope==='company'?'سياسة تنبيهات المنشأة':'إشعاراتي الشخصية'),info);
  if(previous){box.append(E('p','يوجد تعديل لم تتأكد نتيجته.'),btn('التحقق من نفس التعديل',()=>send(previous,null),true));}
  else if(operation('settings-save')&&writeAccess())box.append(f);
  else {f.querySelectorAll('input,button').forEach(n=>n.disabled=true);box.append(f,E('p','عرض فقط'));}
  if(operation('settings-history'))box.append(makeHistory(scope));
  return box;
 }
 async function refresh(showLoading=true){
  const token=++generation;if(showLoading)content.textContent='جارٍ تحميل التفضيلات…';
  try{const data=await api('settings-read',{});if(token!==generation||!panel.isConnected)return;const actorKey=ctx.actorKey;
   content.replaceChildren(editor('user',data,actorKey));if(data.canEditCompany)content.append(editor('company',data,actorKey));
  }catch{if(token===generation&&panel.isConnected)content.replaceChildren(E('p','تعذر تحميل التفضيلات.'),btn('إعادة المحاولة',()=>refresh()));}
 }
 queueMicrotask(()=>refresh());return panel;
}
export function settingsNavigation(sections,{E,btn}){
 const nav=E('nav',null,'settings-navigation');nav.setAttribute('aria-label','أقسام الإعدادات');
 for(const [label,section] of sections){const item=btn(label,()=>section.scrollIntoView({behavior:'smooth',block:'start'}));nav.append(item);}
 return nav;
}
