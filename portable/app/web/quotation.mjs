export const units={unit:'وحدة',piece:'قطعة',hour:'ساعة',day:'يوم',week:'أسبوع',month:'شهر',year:'سنة',trip:'رحلة',lot:'مقطوعية',ton:'طن',meter:'متر',delivery:'نقل إلى الموقع',return:'نقل من الموقع'};
export const limits={attention:100,phone:32,email:254,customerAddress:600,customerCR:64,sellerAddress:400,sellerCR:64,sellerPhone:32,sellerEmail:254,agent:100,subject:180,reference:90,payment:140,validUntil:10,site:220,delivery:240,terms:2400};
export function quoteFields({E,field,api},form,d,party,day){
 const x=d.offer??={};
 const grid=E('div',null,'qt-grid'),inputs={};
 function input(key,label,type='text'){
  const w=type==='textarea'?E('label',label):field(key,label,x[key]||'',type);
  const el=type==='textarea'?E('textarea'):w.querySelector('input');
  if(type==='textarea'){w.append(el);el.rows=4;w.className='qt-wide';}
  el.required=false;el.maxLength=limits[key];el.name=key;el.value=x[key]??'';
  el.oninput=()=>x[key]=el.value;inputs[key]=el;grid.append(w);return el;
 }
 grid.append(E('h3','تفاصيل العرض','qt-wide'));
 input('subject','موضوع العرض');input('reference','مرجع طلب العميل');
 const expiry=input('validUntil','صالح حتى','date');
 day.addEventListener('change',()=>expiry.min=d.date);expiry.min=d.date;
 const pay=input('payment','شروط السداد');pay.placeholder='اختر أو اكتب شروطًا خاصة';
 const list=E('datalist');list.id='qt-pay';pay.setAttribute('list',list.id);
 for(const value of ['عند الاستلام','مقدمًا',...[15,30,45,60,90].map(n=>n+' يومًا من تاريخ الفاتورة')]){
  const option=E('option');option.value=value;list.append(option);
 }
 grid.append(list,E('h3','العميل وجهة التواصل','qt-wide'));
 input('attention','عناية الأستاذ / الأستاذة');input('phone','رقم التواصل','tel');input('email','بريد العميل','email');
 input('customerCR','سجل العميل');input('customerAddress','عنوان العميل');
 grid.append(E('h3','بيانات مقدّم العرض','qt-wide'));
 input('agent','مسؤول العرض');input('sellerPhone','هاتف المنشأة','tel');input('sellerEmail','بريد المنشأة','email');
 input('sellerCR','سجل المنشأة');input('sellerAddress','عنوان المنشأة');
 grid.append(E('h3','النقل وشروط العرض','qt-wide'));
 input('site','موقع التسليم');input('delivery','طريقة التسليم وموعده').placeholder='مثال: النقل مشمول أو على العميل';
 input('terms','الشروط الخاصة بالعرض','textarea').placeholder='مثال: ساعات العمل، التشغيل، الوقود، التمديد والإلغاء';
 grid.append(E('p','أدخل الكمية بوحدة التسعير المختارة، مثل ١٠ ساعات. للنقل المدفوع أضف بند نقل واختر صنفًا خدميًا.','qt-wide field-note'));
 form.append(grid);
 const customerKeys=['attention','phone','email','customerAddress','customerCR'];
 party.addEventListener('change',async()=>{
  const code=d.party;
  for(const k of customerKeys)inputs[k].value=x[k]='';
  if(x.payment===d.autoPayment)pay.value=x.payment='';
  if(!code)return;
  try{
   const {profile}=await api('contact-detail',{code,kind:'Customer',page:1});
   if(d.party!==code||!grid.isConnected||!profile?.fields)return;
   const p=profile.fields, values={attention:p.contactPerson,phone:p.phone,email:p.email,customerCR:p.commercialId,
    customerAddress:[p.street,p.building,p.district,p.postal,p.additional,p.region,p.country].filter(Boolean).join('، ')};
   if(p.termsDays!=null&&!pay.value)values.payment=d.autoPayment=p.termsDays===0?'عند الاستلام':p.termsDays+' يومًا من تاريخ الفاتورة';
   for(const [k,v] of Object.entries(values))if(v&&!inputs[k].value)inputs[k].value=x[k]=v;
  }catch{ /* Manual entry remains available when contact details are restricted. */ }
 });
}
export function quoteLine({E,select},r,item,quantity){
 const box=E('div',null,'qt-line');
 const basis=select('basis','التسعير لكل',Object.entries(units),r.basis||'unit');
 basis.querySelector('select').onchange=e=>r.basis=e.target.value;
 const note=E('input');note.name='description';note.maxLength=240;note.placeholder='وصف البند أو مواصفات المعدة';note.setAttribute('aria-label',note.placeholder);
 note.value=r.description||'';note.oninput=()=>r.description=note.value;
 box.append(item,note);
 const qty=E('div',null,'qt-line');qty.append(quantity,basis);
 return [box,qty];
}
export function quoteBody(d,items){
 const {branch,autoPayment,offer,...data}=d;
 const specs=[];
 data.lines=d.lines.map(({basis='unit',description='',warehouse,...line})=>{
  const i=items.find(t=>t.code===line.item);
  if(['delivery','return'].includes(basis)&&i?.stock)throw Error('اختر صنفًا خدميًا لبند النقل.');
  specs.push({basis,description:description.trim()});
  return {...line,...(i?.stock?{warehouse:warehouse||i.warehouse}:{})};
 });
 data.offer={...Object.fromEntries(Object.entries(offer).filter(([,v])=>v.trim()).map(([k,v])=>[k,v.trim()])),specs};
 return data;
}
