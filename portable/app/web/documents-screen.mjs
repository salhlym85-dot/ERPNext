import {uiMessage,uiLabel,uiTextNode,setUiText,setUiAttribute,setUiProperty,uiOption,translate,setUiLanguage,switchLanguageNodes,markLanguageText} from './workspace-language.mjs';
// The register never creates documents. Every open or download uses the
// existing authorized detail, print or attachment endpoint.
export const newDocumentsUI=()=>({family:'All',query:'',from:'',to:'',page:1,busy:false,selected:null});
export const documentsQueryFor=u=>({family:u.family,query:u.query,from:u.from||'1900-01-01',to:u.to||'9999-12-31',page:u.page});
export function renderDocumentsScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,money,api,draw,setState,go,allow,optional}=ctx,d=state.documentRegister;
 if(!d){root.append(heading(uiMessage("مركز المستندات"),uiMessage("أكمل إعداد المنشأة أولًا")));return;}
 const setStatus=t=>{const n=root.querySelector('#status');if(n)setUiText(n,t);};
 const guard=fn=>async()=>{if(ui.busy)return;ui.busy=true;try{await fn();}catch(e){setStatus(ctx.errors[e.message]??'تعذر تحميل المستندات. أعد المحاولة.');}finally{ui.busy=false;}};
 async function load(p){const prior={...ui};Object.assign(ui,p);try{const next=await api('documents-view',documentsQueryFor(ui));ui.page=next.documentRegister.page;ui.selected=null;setState(next);draw();}catch(e){Object.assign(ui,prior);throw e;}}
 function link(href,label,download=false){const l=E('a',uiLabel(label),'btn secondary');l.href=href;if(download)l.download='';else{l.target='_blank';l.rel='noopener';}return l;}
 const selected=d.rows.find(r=>r.family===ui.selected?.family&&r.id===ui.selected?.id);
 const openSource=r=>{ui.selected=null;return go(r.target,r.recordId??null,r.family==='confirmations'?{contactTab:'confirmation',confirmationId:r.id}:null);};
 const selectRow=r=>{ui.selected={family:r.family,id:r.id};draw();window.scrollTo({top:0});};
 const back=()=>{ui.selected=null;draw();window.scrollTo({top:0});};
 const tools=E('div',null,'actions');
 if(selected)tools.append(btn(uiMessage("العودة إلى السجل"),back));
 else {if(d.canPrint)tools.append(link('/api/documents-print?'+new URLSearchParams(documentsQueryFor(ui)),'طباعة السجل'));if(d.canExport)tools.append(btn(uiMessage("تصدير نتائج البحث"),guard(async()=>{const r=await fetch('/api/documents-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(documentsQueryFor(ui))});if(!r.ok)throw Error('Permission denied');const u=URL.createObjectURL(await r.blob());const a=link(u,'',true);a.download='NEXT-documents.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);})));}
 root.append(heading(uiMessage("مركز المستندات"),selected?(selected.number??selected.id):uiMessage("سجل موحد للمستندات الفعلية، مع فتح المصدر الأصلي والطباعة والمرفقات حسب الصلاحيات"),tools));
 if(!selected){
 const family=select('family',uiMessage("مجموعة المستندات"),[['All',uiMessage("جميع المجموعات")],...d.available.map(k=>[k,uiMessage('{0} ({1})',uiLabel(d.families[k]),d.counts[k])])],ui.family);
 const filters=form([family,optional(field('query',uiMessage("البحث"),ui.query)),optional(field('from',uiMessage("من تاريخ"),ui.from,'date')),optional(field('to',uiMessage("إلى تاريخ"),ui.to,'date'))],v=>guard(()=>load({...v,query:v.query.trim(),page:1}))(),uiMessage("بحث وتصفية"));filters.elements.query.maxLength=120;setUiProperty(filters.elements.query,"placeholder",uiMessage("الرقم أو الطرف أو المرجع"));filters.classList.add('documents-filters');
 filters.append(btn(uiMessage("إعادة ضبط"),guard(()=>load({...newDocumentsUI(),busy:true}))));
 root.append(section(uiMessage("البحث والتصفية"),filters));
 const summary=E('details',null,'commercial-result-summary');summary.append(E('summary',uiMessage("ملخص النتائج")),add(E('div',null,'insights asset-metrics'),add(E('div',null,'home-metric'),E('span',uiMessage("المستندات المطابقة")),E('strong',d.count)),add(E('div',null,'home-metric'),E('span',uiMessage("مجموعات متاحة")),E('strong',d.available.length)),add(E('div',null,'home-metric'),E('span',uiMessage("قابلة للطباعة")),E('strong',d.printableCount)),add(E('div',null,'home-metric'),E('span',uiMessage("ملفات قابلة للتنزيل")),E('strong',d.fileCount))));root.append(summary);
 const rows=d.rows.map(r=>{const open=btn(r.number??r.id,()=>selectRow(r));open.className='record-open-link';return [open,uiLabel(r.kindName),r.date,r.party||'—',r.reference||'—',money(r.amountMinor),E('span',uiLabel(r.statusName),'pill'),r.attachmentCount||'—'];});
 const prev=btn(uiMessage("السابق"),guard(()=>load({page:d.page-1}))),next=btn(uiMessage("التالي"),guard(()=>load({page:d.page+1})));prev.disabled=d.page<=1;next.disabled=d.page>=d.pages;
 const records=table([uiMessage("رقم المستند"),uiMessage("النوع"),uiMessage("التاريخ"),uiMessage("الطرف"),uiMessage("المرجع"),uiMessage("القيمة"),uiMessage("الحالة الحالية"),uiMessage("الملفات")],rows);records.classList.add('mobile-readable','commercial-compact-records');
 for(const tr of records.querySelectorAll('tbody tr')){const open=tr.querySelector('.record-open-link');if(!open)continue;tr.classList.add('openable-row');tr.onclick=e=>{if(!e.target.closest('button,a,input,select,textarea,label,summary,[contenteditable]')&&!window.getSelection()?.toString())open.click();};}
 const list=section(uiMessage("المستندات"),add(E('div',null,'documents-table'),records),add(E('div',null,'pagination'),prev,E('span',uiMessage("{0} / {1} · {2} مستند",d.page,d.pages,d.count)),next));list.classList.add('document-register-list');root.append(list);return;}
 const r=selected,layout=E('div',null,'inventory-detail-grid inventory-has-preview'),central=E('div',null,'inventory-detail-center'),side=E('aside',null,'card document-preview-card register-preview'),bar=add(E('div',null,'document-preview-head'),E('strong',uiLabel(r.kindName)+' · '+(r.number??r.id)));side.append(bar);
 const fields=add(E('div',null,'approval-preview-fields'),...[['الرقم',r.number??r.id],['التاريخ',r.date],['الطرف',r.party||'—'],['المرجع',r.reference||'—'],['المبلغ',money(r.amountMinor)],['الحالة',uiLabel(r.statusName)],['الملفات',r.attachmentCount||'—']].map(([k,v])=>add(E('div'),E('span',uiLabel(k)),E('strong',v))));
 central.append(section(uiLabel(r.kindName),fields));layout.append(central);
 const safe=r.preview&&(/^\/api\/(?:commercial-preview\/|(?:inventory|accounting-journal|payroll-payment|payroll-register|confirmation|rental-invoice|manufacturing-source|expense-attachment)-preview\?)/.test(r.preview));
 if(safe){const area=E('div',null,'document-preview-area');if(r.previewKind==='image'){const img=E('img');img.alt=r.party||r.id;img.src=r.preview;img.classList.add('register-preview-image');area.append(img);}else{const frame=E('iframe');setUiProperty(frame,"title",uiMessage("معاينة {0}",r.id));frame.setAttribute('sandbox','');frame.src=r.preview;area.append(frame);}side.append(area,btn(uiMessage("توسيع المعاينة"),()=>side.classList.toggle('preview-expanded')));}else side.append(E('p',uiMessage("يمكن فتح المصدر أو تنزيل الملف حسب صلاحيات الحساب."),'field-note'));
 const actions=E('div',null,'actions');if(r.target&&allow(r.target))actions.append(btn(uiMessage("فتح المصدر الأصلي"),()=>openSource(r),true));if(r.print)actions.append(link(r.print,'طباعة المستند'));if(r.download)actions.append(link(r.download,'تنزيل الملف',true));central.append(actions);layout.append(side);
 root.append(layout);
}
