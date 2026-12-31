'use strict';
const $=id=>document.getElementById(id),panel=$('panel'),feedback=$('feedback'),title=$('view-title');
const names={home:'الرئيسية',sales:'المبيعات',purchases:'المشتريات',inventory:'المخزون',accounting:'المحاسبة',payments:'المدفوعات'};
const labels={'Sales Invoice':'فاتورة بيع','Purchase Invoice':'فاتورة شراء','Payment Entry':'سند قبض','STOCK-A':'صنف مخزني أ','STOCK-B':'صنف مخزني ب','SERVICE':'خدمة بالساعة','SERVICE-NOS':'خدمة بالعدد','Stores':'المستودع الرئيسي','Finished-Goods':'المنتجات النهائية'};
const label=v=>labels[v]||v,format=new Intl.NumberFormat('en-SA',{minimumFractionDigits:2,maximumFractionDigits:2}),money=v=>format.format((v??0)/100);
let state=null,view='home',busy=false,draft=null,search='';
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);if(cls)n.className=cls;return n;}
function append(parent,...children){parent.append(...children);return parent;}
function btn(text,fn,primary=false){const b=el('button',text,primary?'primary':'btn');b.type='button';b.addEventListener('click',fn);return b;}
function msg(text,err=false){feedback.replaceChildren(text?el('div',text,'preview-msg'+(err?' error':'')):document.createTextNode(''));}
async function request(path,body){const r=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(r.status===401){location.assign('/login');throw Error('انتهت جلسة التجربة');}let x;try{x=await r.json();}catch{throw Error('تعذّر الاتصال بالبيئة التجريبية');}if(!r.ok||x.ok===false)throw Error(x.error||'تعذّرت العملية');return x;}
function lock(v){busy=v;document.querySelectorAll('button').forEach(b=>{if(b.dataset.pending==='1')b.disabled=v;});}
async function run(fn){if(busy)return;lock(true);try{await fn();}catch(e){msg(e.message,true);}finally{lock(false);}}
async function refresh(){state=await request('/api/state');draw();}
function choose(v){view=v;draft=null;search='';document.querySelectorAll('#nav button').forEach(b=>b.dataset.view===v?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));title.textContent=names[v];draw();}
function table(headers,rows){const t=el('table',null,'table'),thead=el('thead'),body=el('tbody');thead.append(append(el('tr'),...headers.map(h=>el('th',h))));for(const row of rows){const tr=el('tr');for(const cell of row){const td=el('td');if(cell instanceof Node)td.append(cell);else td.textContent=String(cell??'—');tr.append(td);}body.append(tr);}if(!rows.length)body.append(append(el('tr'),Object.assign(el('td','لا توجد سجلات في هذه القائمة','muted'),{colSpan:headers.length})));return append(el('div',null,'scroll-table'),append(t,thead,body));}
function section(heading,...children){return append(el('section',null,'panel'),append(el('div',null,'section-heading'),el('h2',heading)),...children);}
function stat(label,value){return append(el('div',null,'stat'),el('small',label),el('strong',value));}
function module(v,caption,index){const b=el('button',null,'module');let img=el('img');img.src='/assets/erpnext/images/next-theme/reference-icon'+index+'.svg';img.alt='';b.append(img,append(el('span'),el('strong',names[v]),el('small',caption)));b.addEventListener('click',()=>choose(v));return b;}
function home(){const d=state.documents,sales=d.filter(x=>x.kind==='Sales Invoice'),purchases=d.filter(x=>x.kind==='Purchase Invoice');const sum=(xs,key)=>xs.reduce((n,r)=>n+(key(r)||0),0);
 const cards=append(el('div',null,'cards'),stat('المبيعات (ر.س)',money(sum(sales,x=>x.calculation.totalMinor))),stat('المشتريات (ر.س)',money(sum(purchases,x=>x.calculation.totalMinor))),stat('رصيد العملاء (ر.س)',money(sum(sales,x=>x.outstanding))),stat('قيمة المخزون (ر.س)',money(sum(state.stocks,x=>x.value))));
 const launch=append(el('div',null,'grid'),module('sales','إنشاء ومعاينة الفواتير',1),module('purchases','فواتير الموردين والأصناف',2),module('inventory','الأرصدة وتقييم FIFO',3),module('accounting','القيود وميزان المراجعة',4),module('payments','التحصيل من فاتورة بيع',5));
 const seed=btn('تحميل سيناريو الاختبار الأصلي',()=>run(async()=>{state=await request('/api/seed',{});msg('تم تحميل الفواتير التجريبية الأصلية');draw();}),true);seed.dataset.pending='1';
 const info=append(el('div'),el('p','تختبر هذه النسخة الفواتير والمخزون والمحاسبة والمدفوعات. الوحدات الأخرى لم تُفعّل في النشر التجريبي بعد.','muted'));
 if(!d.length)info.append(seed);
 panel.append(cards,section('العمليات المتاحة',launch,info));
}
function documentRows(kind){return state.documents.filter(x=>x.kind===kind&&(!search||x.id.toLowerCase().includes(search.toLowerCase())));}
function docs(kind){const heading=append(el('div',null,'section-heading'),el('h2',kind==='Sales Invoice'?'فواتير البيع':'فواتير الشراء'));
 const toolbar=el('div',null,'toolbar'),find=el('input');find.placeholder='بحث برقم المستند';find.value=search;find.addEventListener('input',()=>{search=find.value;updateRows();});
 toolbar.append(find,btn('فاتورة جديدة',()=>{draft={kind,id:'DEMO-'+crypto.randomUUID(),lines:[{item:'SERVICE',quantity:'1',unitPrice:'100'}],discount:'0',included:false};draw();},true));heading.append(toolbar);
 const box=append(el('section',null,'panel'),heading),rows=el('div');
 function updateRows(){rows.replaceChildren(table(['رقم المستند','التاريخ','الصافي','الضريبة','الإجمالي','المتبقي','الحالة','العمليات'],documentRows(kind).map(x=>[x.id,x.date,money(x.calculation.netMinor),money(x.calculation.taxMinor),money(x.calculation.totalMinor),money(x.outstanding),el('span','مرحّلة','badge'),btn('معاينة',()=>details(x))])));}
 updateRows();box.append(rows);panel.append(box);
}
function fillSelect(select,options,value){for(const [val,text] of options){const o=el('option',text);o.value=val;select.append(o);}select.value=value??(options[0]?.[0]||'');}
function input(value,mode,onChange){const n=el('input');n.type='text';n.inputMode=mode;n.value=value;n.addEventListener('input',()=>onChange(n.value));return n;}
function lineForm(){
 const f=draft,container=el('section',null,'panel'),heading=append(el('div',null,'section-heading'),el('h2',label(f.kind)+' جديدة'),btn('العودة',()=>{draft=null;draw();}));
 const form=el('form'),meta=el('div',null,'form-grid');
 const date=el('input');date.value=state.date;date.readOnly=true;const discount=input(f.discount,'decimal',v=>f.discount=v);
 const tax=el('select');fillSelect(tax,[['0','السعر غير شامل الضريبة'],['1','السعر شامل الضريبة']],f.included?'1':'0');tax.addEventListener('change',()=>f.included=tax.value==='1');
 meta.append(append(el('label','تاريخ الاختبار'),date),append(el('label','خصم المستند'),discount),append(el('label','معالجة الضريبة (15%)'),tax));form.append(meta);
 const lineRows=f.lines.map((r,i)=>{const item=el('select');fillSelect(item,state.items.map(x=>[x.id,label(x.id)]),r.item);
  const warehouse=el('select');const ip=state.items.find(x=>x.id===r.item);if(ip.stock){fillSelect(warehouse,ip.warehouses.map(w=>[w,label(w)]),r.warehouse);r.warehouse=warehouse.value;warehouse.addEventListener('change',()=>r.warehouse=warehouse.value);}else{fillSelect(warehouse,[['','—']],'');warehouse.disabled=true;delete r.warehouse;}
  item.addEventListener('change',()=>{r.item=item.value;delete r.warehouse;draw();});
  return [i+1,item,warehouse,input(r.quantity,'decimal',v=>r.quantity=v),input(r.unitPrice,'decimal',v=>r.unitPrice=v),btn('حذف',()=>{if(f.lines.length>1){f.lines.splice(i,1);draw();}})];
 });
 const grid=table(['#','الصنف','المستودع','الكمية','سعر الوحدة',''],lineRows);grid.classList.add('line-editor');form.append(grid);
 const add=btn('إضافة بند',()=>{if(f.lines.length<20){f.lines.push({item:'SERVICE',quantity:'1',unitPrice:'100'});draw();}}),submit=btn('ترحيل الفاتورة الاختبارية',()=>{},true);submit.type='submit';submit.dataset.pending='1';
 form.append(append(el('div',null,'actions'),add,submit));form.append(el('p','المبلغ النهائي والضريبة والقيود والمخزون تُحتسب وتُرحّل في المحرك المركزي عند الحفظ.','muted'));
 form.addEventListener('submit',e=>{e.preventDefault();run(async()=>{const x=await request('/api/invoice',f);draft=null;await refresh();msg('تم ترحيل المستند '+x.result.id+' · الإجمالي '+money(x.result.calculation.totalMinor)+' ر.س');});});
 container.append(heading,form);panel.append(container);
}
function inventory(){panel.append(section('أرصدة الأصناف حسب المستودع',table(['الصنف','المستودع','الرصيد','قيمة المخزون (ر.س)','متوسط التقييم (ر.س)'],state.stocks.map(s=>[label(s.item),label(s.warehouse),s.qty,money(s.value),money(s.rate)]))));}
function accounting(){const d=state.ledger,debit=d.reduce((n,r)=>n+r.debit,0),credit=d.reduce((n,r)=>n+r.credit,0);panel.append(append(el('div',null,'cards'),stat('إجمالي المدين',money(debit)),stat('إجمالي الدائن',money(credit)),stat('الفرق',money(debit-credit)),stat('المستندات',state.documents.length)),section('ميزان المراجعة (القيود الفعلية في الجلسة)',table(['الحساب','مدين','دائن','الرصيد'],d.map(x=>[x.account,money(x.debit),money(x.credit),money(x.debit-x.credit)]))));}
function payment(){const eligible=state.documents.filter(x=>x.kind==='Sales Invoice'&&x.outstanding>0),form=el('form');const select=el('select'),amount=el('input');amount.inputMode='decimal';amount.placeholder='المبلغ بالريال';
 fillSelect(select,eligible.map(x=>[x.id,x.id+' · '+money(x.outstanding)]));const submit=btn('ترحيل سند القبض',()=>{},true);submit.type='submit';submit.dataset.pending='1';submit.disabled=!eligible.length;const id='DEMO-PAY-'+crypto.randomUUID();
 form.append(append(el('div',null,'form-grid'),append(el('label','فاتورة العميل'),select),append(el('label','مبلغ التحصيل'),amount)),submit);
 form.addEventListener('submit',e=>{e.preventDefault();run(async()=>{if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount.value))throw Error('أدخل مبلغًا صحيحًا حتى منزلتين عشريتين');const [w,f='']=amount.value.split('.');const n=Number(BigInt(w)*100n+BigInt(f.padEnd(2,'0')));await request('/api/payment',{id,invoice:select.value,amountMinor:n});await refresh();msg('تم تسجيل سند القبض وتحديث رصيد الفاتورة');});});
 panel.append(section('تحصيل فاتورة بيع',eligible.length?form:el('p','لا توجد فواتير بيع مفتوحة.','muted')),section('سندات القبض',table(['رقم السند','الفاتورة','المبلغ'],state.documents.filter(x=>x.kind==='Payment Entry').map(x=>[x.id,x.command.invoice,money(x.command.amountMinor)]))));
}
function details(x){$('details-title').textContent=x.id;const node=$('details-content');node.replaceChildren();
 const rows=x.command.lines??[x.command];node.append(el('p',label(x.kind)+' · '+x.date,'muted'),table(['الصنف','الكمية','السعر','الصافي'],rows.map((r,i)=>[label(r.item),r.quantity,r.unitPrice,money(x.calculation.lines[i].netMinor)])),append(el('div',null,'cards'),stat('الصافي',money(x.calculation.netMinor)),stat('الضريبة',money(x.calculation.taxMinor)),stat('الإجمالي',money(x.calculation.totalMinor)),stat('المتبقي',money(x.outstanding))),section('القيود المرتبطة',table(['الحساب','مدين','دائن'],x.gl.map(g=>[g.account,money(g.debit),money(g.credit)]))));
 if(x.stocks.length)node.append(section('حركات المخزون المرتبطة',table(['الصنف','المستودع','الحركة','الرصيد','فرق القيمة'],x.stocks.map(s=>[label(s.item),label(s.warehouse),s.quantity,s.balanceQty,money(s.valueDiffMinor)]))));
 const a=el('a','معاينة الطباعة الاختبارية','btn');a.href='/api/print/'+encodeURIComponent(x.id);a.target='_blank';a.rel='noopener';node.append(append(el('div',null,'actions'),a));$('details').showModal();
}
function draw(){panel.replaceChildren();if(!state){panel.append(el('p','جارٍ تحميل البيانات…','muted'));return;}if(draft){lineForm();return;}if(view==='home')home();else if(view==='sales')docs('Sales Invoice');else if(view==='purchases')docs('Purchase Invoice');else if(view==='inventory')inventory();else if(view==='accounting')accounting();else if(view==='payments')payment();}
document.querySelectorAll('#nav button').forEach(b=>b.addEventListener('click',()=>choose(b.dataset.view)));
$('close-details').addEventListener('click',()=>$('details').close());$('refresh').addEventListener('click',()=>run(refresh));$('logout').addEventListener('click',()=>run(async()=>{await request('/api/logout',{});location.assign('/login');}));
fetch('/api/version').then(r=>r.json()).then(v=>{$('version').textContent=v.commit?.slice(0,7)||'preview';}).catch(()=>{});
draw();run(refresh);
