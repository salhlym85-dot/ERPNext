import {uiMessage,uiLabel,uiTextNode,setUiText,setUiAttribute,setUiProperty,uiOption,translate,setUiLanguage,switchLanguageNodes,markLanguageText} from './workspace-language.mjs';
import {LETTERHEAD_LIMITS,EMPTY_LETTERHEAD,extractBrandPalette} from './letterhead-style.mjs';
// Company-owned letterhead and terms. Changes use the existing immutable
// settings revision and optimistic concurrency. No sample client data.
import {blankPrintDetails,quotationDefaults,documentTerms,DOCUMENT_TERMS} from './commercial-roles.mjs';
export {documentTerms} from './commercial-roles.mjs';
const legacyKinds=['quotation','salesOrder','purchaseOrder','invoice'];
const identityLabels={bankName:'اسم البنك',bankAccountName:'اسم صاحب الحساب',bankAccountNumber:'رقم الحساب البنكي',iban:'رقم الآيبان السعودي',invoiceNoteAr:'ملاحظة فاتورة البيع بالعربية',invoiceNoteEn:'ملاحظة فاتورة البيع بالإنجليزية',nameAr:'اسم المنشأة بالعربية',nameEn:'اسم المنشأة بالإنجليزية',commercialId:'السجل التجاري',address:'العنوان الكامل',phone:'الهاتف العام',email:'البريد الإلكتروني',website:'الموقع الإلكتروني',contactName:'اسم مسؤول التواصل العام للمنشأة',contactTitle:'المسمى الوظيفي',contactPhone:'هاتف المسؤول',contactEmail:'بريد المسؤول',footer:'نص التذييل'};
const defaultLabels={intro:'مقدمة عرض السعر',paymentTerms:'تفاصيل السداد المقترحة (طريقة الدفع أو الدفعات)',deliveryTerms:'شروط ومدة التسليم',conditions:'شروط وأحكام العرض (كل شرط في سطر)'};
export const emptyDetails=blankPrintDetails;
const emptyProfile=()=>({...Object.fromEntries(Object.keys(identityLabels).map(k=>[k,''])),logoData:'',accent:'#825133',quoteValidityDays:0,...Object.fromEntries(legacyKinds.map(k=>[k,emptyDetails()]))});
const clone=v=>JSON.parse(JSON.stringify(v));
export function addDocumentPrintFields(f,d,{E,field,optional,add}){
 d.printDetails=documentTerms(d.kind,d.printDetails??{});
 const box=E('details',null,'commercial-print-fields');box.append(E('summary',(d.kind==='Purchase Order'?uiMessage("بيانات طلب الشراء"):(d.kind==='Purchase Invoice'?uiMessage("بيانات فاتورة المورد الفعلية"):(d.kind==='Quotation'?uiMessage("شروط العرض وبيانات العميل"):uiMessage("بيانات المستند والشروط المتفق عليها"))))),E('p',(d.kind==='Purchase Order'?uiMessage("طلبات التسليم والمراجع، وأي اتفاق سداد فعلي مع المورد؛ لا تُفرض شروط بيع المنشأة."):(d.kind==='Purchase Invoice'?uiMessage("انقل رقم فاتورة المورد وشروطها الفعلية. هذه بيانات المستند وليست شروطًا تضعها المنشأة."):uiMessage("تظهر البيانات المتفق عليها في المستند المطبوع؛ جدول الاستحقاقات المحاسبي يديره قسم المدفوعات."))),'field-note'));
 const group=E('div',null,'print-edit-grid');const data=d.printDetails;
 const labels={...(DOCUMENT_TERMS[d.kind]??{})};if(labels.deliveryTerms&&d.activity){const activityLabel={EquipmentRental:'شروط تسليم وإرجاع المعدات',Services:'شروط تنفيذ الخدمة',Projects:'شروط تنفيذ وتسليم الأعمال'}[d.activity.type];if(activityLabel)labels.deliveryTerms=activityLabel;}const term=optional(field('printPaymentDays',uiMessage("{0} (0 = فوري)",(uiLabel(labels.paymentDays??uiMessage("مدة السداد")))),data.paymentDays??'','number'));const dayInput=term.querySelector('input');dayInput.min=0;dayInput.max=3650;dayInput.step=1;setUiProperty(dayInput,"placeholder",uiMessage("30، 45، 60، 90"));dayInput.oninput=()=>{if(dayInput.value==='')delete data.paymentDays;else data.paymentDays=Number(dayInput.value);};if(labels.paymentDays)group.append(term);
 if(d.kind==='Quotation'){const n=optional(field('printValidUntil',uiMessage("صالح حتى"),data.validUntil,'date'));n.querySelector('input').oninput=e=>data.validUntil=e.target.value;group.append(n);}
 for(const [key,label] of Object.entries(labels).filter(([k])=>!['validUntil','paymentDays'].includes(k))){
  if(['intro','paymentTerms','deliveryTerms','conditions','invoiceAddress','deliveryAddress'].includes(key)){const w=E('label',uiLabel(label)),i=E('textarea');i.name='print_'+key;i.rows=key==='conditions'?4:2;i.maxLength=key==='conditions'?2500:key.endsWith('Address')?500:600;i.value=data[key]??'';i.oninput=()=>data[key]=i.value;w.append(i);if(key==='conditions')w.className='wide';group.append(w);}
  else{const n=optional(field('print_'+key,uiLabel(label),data[key]));n.querySelector('input').maxLength=key==='reference'?100:120;n.querySelector('input').oninput=e=>data[key]=e.target.value;group.append(n);}
 }
 box.append(group);f.append(box);
}
export function printSettingsPanel(ctx){
 const {E,add,section,btn,field,form,api,can,operation,writeAccess}=ctx;
 const body=E('div'),status=E('p',null,'workspace-status'),panel=section(uiMessage("هوية المنشأة والمطبوعات"),E('p',uiMessage("تظهر بيانات التحويل وملاحظات السداد على فواتير البيع الجديدة. تحتفظ المستندات السابقة ببياناتها وقت الإصدار."),'field-note'),status,body);
 function opt(name,label,value,type='text'){const w=field(name,uiLabel(label),value,type);w.querySelector('input').required=false;return w;}
 async function refresh(){try{const settings=await api('settings-read',{});if(!body.isConnected)return;const snapshot=settings.company,p=clone(snapshot.value.printing??emptyProfile());p.quotation=quotationDefaults(p.quotation);const l={...EMPTY_LETTERHEAD(),...p.letterhead};body.replaceChildren();const fields=Object.entries(identityLabels).map(([k,l])=>{
   if(!k.startsWith('invoiceNote'))return opt(k,l,p[k]??'');
   const area=E('textarea');area.name=k;area.rows=3;area.value=p[k]??'';area.dir=k.endsWith('En')?'ltr':'rtl';
   return add(E('label',uiLabel(l),'wide'),area);
  });fields.push(opt('accent','اللون الرئيسي للمطبوعات',p.accent,'color'),opt('secondary','اللون المساند للمطبوعات',l.secondary,'color'),opt('unifiedNumber','الرقم الموحد للمنشأة (عند توفره)',l.unifiedNumber));
  const paper=E('select'),paperLabel=E('label',uiMessage('مقاس ورق الطباعة'));
  paper.name='paperSize';
  for(const choice of ['Auto','A4','Letter'])paper.append(uiOption(choice==='Auto'?uiMessage('حسب إعداد الطابعة'):choice,choice));
  paper.value=p.paperSize||'Auto';paperLabel.append(paper);fields.push(paperLabel);
  const f=form(fields,async(v,formEl)=>{
   if(!can('profile')||!operation('settings-save')||!writeAccess())return;
   for(const k of Object.keys(identityLabels))p[k]=String(v[k]??'').trim();p.paperSize=v.paperSize;p.iban=p.iban.replace(/\s/g,'').toUpperCase();p.accent=v.accent;l.secondary=v.secondary;l.unifiedNumber=String(v.unifiedNumber??'').trim();if(p.letterhead||l.headerData||l.footerData||l.watermarkData||l.unifiedNumber)p.letterhead=l;p.quoteValidityDays=Number(v.quoteValidityDays||0);
   // The retained legacy keys keep old archive revisions readable but are no longer operational default templates.
   p.quotation=emptyDetails();for(const key of Object.keys(defaultLabels))p.quotation[key]=String(v['quotation_'+key]??'').trim();const days=v.quotation_paymentDays;if(days!==undefined&&days!=='')p.quotation.paymentDays=Number(days);for(const k of legacyKinds.filter(k=>k!=='quotation'))p[k]=emptyDetails();
   setUiText(status,uiMessage("جارٍ حفظ هوية المطبوعات…"));for(const b of formEl.querySelectorAll('button'))b.disabled=true;
   const command={requestId:crypto.randomUUID(),scope:'company',expectedRevision:snapshot.revision,value:{...snapshot.value,printing:p}};
   try{await api('settings-save',command);setUiText(status,uiMessage("تم حفظ هوية المطبوعات."));await refresh();}catch(e){setUiText(status,e.feedback?uiLabel(e.feedback):(e.definitive?uiMessage("تعذر الحفظ. راجع الحقول أو حدّث الإصدار قبل المحاولة."):uiMessage("لم تتأكد نتيجة الحفظ؛ حدّث الصفحة للتحقق من الإصدار قبل أي تعديل جديد.")));
    if(e.definitive&&e.code!=='Settings revision conflict'){
     for(const b of formEl.querySelectorAll('button'))b.disabled=false;
     if(e.code==='Invalid IBAN')f.elements.iban.focus({preventScroll:true});
    }else await refresh();
    status.scrollIntoView({block:'center'});
   }
  },uiMessage("حفظ هوية المطبوعات"));
  const submit=f.querySelector('button[type=submit]'),assets=E('div',null,'print-letterhead-editor wide'),controls=E('div',null,'print-letterhead-uploads'),preview=E('div',null,'print-letterhead-preview');
  assets.append(E('h3',uiMessage("ورق المنشأة · A4 / Letter")),E('p',uiMessage("تتكرر الترويسة والتذييل على كل صفحة. تظهر العلامة المائية في عروض الأسعار والفواتير فقط."),'field-note'),controls,preview);
  const paint=()=>{preview.replaceChildren();preview.style.setProperty('--letterhead-primary',f.elements.accent.value);preview.style.setProperty('--letterhead-secondary',f.elements.secondary.value);const photo=(data,cl,alt)=>{const x=E('img',null,cl);x.src=data;x.alt=alt;return x;};const head=E('div',null,'letterhead-sample-top');head.append(l.headerData?photo(l.headerData,'','الهيدر'):E('strong',(f.elements.nameAr.value||f.elements.nameEn.value||uiMessage("اسم المنشأة"))));preview.append(head);const center=E('div',null,'letterhead-sample-body');if(l.watermarkData||p.logoData)center.append(photo(l.watermarkData||p.logoData,'letterhead-sample-watermark','علامة مائية'));center.append(E('h4',uiMessage("نموذج مستند / Document")),E('small',uiMessage("معاينة الهوية فقط")),E('hr'));const grid=E('div',null,'letterhead-sample-table');for(const r of ['البيان / Description','المبلغ / Amount','بيانات تجريبية','1,000.00'])grid.append(E('span',r));center.append(grid);preview.append(center);const foot=E('div',null,'letterhead-sample-bottom');foot.append(l.footerData?photo(l.footerData,'','الفوتر'):E('small',(f.elements.website.value||f.elements.phone.value||uiMessage("بيانات التواصل"))));preview.append(foot);};
  function canvasFor(bitmap,width,height){const ratio=Math.min(1,width/bitmap.width,height/bitmap.height),c=E('canvas');c.width=Math.max(1,Math.round(bitmap.width*ratio));c.height=Math.max(1,Math.round(bitmap.height*ratio));const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.drawImage(bitmap,0,0,c.width,c.height);return c;}
  function encode(bitmap,limit){let width=limit.width,height=limit.height;for(let tries=0;tries<5;tries++){const c=canvasFor(bitmap,width,height);const png=c.toDataURL('image/png');if(png.length<=limit.max)return png;for(const q of [.94,.86,.76,.65]){const data=c.toDataURL('image/jpeg',q);if(data.length<=limit.max)return data;}width=Math.floor(width*.82);height=Math.floor(height*.82);}throw Error('image size');}
  async function derive(){const samples=[];for(const data of [l.headerData,l.footerData,l.watermarkData||p.logoData])if(data){const bmp=await createImageBitmap(new Blob([Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0))],{type:data.slice(5,data.indexOf(';'))}));try{const c=canvasFor(bmp,120,120);const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;samples.push(pixels);if(data===l.headerData||data===l.footerData)samples.push(pixels,pixels);}finally{bmp.close();}}const palette=extractBrandPalette(samples,p.accent);f.elements.accent.value=palette.accent;f.elements.secondary.value=palette.secondary;paint();}
  let processing=false;
  const card=(key,label,legacy=false)=>{const box=E('div',null,legacy?'print-logo-settings letterhead-upload':'letterhead-upload'),img=E('img'),upload=E('input');setUiAttribute(img,'alt',uiLabel(label));const get=()=>l[key]||(legacy?p.logoData:'');img.hidden=!get();if(get())img.src=get();upload.type='file';upload.accept='image/png,image/jpeg';setUiAttribute(upload,'aria-label',uiLabel(label));upload.onchange=async()=>{const file=upload.files[0];if(!file||processing)return;processing=true;submit.disabled=true;let bitmap;try{if(!['image/png','image/jpeg'].includes(file.type)||file.size>5*1024*1024)throw Error('file');bitmap=await createImageBitmap(file);if(bitmap.width*bitmap.height>24000000)throw Error('dimensions');l[key]=encode(bitmap,LETTERHEAD_LIMITS[key]);if(legacy)p.logoData=encode(bitmap,{max:24000,width:240,height:120});img.src=get();img.hidden=false;await derive();setUiText(status,uiMessage("تم تجهيز الصورة واستخراج ألوان الهوية."));}catch{setUiText(status,uiMessage("تعذر تجهيز الصورة. استخدم PNG أو JPEG بحجم مناسب."));}finally{bitmap?.close();processing=false;submit.disabled=false;}};box.append(E('strong',uiLabel(label)),img,upload,btn(uiMessage("إزالة"),async()=>{if(processing)return;l[key]='';if(legacy)p.logoData='';img.hidden=true;img.removeAttribute('src');upload.value='';await derive();}));return box;};
  controls.append(card('headerData','هيدر المنشأة'),card('watermarkData','شعار المنشأة',true),card('footerData','فوتر المنشأة'),btn(uiMessage("استخراج الألوان من الصور"),()=>derive().catch(()=>{setUiText(status,uiMessage("تعذر استخراج الألوان."));})));
  for(const k of ['accent','secondary','nameAr','nameEn','website','phone'])f.elements[k].addEventListener('input',paint);
  f.elements.unifiedNumber.pattern='[0-9]{10}';f.elements.unifiedNumber.maxLength=10;f.elements.unifiedNumber.inputMode='numeric';paint();submit.before(assets);
  for(const k of ['quotation']){const block=E('details',null,'print-default-terms wide');block.append(E('summary',uiMessage("الشروط الافتراضية · عرض السعر")),E('p',uiMessage("تُستخدم في عروض البيع، وعند اعتماد العرض تنتقل الشروط المتفق عليها لأمر البيع. طلب الشراء ليس عرض بيع."),'field-note'));const g=E('div',null,'print-edit-grid'),days=opt(k+'_paymentDays','مدة السداد الافتراضية (أيام، 0 فوري)',p[k].paymentDays??'','number');days.querySelector('input').min=0;days.querySelector('input').max=3650;days.querySelector('input').step=1;setUiProperty(days.querySelector('input'),"placeholder",uiMessage("30 أو 45 أو 60 أو 90"));const validity=opt('quoteValidityDays','صلاحية عروض الأسعار (أيام، 0 دون افتراض)',p.quoteValidityDays,'number');g.append(validity,days);for(const [key,name] of Object.entries(defaultLabels)){const w=E('label',uiLabel(name)),input=E('textarea');input.name=k+'_'+key;input.rows=key==='conditions'?4:2;input.maxLength=key==='conditions'?2500:['intro','paymentTerms','deliveryTerms'].includes(key)?600:key==='reference'?100:120;input.value=p[k][key];w.append(input);if(key==='conditions')w.className='wide';g.append(w);}block.append(g);submit.before(block);}
  for(const k of ['iban','bankAccountNumber','invoiceNoteEn'])f.elements[k].dir='ltr';

  f.elements.iban.placeholder='SA•• •••• •••• •••• •••• ••••';
  f.elements.iban.pattern='[Ss][Aa](?: *[0-9]){2}(?: *[A-Za-z0-9]){20} *';
  const n=f.elements.quoteValidityDays;n.min=0;n.max=366;n.step=1;f.elements.accent.required=true;
  for(const input of f.querySelectorAll('input:not([type=file]):not([type=color]):not([type=number])'))input.maxLength=input.name==='unifiedNumber'?10:input.name==='address'||input.name==='footer'?300:input.name.includes('Email')||input.name==='email'||input.name==='website'?160:120;
  for(const [k,n] of Object.entries({invoiceNoteAr:800,invoiceNoteEn:800,bankAccountName:160,bankAccountNumber:40,iban:34}))f.elements[k].maxLength=n;
  if(!can('profile')||!operation('settings-save')||!writeAccess())f.querySelectorAll('input,textarea,button,select').forEach(x=>x.disabled=true);
  body.append(f);}catch{if(body.isConnected)setUiText(body,uiMessage("تعذر تحميل إعدادات الطباعة."));}}
 queueMicrotask(refresh);return panel;
}
