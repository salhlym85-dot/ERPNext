// The workbench routes decisions through the original protected domain
// commands. Payroll and annual closing retain their existing review gates.
export const newApprovalsUI=()=>({kind:'',page:1,compose:null,dirty:false,busy:false});
export function resetApprovalsUI(u){Object.assign(u,newApprovalsUI());}
export const approvalsQueryFor=u=>({kind:u.kind,page:u.page});
const names={claims:'مطالبات الموظفين',leave:'طلبات الإجازة',payroll:'مسيرات الرواتب',fiscal:'مراجعة الإقفال السنوي'};
const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
export function renderApprovalsScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,money,api,save,draw,setState,pendingWrite,go}=ctx,w=state.approvals;if(!w){root.append(heading('مركز الموافقات','أكمل بيانات المنشأة أولًا'));return;}const kind=w.kind;
 const status=t=>{const n=root.querySelector('#status');if(n)n.textContent=t;},error=e=>status(ctx.errors[e.message]||'تعذرت العملية: '+e.message);
 const abandon=()=>!ui.dirty||confirm('مغادرة التعديلات غير المحفوظة؟'),clear=()=>{ui.compose=null;ui.dirty=false;},guard=fn=>async()=>{if(ui.busy||pendingWrite())return;ui.busy=true;try{await fn();}catch(e){error(e);}finally{ui.busy=false;}};
 async function load(k,p=1){if(!abandon())return;const prev={...ui};Object.assign(ui,{kind:k,page:p});try{const r=await api('approvals-view',approvalsQueryFor(ui));clear();setState(r);draw();}catch(e){Object.assign(ui,prev);error(e);}}
 function compose(row,decision){if(!abandon())return;ui.compose={row,decision};ui.dirty=false;draw();queueMicrotask(()=>root.querySelector('.approval-compose')?.scrollIntoView({block:'start',behavior:'smooth'}));}
 const pager=()=>{const prev=btn('السابق',guard(()=>load(kind,w.page-1))),next=btn('التالي',guard(()=>load(kind,w.page+1)));prev.disabled=w.page<=1;next.disabled=w.page>=w.pages;return add(E('div',null,'pagination'),prev,E('span',w.page+' / '+w.pages+' · '+w.count+' طلب'),next);};
 const nav=add(E('div',null,'actions'),...w.available.map(k=>btn(names[k]+' ('+w.counts[k]+')',guard(()=>load(k)),kind===k)));
 root.append(heading('مركز الموافقات','مراجعة الطلبات المستحقة قبل اعتمادها في محركاتها الأصلية',nav),add(E('div',null,'insights asset-metrics'),...w.available.map(k=>add(E('div',null,'home-metric'),E('span',names[k]),E('strong',w.counts[k]??0)))));
 const acts=r=>add(E('div',null,'actions'),btn('اعتماد',()=>compose(r,'Approve'),true),btn('رفض',()=>compose(r,'Reject')));
 let body;
 if(kind==='claims')body=table(['المطالبة','الموظف','التاريخ','المرجع','القيمة','الإجراءات'],w.rows.map(r=>[r.id,r.employeeName,r.date,r.reference,money(r.amountMinor),add(acts(r),btn('تفاصيل ومستندات',()=>go('expenses','claim:'+r.id)))]));
 if(kind==='leave')body=table(['الطلب','الموظف','من','إلى','السبب','الإجراءات'],w.rows.map(r=>[r.id,r.name,r.from,r.to,r.details.reason??'—',acts(r)]));
 if(kind==='payroll')body=table(['الشهر','أعده','إجمالي الرواتب','الصافي','انتهاء المعاينة','الإجراء'],w.rows.map(r=>[r.month,r.preparer,money(r.totals.grossMinor),money(r.totals.netMinor),new Date(r.expires).toLocaleString('ar-SA'),btn('مراجعة المسير',()=>go('payroll',r.token),true)]));
 if(kind==='fiscal')body=table(['الفترة','البداية','النهاية','الحالة','الإجراء'],w.rows.map(r=>[r.id,r.from,r.to,'انتهت ولم تُقفل',btn('مراجعة الإقفال',()=>go('settings'),true)]));
 root.append(section(names[kind],...(kind==='payroll'?[E('p','المعاينات السارية فقط. يجب مراجعة المسير قبل اعتماده وترحيله.')]:kind==='fiscal'?[E('p','لا يتم إقفال أي سنة تلقائيًا. تُراجع نتائج الفحوص من إعدادات الفترة المالية.')]:[]),add(E('div',null,'table-scroll'),body),pager()));
 if(!ui.compose)return;const {row,decision}=ui.compose,approve=decision==='Approve',panel=E('section',null,'card workspace-panel approval-compose'),cancel=btn('إلغاء',()=>{if(abandon()){clear();draw();}});
 panel.append(heading((approve?'اعتماد':'رفض')+' الطلب '+row.id,kind==='claims'?row.employeeName+' · '+money(row.amountMinor):(row.name??'')+' · '+row.from+' — '+row.to,cancel));
 let f;if(kind==='claims'){
  if(approve&&!w.payable?.length){panel.append(E('p','أنشئ حساب التزامات مخصصًا لتعويض الموظفين قبل الاعتماد.'));root.append(panel);return;}
  f=form([field('date','تاريخ القرار',today(),'date'),...(approve?[select('payableAccount','حساب ذمم تعويض الموظفين',w.payable.map(x=>[x.code,x.code+' · '+x.name]),w.control??w.payable[0]?.code)]:[]),field('reason','سبب القرار')],v=>{if(confirm(approve?'اعتماد المطالبة وإثبات المصروف؟':'رفض المطالبة دون قيد؟'))save('claim-decide',{requestId:'REQ-'+crypto.randomUUID(),claim:row.id,date:v.date,kind:decision,reason:v.reason.trim(),...(approve?{payableAccount:v.payableAccount}:{})},clear);},approve?'اعتماد المطالبة':'رفض المطالبة');
 }else if(kind==='leave')f=form([field('reason','سبب القرار')],v=>{if(confirm(approve?'اعتماد الإجازة وتحديث سجلات الحضور حسب السياسة؟':'رفض طلب الإجازة؟'))save('leave-decide',{requestId:'REQ-'+crypto.randomUUID(),leave:row.id,kind:decision,reason:v.reason.trim()},clear);},approve?'اعتماد الإجازة':'رفض الإجازة');
 if(f){f.addEventListener('input',()=>{ui.dirty=true;});panel.append(f);root.append(panel);}
}
