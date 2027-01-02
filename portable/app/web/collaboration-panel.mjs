import {uiMessage,uiLabel,uiTextNode,setUiText,setUiAttribute,setUiProperty,uiOption,translate,setUiLanguage,switchLanguageNodes,markLanguageText} from './workspace-language.mjs';
// The workspace service remains the only authority for message recipients, note
// visibility and source-document access. Never persist private message bodies in browser storage.
export function createCollaborationUI(){
 return {tab:'messages',before:null,history:[],archived:{messages:false,notes:false},messageDraft:null,noteDraft:null,pending:null,busy:false,feedback:'',focus:null};
}
const stamp=v=>new Date(v).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh'});
const checked=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max;
const errorCopy=e=>e.message==='Permission denied'?'لا توجد صلاحية لهذا الإجراء.':e.message==='Note revision conflict'?'تغيرت الملاحظة من جلسة أخرى. حدّث السجل وأعد المراجعة.':'تعذر تنفيذ العملية. راجع الصلاحية والحقول ثم أعد المحاولة.';
export async function renderCollaboration({ui,tab,panel,E,add,btn,api,login,operation,writeAccess,canShare,open,valid,refreshUnread,openSource,context=null}){
 const alive=()=>valid()&&panel.isConnected&&!panel.hidden;
 const title=tab==='messages'?'الرسائل الداخلية':'الملاحظات';
 const pending=ui.pending;
 const content=E('div',null,'collaboration-content');panel.append(content);
 const actionArea=E('div',null,'actions collaboration-toolbar'),status=E('p',ui.feedback,'collaboration-status');status.setAttribute('role','status');content.append(actionArea,status);ui.feedback='';
 const rerender=()=>open(tab,{keepPage:true});
 async function submit(path,input,after){
  if(ui.busy||ui.pending)return;
  ui.pending={path,input:{...input,requestId:'REQ-'+crypto.randomUUID()},after,tab};
  return retry();
 }
 async function retry(){
  if(ui.busy||!ui.pending)return;ui.busy=true;const p=ui.pending;
  if(alive()){content.querySelectorAll('button,select,input,textarea').forEach(x=>x.disabled=true);setUiText(status,uiMessage("جارٍ التحقق من العملية…"));}
  try{await api(p.path,p.input);ui.pending=null;p.after?.();ui.feedback='تم الحفظ بنجاح';}
  catch(e){if(e.definitive){ui.pending=null;ui.feedback=errorCopy(e);}else ui.feedback='لم تتأكد نتيجة العملية. تحقق من نفس الطلب بدل إرساله مرة أخرى.';}
  finally{ui.busy=false;if(alive()){rerender();void refreshUnread();}}
 }
 if(pending){content.append(E('p',uiMessage("توجد عملية مراسلة أو ملاحظة لم تتأكد نتيجتها."),'field-note'),btn(uiMessage("التحقق من نفس العملية"),retry,true));return;}
 try{
  const query={includeArchived:ui.archived[tab],limit:20,before:ui.before};
  if(tab==='messages'&&ui.focus&&/^MSG-[0-9]{8}$/.test(ui.focus)){
   query.includeArchived=true;query.before='MSG-'+String(Number(ui.focus.slice(4))+1).padStart(8,'0');
  }
  const response=await api(tab,query);if(!alive())return;
  const rows=tab==='messages'?response.messages:response;
  if(!Array.isArray(rows))throw Error('Unexpected collaboration response');
  const next=tab==='messages'?response.nextBefore:rows.length===20?rows.at(-1).id:null;
  const editable=writeAccess();
  if(tab==='messages'){
   if(editable&&!ui.messageDraft&&operation('message-send')&&operation('message-recipients'))actionArea.append(btn(uiMessage("رسالة جديدة"),()=>{ui.messageDraft={recipient:'',subject:'',body:'',parent:null};rerender();},true));
   actionArea.append(E('span',uiMessage("غير مقروءة: {0}",response.unread),'pill'));
  }else if(editable&&!ui.noteDraft&&operation('note-create'))actionArea.append(btn(uiMessage("ملاحظة جديدة"),()=>{ui.noteDraft={title:'',body:'',visibility:'Private',referenceType:'Workspace',referenceId:null};rerender();},true));
  const filter=E('label',null,'collaboration-toggle'),archived=E('input');archived.type='checkbox';archived.checked=ui.archived[tab];archived.onchange=()=>{ui.archived[tab]=archived.checked;ui.before=null;ui.history=[];ui.focus=null;rerender();};filter.append(archived,E('span',uiMessage("إظهار المؤرشفة")));actionArea.append(filter);
  function elementField(name,label,value,max,multiline=false){
   const l=E('label',label),input=E(multiline?'textarea':'input');input.name=name;input.value=value;input.maxLength=max;input.required=true;if(multiline)input.rows=4;l.append(input);return {l,input};
  }
  if(tab==='messages'&&ui.messageDraft&&editable&&operation('message-send')&&operation('message-recipients')){
   const draft=ui.messageDraft,reply=draft.parent!==null,recipients=await api('message-recipients');if(!alive())return;
   const form=E('form',null,'collaboration-form'),select=E('select');select.name='recipient';select.required=true;const label=E('label',uiMessage("المستلم"));const placeholder=E('option',uiMessage("اختر مستخدمًا من منشأتك"));placeholder.value='';select.append(placeholder);
   for(const r of recipients.recipients){const o=E('option',r.login);o.value=r.login;select.append(o);}select.value=draft.recipient;select.disabled=reply;label.append(select);select.onchange=()=>draft.recipient=select.value;
   const subject=elementField('subject',uiMessage("الموضوع"),draft.subject,120),body=elementField('body',uiMessage("الرسالة"),draft.body,4000,true);subject.input.oninput=()=>draft.subject=subject.input.value;body.input.oninput=()=>draft.body=body.input.value;
   const send=btn((reply?uiMessage("إرسال الرد"):uiMessage("إرسال الرسالة")),()=>{},true);send.type='submit';form.append(E('h3',(reply?uiMessage("رد على الرسالة"):uiMessage("رسالة داخلية جديدة"))),label,subject.l,body.l,add(E('div',null,'actions'),send,btn(uiMessage("إلغاء"),()=>{ui.messageDraft=null;rerender();})));
   form.onsubmit=e=>{e.preventDefault();if(!select.value||!checked(draft.subject,120)||!checked(draft.body,4000)){setUiText(status,uiMessage("أكمل المستلم والموضوع ونص الرسالة."));return;}void submit('message-send',{recipient:select.value,parent:draft.parent,subject:draft.subject.trim(),body:draft.body.trim()},()=>{ui.messageDraft=null;ui.before=null;ui.history=[];ui.focus=null;});};content.append(form);
  }
  if(tab==='notes'&&ui.noteDraft&&editable){
   const draft=ui.noteDraft,editing=!!draft.id;if(!operation(editing?'note-revise':'note-create'))ui.noteDraft=null;
   else{
    const form=E('form',null,'collaboration-form'),titleField=elementField('title',uiMessage("عنوان الملاحظة"),draft.title,120),body=elementField('body',uiMessage("الملاحظة"),draft.body,4000,true);titleField.input.oninput=()=>draft.title=titleField.input.value;body.input.oninput=()=>draft.body=body.input.value;
    form.append(E('h3',(editing?uiMessage("تعديل الملاحظة"):uiMessage("ملاحظة جديدة"))));
    if(draft.referenceId)form.append(E('p',uiMessage("المستند المرتبط: {0}",draft.referenceId),'field-note'));
    if(!editing){const l=E('label',uiMessage("الرؤية")),v=E('select');v.name='visibility';for(const [value,name] of [['Private','خاصة بي'],...(canShare()?[['Team','فريق المنشأة']]:[])]){const x=E('option',uiLabel(name));x.value=value;v.append(x);}v.value=draft.visibility;v.onchange=()=>draft.visibility=v.value;l.append(v);form.append(l);}
    const save=btn(uiMessage("حفظ الملاحظة"),()=>{},true);save.type='submit';form.append(titleField.l,body.l,add(E('div',null,'actions'),save,btn(uiMessage("إلغاء"),()=>{ui.noteDraft=null;rerender();})));
    form.onsubmit=e=>{e.preventDefault();if(!checked(draft.title,120)||!checked(draft.body,4000)){setUiText(status,uiMessage("أكمل عنوان الملاحظة ونصها."));return;}const values=editing?{note:draft.id,expectedRevision:draft.revision,title:draft.title.trim(),body:draft.body.trim(),archived:draft.archived}:{visibility:draft.visibility,referenceType:draft.referenceType,referenceId:draft.referenceId,title:draft.title.trim(),body:draft.body.trim()};void submit(editing?'note-revise':'note-create',values,()=>{ui.noteDraft=null;ui.before=null;ui.history=[];});};content.append(form);
   }
  }
  const list=E('div',null,'collaboration-list');if(!rows.length)list.append(E('p',(tab==='messages'?uiMessage("لا توجد رسائل في هذا العرض."):uiMessage("لا توجد ملاحظات في هذا العرض.")),'field-note'));
  for(const r of rows){
   const row=E('article',null,'collaboration-record'+(r.status==='Unread'?' unread':'')),actions=E('div',null,'actions');row.dataset.record=r.id;
   if(tab==='messages'){
    const incoming=r.recipient===login;
    row.append(add(E('div',null,'notice-label'),E('strong',r.subject),E('span',(r.status==='Archived'?uiMessage("مؤرشفة"):(incoming?(r.status==='Unread'?uiMessage("جديدة"):uiMessage("مقروءة")):uiMessage("مرسلة"))),'pill')),E('small',(incoming?'من: '+r.sender:'إلى: '+r.recipient)+' · '+stamp(r.created)),E('p',r.body,'collaboration-body'));
    if(r.parent)row.append(E('small',uiMessage("رد على {0}",r.parent)));
    if(editable&&!ui.messageDraft&&operation('message-send')&&operation('message-recipients'))actions.append(btn(uiMessage("رد"),()=>{ui.messageDraft={recipient:incoming?r.sender:r.recipient,subject:r.subject.startsWith('رد: ')?r.subject:('رد: '+r.subject).slice(0,120),body:'',parent:r.id};ui.focus=null;rerender();}));
    if(editable&&operation('message-mark')){
     if(incoming&&r.status!=='Archived')actions.append(btn((r.status==='Unread'?uiMessage("تحديد كمقروء"):uiMessage("تحديد كغير مقروء")),()=>void submit('message-mark',{message:r.id,state:r.status==='Unread'?'Read':'Unread'})));
     if(r.status!=='Archived')actions.append(btn(uiMessage("أرشفة"),()=>void submit('message-mark',{message:r.id,state:'Archived'})));
     else if(incoming)actions.append(btn(uiMessage("إعادة إلى الوارد"),()=>void submit('message-mark',{message:r.id,state:'Read'})));
    }
   }else{
    row.append(add(E('div',null,'notice-label'),E('strong',r.title),E('span',(r.archived?'مؤرشفة · ':'')+(r.visibility==='Private'?'خاصة':'الفريق'),'pill')),E('small',uiMessage("{0} · {1} · إصدار {2}",r.author,stamp(r.updated),r.revision)),E('p',r.body,'collaboration-body'));
    if(r.referenceId){row.append(E('small',uiMessage("مرجع المستند: {0}",r.referenceId)));actions.append(btn(uiMessage("فتح المستند المرتبط"),()=>void openSource(r.referenceId,status)));}
    if(r.canEdit&&editable&&!ui.noteDraft&&operation('note-revise')){
     actions.append(btn(uiMessage("تعديل الملاحظة"),()=>{ui.noteDraft={...r};rerender();}));
     actions.append(btn((r.archived?uiMessage("استعادة الملاحظة"):uiMessage("أرشفة الملاحظة")),()=>void submit('note-revise',{note:r.id,expectedRevision:r.revision,title:r.title,body:r.body,archived:!r.archived})));
    }
   }
   row.append(actions);list.append(row);
  }
  content.append(list);
  if(ui.focus){const focused=[...list.children].find(x=>x.dataset.record===ui.focus);if(focused){focused.classList.add('focused-record');focused.scrollIntoView({block:'nearest'});}ui.focus=null;}
  const paging=E('div',null,'pagination'),prev=btn(uiMessage("الأحدث"),()=>{ui.before=ui.history.pop()??null;rerender();}),more=btn(uiMessage("الأقدم"),()=>{ui.history.push(ui.before);ui.before=next;rerender();});prev.disabled=!ui.history.length;more.disabled=!next;paging.append(prev,more);content.append(paging);
 }catch(e){if(alive()){setUiText(status,errorCopy(e));content.append(btn(uiMessage("إعادة المحاولة"),rerender));}}
}
