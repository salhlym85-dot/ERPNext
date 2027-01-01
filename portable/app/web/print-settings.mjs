// Company-owned letterhead and terms. Changes use the existing immutable
// settings revision and optimistic concurrency. No sample client data.
const kinds=[['quotation','عرض السعر'],['salesOrder','أمر البيع'],['purchaseOrder','أمر الشراء'],['invoice','الفاتورة']];
const identityLabels={nameAr:'اسم المنشأة بالعربية',nameEn:'اسم المنشأة بالإنجليزية',commercialId:'السجل التجاري',address:'العنوان الكامل',phone:'الهاتف العام',email:'البريد الإلكتروني',website:'الموقع الإلكتروني',contactName:'اسم مسؤول التواصل',contactTitle:'المسمى الوظيفي',contactPhone:'هاتف المسؤول',contactEmail:'بريد المسؤول',footer:'نص التذييل'};
export const termLabels={attention:'عناية / مسؤول الاستلام',reference:'مرجع العميل أو طلب الشراء',intro:'مقدمة المستند',paymentTerms:'شروط السداد',deliveryTerms:'شروط التسليم',conditions:'الشروط والأحكام (كل شرط في سطر)'};
export const emptyDetails=()=>({validUntil:'',...Object.fromEntries(Object.keys(termLabels).map(k=>[k,'']))});
const emptyProfile=()=>({...Object.fromEntries(Object.keys(identityLabels).map(k=>[k,''])),logoData:'',accent:'#825133',quoteValidityDays:0,...Object.fromEntries(kinds.map(([k])=>[k,emptyDetails()]))});
const clone=v=>JSON.parse(JSON.stringify(v));
export function addDocumentPrintFields(f,d,{E,field,optional,add}){
 d.printDetails??=emptyDetails();
 const box=E('details',null,'commercial-print-fields');box.append(E('summary','بيانات الطباعة والشروط التجارية'),E('p','تظهر هذه البيانات في المستند المطبوع فقط، ولا تغير المبالغ أو القيود.','field-note'));
 const group=E('div',null,'print-edit-grid');const data=d.printDetails;
 const term=optional(field('printPaymentDays','مدة السداد بالأيام (0 = فوري)',data.paymentDays??'','number'));const dayInput=term.querySelector('input');dayInput.min=0;dayInput.max=3650;dayInput.step=1;dayInput.placeholder='30، 45، 60، 90';dayInput.oninput=()=>{if(dayInput.value==='')delete data.paymentDays;else data.paymentDays=Number(dayInput.value);};group.append(term);
 if(d.kind==='Quotation'){const n=optional(field('printValidUntil','صالح حتى',data.validUntil,'date'));n.querySelector('input').oninput=e=>data.validUntil=e.target.value;group.append(n);}
 for(const [key,label] of Object.entries(termLabels)){
  if(['intro','paymentTerms','deliveryTerms','conditions'].includes(key)){const w=E('label',label),i=E('textarea');i.name='print_'+key;i.rows=key==='conditions'?4:2;i.maxLength=key==='conditions'?2500:600;i.value=data[key];i.oninput=()=>data[key]=i.value;w.append(i);if(key==='conditions')w.className='wide';group.append(w);}
  else{const n=optional(field('print_'+key,label,data[key]));n.querySelector('input').maxLength=key==='reference'?100:120;n.querySelector('input').oninput=e=>data[key]=e.target.value;group.append(n);}
 }
 box.append(group);f.append(box);
}
export function printSettingsPanel(ctx){
 const {E,add,section,btn,field,form,api,can,operation,writeAccess}=ctx;
 const body=E('div'),status=E('p',null,'workspace-status'),panel=section('هوية المنشأة والمطبوعات',E('p','الترويسة والشعار وبيانات التواصل والشروط الافتراضية للمستندات الجديدة. المستند السابق يحافظ على معلوماته وقت الحفظ.','field-note'),status,body);
 function opt(name,label,value,type='text'){const w=field(name,label,value,type);w.querySelector('input').required=false;return w;}
 async function refresh(){try{const settings=await api('settings-read',{});if(!body.isConnected)return;const snapshot=settings.company,p=clone(snapshot.value.printing??emptyProfile());body.replaceChildren();const fields=Object.entries(identityLabels).map(([k,l])=>opt(k,l,p[k]));fields.push(opt('accent','لون الترويسة',p.accent,'color'),opt('quoteValidityDays','صلاحية عروض الأسعار (أيام، 0 دون افتراض)',p.quoteValidityDays,'number'));
  const f=form(fields,async(v,formEl)=>{
   if(!can('profile')||!operation('settings-save')||!writeAccess())return;
   for(const k of Object.keys(identityLabels))p[k]=String(v[k]??'').trim();p.accent=v.accent;p.quoteValidityDays=Number(v.quoteValidityDays||0);
   for(const [k] of kinds){for(const key of Object.keys(termLabels))p[k][key]=String(v[k+'_'+key]??'').trim();const days=v[k+'_paymentDays'];if(days!==undefined&&days!=='')p[k].paymentDays=Number(days);else delete p[k].paymentDays;}
   status.textContent='جارٍ حفظ هوية المطبوعات…';for(const b of formEl.querySelectorAll('button'))b.disabled=true;
   const command={requestId:crypto.randomUUID(),scope:'company',expectedRevision:snapshot.revision,value:{...snapshot.value,printing:p}};
   try{await api('settings-save',command);status.textContent='تم حفظ هوية المطبوعات.';await refresh();}catch(e){status.textContent=e.definitive?'تعذر الحفظ. راجع الحقول أو حدّث الإصدار قبل المحاولة.':'لم تتأكد نتيجة الحفظ؛ حدّث الصفحة للتحقق من الإصدار قبل أي تعديل جديد.';await refresh();}
  },'حفظ هوية المطبوعات');
  const submit=f.querySelector('button[type=submit]'),logoBox=E('div',null,'print-logo-settings wide'),image=E('img');image.alt='شعار المنشأة';image.hidden=!p.logoData;if(p.logoData)image.src=p.logoData;
  const upload=E('input');upload.type='file';upload.accept='image/png,image/jpeg';upload.setAttribute('aria-label','شعار المنشأة');
  upload.onchange=async()=>{const file=upload.files[0];if(!file)return;try{if(!['image/png','image/jpeg'].includes(file.type)||file.size>5*1024*1024)throw Error();const bitmap=await createImageBitmap(file),ratio=Math.min(1,240/bitmap.width,120/bitmap.height),canvas=E('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const data=canvas.toDataURL('image/jpeg',.8);if(data.length>24000)throw Error();p.logoData=data;image.src=data;image.hidden=false;status.textContent='الشعار جاهز للحفظ.';}catch{status.textContent='تعذر تجهيز الشعار. اختر صورة PNG أو JPEG صغيرة.';}};
  logoBox.append(E('strong','شعار الشركة'),image,upload,btn('إزالة الشعار',()=>{p.logoData='';image.hidden=true;image.removeAttribute('src');upload.value='';}));submit.before(logoBox);
  for(const [k,label] of kinds){const block=E('details',null,'print-default-terms wide');block.append(E('summary','الشروط الافتراضية · '+label));const g=E('div',null,'print-edit-grid'),days=opt(k+'_paymentDays','مدة السداد الافتراضية (أيام، 0 فوري)',p[k].paymentDays??'','number');days.querySelector('input').min=0;days.querySelector('input').max=3650;days.querySelector('input').step=1;days.querySelector('input').placeholder='30 أو 45 أو 60 أو 90';g.append(days);for(const [key,name] of Object.entries(termLabels)){const w=E('label',name),input=E('textarea');input.name=k+'_'+key;input.rows=key==='conditions'?4:2;input.maxLength=key==='conditions'?2500:['intro','paymentTerms','deliveryTerms'].includes(key)?600:key==='reference'?100:120;input.value=p[k][key];w.append(input);if(key==='conditions')w.className='wide';g.append(w);}block.append(g);submit.before(block);}
  const n=f.elements.quoteValidityDays;n.min=0;n.max=366;n.step=1;f.elements.accent.required=true;
  for(const input of f.querySelectorAll('input:not([type=file]):not([type=color]):not([type=number])'))input.maxLength=input.name==='address'||input.name==='footer'?300:input.name.includes('Email')||input.name==='email'||input.name==='website'?160:120;
  if(!can('profile')||!operation('settings-save')||!writeAccess())f.querySelectorAll('input,textarea,button').forEach(x=>x.disabled=true);
  body.append(f);}catch{if(body.isConnected)body.textContent='تعذر تحميل إعدادات الطباعة.';}}
 queueMicrotask(refresh);return panel;
}
