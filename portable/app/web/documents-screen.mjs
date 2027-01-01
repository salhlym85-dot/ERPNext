// The register never creates documents. Every open or download uses the
// existing authorized detail, print or attachment endpoint.
export const newDocumentsUI=()=>({family:'All',query:'',from:'',to:'',page:1,busy:false});
export const documentsQueryFor=u=>({family:u.family,query:u.query,from:u.from||'1900-01-01',to:u.to||'9999-12-31',page:u.page});
export function renderDocumentsScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,money,api,draw,setState,go,allow,optional}=ctx,d=state.documentRegister;
 if(!d){root.append(heading('مركز المستندات','أكمل إعداد المنشأة أولًا'));return;}
 const setStatus=t=>{const n=root.querySelector('#status');if(n)n.textContent=t;};
 const guard=fn=>async()=>{if(ui.busy)return;ui.busy=true;try{await fn();}catch(e){setStatus(ctx.errors[e.message]??'تعذر تحميل المستندات. أعد المحاولة.');}finally{ui.busy=false;}};
 async function load(p){const prior={...ui};Object.assign(ui,p);try{const next=await api('documents-view',documentsQueryFor(ui));ui.page=next.documentRegister.page;setState(next);draw();}catch(e){Object.assign(ui,prior);throw e;}}
 function link(href,label,download=false){const l=E('a',label,'btn secondary');l.href=href;if(download)l.download='';else{l.target='_blank';l.rel='noopener';}return l;}
 const tools=E('div',null,'actions');if(d.canPrint)tools.append(link('/api/documents-print?'+new URLSearchParams(documentsQueryFor(ui)),'طباعة السجل'));if(d.canExport)tools.append(btn('تصدير نتائج البحث',guard(async()=>{const r=await fetch('/api/documents-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(documentsQueryFor(ui))});if(!r.ok)throw Error('Permission denied');const u=URL.createObjectURL(await r.blob());const a=link(u,'',true);a.download='NEXT-documents.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);})));
 root.append(heading('مركز المستندات','سجل موحد للمستندات الفعلية، مع فتح المصدر الأصلي والطباعة والمرفقات حسب الصلاحيات',tools));
 const family=select('family','مجموعة المستندات',[['All','جميع المجموعات'],...d.available.map(k=>[k,d.families[k]+' ('+d.counts[k]+')'])],ui.family);
 const filters=form([family,optional(field('query','البحث',ui.query)),optional(field('from','من تاريخ',ui.from,'date')),optional(field('to','إلى تاريخ',ui.to,'date'))],v=>guard(()=>load({...v,query:v.query.trim(),page:1}))(),'بحث وتصفية');filters.elements.query.maxLength=120;filters.elements.query.placeholder='الرقم أو الطرف أو المرجع';filters.classList.add('documents-filters');
 filters.append(btn('إعادة ضبط',guard(()=>load({...newDocumentsUI(),busy:true}))));
 root.append(section('البحث والتصفية',filters),add(E('div',null,'insights asset-metrics'),add(E('div',null,'home-metric'),E('span','المستندات المطابقة'),E('strong',d.count)),add(E('div',null,'home-metric'),E('span','مجموعات متاحة'),E('strong',d.available.length)),add(E('div',null,'home-metric'),E('span','قابلة للطباعة'),E('strong',d.printableCount)),add(E('div',null,'home-metric'),E('span','ملفات قابلة للتنزيل'),E('strong',d.fileCount))));
 const rows=d.rows.map(r=>{const a=E('div',null,'actions');if(r.target&&allow(r.target))a.append(btn(r.recordId?'فتح المصدر':'فتح القسم',()=>go(r.target,r.recordId??null)));if(r.print)a.append(link(r.print,'معاينة وطباعة'));if(r.download)a.append(link(r.download,'تنزيل المرفق',true));return [r.id,r.kindName,r.date,r.party||'—',r.reference||'—',money(r.amountMinor),E('span',r.statusName,'pill'),r.attachmentCount||'—',a];});
 const prev=btn('السابق',guard(()=>load({page:d.page-1}))),next=btn('التالي',guard(()=>load({page:d.page+1})));prev.disabled=d.page<=1;next.disabled=d.page>=d.pages;
 root.append(section('المستندات',add(E('div',null,'documents-table'),table(['رقم المستند','النوع','التاريخ','الطرف','المرجع','القيمة','الحالة الحالية','المرفقات','الإجراءات'],rows)),add(E('div',null,'pagination'),prev,E('span',d.page+' / '+d.pages+' · '+d.count+' مستند'),next)));
}
