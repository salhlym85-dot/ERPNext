// Fixed asset screen. Posted amounts and depreciation schedules come from
// the asset journal projection; only unposted input is locally calculated.
export const newAssetUI=()=>({query:'',status:'All',page:1,selected:null,tab:'overview',detailPage:1,detail:null,compose:null,dirty:false,busy:false,lookups:null});
export function resetAssetUI(ui){Object.assign(ui,newAssetUI());}
export const assetQueryFor=ui=>({query:ui.query,status:ui.status,page:ui.page});
export const assetDetailQuery=ui=>({asset:ui.selected,tab:ui.tab,page:ui.detailPage});
const labels={Active:'قيد الاستخدام',Due:'إهلاك مستحق',Complete:'اكتمل الإهلاك',Disposed:'مستبعد',Posted:'مرحّل',Cancelled:'متوقف',Planned:'مخطط',Acquisition:'اقتناء',Depreciation:'إهلاك',Dispose:'استبعاد','Paid Acquisition':'اقتناء مدفوع','Existing Opening':'رصيد افتتاحي','Allocated Opening':'توزيع رصيد افتتاحي مجمع'};
const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
function minor(v){const s=String(v??'').trim();if(!/^\d{1,10}(\.\d{1,2})?$/.test(s))throw Error('أدخل مبلغًا صحيحًا بمنزلتين عشريتين على الأكثر.');const [w,d='']=s.split('.'),n=Number(w)*100+Number((d+'00').slice(0,2));if(!Number.isSafeInteger(n)||n>1e12)throw Error('المبلغ خارج النطاق.');return n;}
function month(date){const t=date.slice(0,7);if(date.endsWith('-01'))return t;const [y,m]=t.split('-').map(Number);return m===12?(y+1)+'-01':y+'-'+String(m+1).padStart(2,'0');}
export function renderAssetScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,money,api,save,draw,setState,pendingWrite}=ctx,w=state.assets;
 if(!w){root.append(heading('الأصول الثابتة','أكمل بيانات المنشأة أولًا'));return;}
 const cap=w.capabilities,q=assetQueryFor(ui),status=t=>{const n=root.querySelector('#status');if(n)n.textContent=t;},error=e=>status(ctx.errors[e.message]||'تعذرت العملية: '+e.message);
 const abandon=()=>!ui.dirty||confirm('مغادرة التعديلات غير المحفوظة؟');
 const clear=()=>{ui.compose=null;ui.dirty=false;ui.lookups=null;};
 const guarded=fn=>async()=>{if(ui.busy||pendingWrite())return;ui.busy=true;try{await fn();}catch(e){error(e);}finally{ui.busy=false;}};
 const scroll=()=>queueMicrotask(()=>root.querySelector('.asset-detail,.asset-compose')?.scrollIntoView({block:'start',behavior:'smooth'}));
 const optional=el=>{el.querySelector('input,select').required=false;return el;};
 const metric=(t,n)=>add(E('div',null,'home-metric'),E('span',t),E('strong',n));
 const metrics=rows=>add(E('div',null,'insights asset-metrics'),...rows.map(([t,n])=>metric(t,n)));
 const pageNav=(res,action)=>{const p=btn('السابق',guarded(()=>action(res.page-1))),n=btn('التالي',guarded(()=>action(res.page+1)));p.disabled=res.page<=1;n.disabled=res.page>=res.pages;return add(E('div',null,'pagination'),p,E('span',res.page+' / '+res.pages+' · '+res.count+' سجل'),n);};
 async function loadList(patch={}){if(!abandon())return;const old={...ui};Object.assign(ui,patch);try{const r=await api('asset-view',assetQueryFor(ui));ui.selected=null;ui.detail=null;clear();setState(r);draw();}catch(e){Object.assign(ui,old);error(e);}}
 async function open(id,tab='overview',page=1){if(!abandon())return;const old={...ui};Object.assign(ui,{selected:id,tab,detailPage:page});try{ui.detail=await api('asset-detail',assetDetailQuery(ui));clear();draw();scroll();}catch(e){Object.assign(ui,old);error(e);}}
 const report=()=>ui.selected?{kind:'detail',query:assetDetailQuery(ui)}:{kind:'list',query:q};
 const actions=E('div',null,'actions');actions.append(btn('سجل الأصول',guarded(()=>loadList()),!ui.selected));
 if(!ui.selected&&cap.depreciate&&w.rows.some(r=>r.status==='Due'&&r.next.date>=state.company.open_from&&r.next.date<=state.company.open_to))actions.append(btn('ترحيل الإهلاك الجماعي',guarded(()=>compose('batch')),true));
 if(!ui.selected&&cap.register){actions.append(btn('اقتناء أصل',guarded(()=>compose('paid')),true),btn('ربط رصيد افتتاحي',guarded(()=>compose('opening'))),btn('توزيع رصيد افتتاحي مجمع',guarded(()=>compose('allocation'))));}
 if(cap.print)actions.append(btn('معاينة وطباعة',()=>{const r=report();window.open('/api/asset-print?'+new URLSearchParams({kind:r.kind,...r.query}),'_blank','noopener');}));
 if(cap.export)actions.append(btn('تصدير Excel / CSV',guarded(async()=>{const r=await fetch('/api/asset-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report())});if(!r.ok)throw Error('تعذر تصدير السجل');const u=URL.createObjectURL(await r.blob()),a=E('a');a.href=u;a.download='NEXT-assets.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);})));
 root.append(heading('الأصول الثابتة','سجل الاقتناء والإهلاك والاستبعاد وربط القيود المحاسبية',actions));
 async function compose(kind){if(!abandon())return;ui.lookups=['depreciate','batch'].includes(kind)?null:await api('asset-lookups',{query:'',page:1});ui.compose=kind;ui.dirty=false;draw();scroll();}
 function commit(path,v,message){try{if(confirm(message))save(path,{requestId:crypto.randomUUID(),...v},clear);}catch(e){error(e);}}
 if(!ui.selected){
  const filters=form([optional(field('query','بحث بالرقم أو الاسم أو الحساب',ui.query)),select('status','الحالة',[['All','كل الحالات'],['Active','الأصول قيد الاستخدام'],['Due','إهلاك مستحق'],['Complete','اكتمل الإهلاك'],['Disposed','مستبعد']],ui.status)],v=>void guarded(()=>loadList({...v,page:1}))(),'عرض النتائج');
  const s=w.summary;root.append(section('نطاق المتابعة',filters),metrics([['الأصول النشطة',s.active],['الإهلاك المستحق',s.due],['اكتمل إهلاكها',s.complete],['الأصول المستبعدة',s.disposed],['تكلفة الأصول النشطة',money(s.costMinor)],['مجمع الإهلاك النشط',money(s.accumulatedMinor)],['القيمة الدفترية',money(s.bookMinor)]]));
  const rows=w.rows.map(r=>[btn(r.number,guarded(()=>open(r.id))),r.name,r.acquisitionDate,money(r.costMinor),money(r.accumulatedMinor),money(r.bookMinor),r.next?.date??'—',E('span',labels[r.status],'badge')]);root.append(section('سجل الأصول',add(E('div',null,'table-scroll'),table(['الرقم','اسم الأصل','الاقتناء','التكلفة','المجمع','القيمة الدفترية','الإهلاك التالي','الحالة'],rows)),pageNav(w,p=>loadList({page:p}))));
 }else{
  const d=ui.detail;if(!d)return;const a=d.asset,c=d.capabilities,box=E('section',null,'card workspace-panel asset-detail'),act=E('div',null,'actions'),openDate=t=>t>=state.company.open_from&&t<=state.company.open_to;
  if(c.depreciate&&a.next&&openDate(a.next.date)&&a.next.date<=today())act.append(btn('ترحيل الإهلاك المستحق',guarded(()=>compose('depreciate')),true));
  if(c.dispose&&a.status!=='Disposed')act.append(btn('استبعاد الأصل',guarded(()=>compose('dispose'))));
  if(c.print)act.append(btn('طباعة سند الاقتناء',()=>window.open('/api/print/'+encodeURIComponent(a.id),'_blank','noopener')));
  box.append(heading(a.number+' · '+a.name,labels[a.status]+' · '+a.acquisitionDate,act),metrics([['التكلفة',money(a.costMinor)],['القيمة المتبقية',money(a.residualMinor)],['مجمع الإهلاك',money(a.accumulatedMinor)],['القيمة الدفترية الحالية',money(a.bookMinor)]]));
  if(a.next&&a.next.date<=today()&&!openDate(a.next.date))box.append(E('p','إهلاك مستحق داخل فترة مغلقة. راجع الفترة المالية قبل الترحيل.','workspace-status'));
  box.append(add(E('nav',null,'actions project-tabs'),...([['overview','نظرة عامة'],['schedule','جدول الإهلاك'],['history','سجل العمليات'],['journals','القيود المحاسبية']].map(([t,l])=>btn(l,guarded(()=>open(a.id,t)),ui.tab===t)))));
  if(ui.tab==='overview'){
   const pairs=[['المصدر',labels[a.source]],['القيد المرتبط',a.journal],...(a.input.sourceJournal?[['القيد الافتتاحي الأصلي',a.input.sourceJournal]]:[]),...(a.input.openingCostAccount?[['حساب التكلفة الافتتاحي المجمع',a.input.openingCostAccount],['حساب مجمع الإهلاك الافتتاحي',a.input.openingAccumulatedAccount]]:[]),['بداية الإهلاك',a.input.startMonth],['العمر المتبقي (شهر)',a.input.months],['حساب تكلفة الأصل',a.input.costAccount],['حساب مجمع الإهلاك',a.input.accumulatedAccount],['حساب مصروف الإهلاك',a.input.expenseAccount],['الإهلاك التالي',a.next?a.next.date+' · '+money(a.next.depreciationMinor):'—'],...(a.disposal?[['تاريخ الاستبعاد',a.disposal.input.date],['السبب',a.disposal.input.reason],['المتحصلات',money(a.disposal.result.proceedsMinor)],['ربح الاستبعاد',money(a.disposal.result.gainMinor)],['خسارة الاستبعاد',money(a.disposal.result.lossMinor)]]:[])];box.append(table(['البيان','القيمة'],pairs));
  }else{
   const r=d.rows,printId=id=>c.print?btn(id,()=>window.open('/api/print/'+encodeURIComponent(id),'_blank','noopener')):id;
   const fields=ui.tab==='schedule'?['الفترة','التاريخ','الإهلاك','المجمع','القيمة الدفترية المخططة','الحالة','المستند']:ui.tab==='history'?['المستند','الإجراء','التاريخ','القيد','المستخدم','المبلغ / السبب']:['القيد','التاريخ','المستند','الحساب','مدين','دائن'];
   const records=r.rows.map(x=>ui.tab==='schedule'?[x.period,x.date,money(x.depreciationMinor),money(x.accumulatedMinor),money(x.bookMinor),labels[x.status],x.event?printId(x.event):'—']:ui.tab==='history'?[printId(x.id),labels[x.kind],x.input.date,x.journal??'—',x.actor,x.kind==='Depreciation'?money(x.result.depreciationMinor):x.kind==='Dispose'?x.input.reason+' · '+money(x.result.proceedsMinor):labels[x.input.source]]:[x.journal,x.date,printId(x.event),x.account,money(x.debit),money(x.credit)]);
   box.append(add(E('div',null,'table-scroll'),table(fields,records)),pageNav(r,p=>open(a.id,ui.tab,p)));
  }root.append(box);
 }
 if(!ui.compose)return;
 const mode=ui.compose,a=ui.detail?.asset,box=E('section',null,'card workspace-panel asset-compose'),cancel=btn('إلغاء',()=>{if(abandon()){clear();draw();}});
 const decimal=(name,label,v='0')=>{const n=field(name,label,v);n.querySelector('input').inputMode='decimal';return n;};
 const acct=(name,label,filter)=>select(name,label,[['','اختر الحساب'],...ui.lookups.accounts.filter(filter).map(r=>[r.code,r.code+' · '+r.name])],'');
 const ordinary=r=>r.control==='ordinary',cost=r=>ordinary(r)&&r.root==='Asset'&&(!r.assetControl||r.assetControl==='Cost'),acc=r=>ordinary(r)&&r.root==='Asset'&&(!r.assetControl||r.assetControl==='Accumulated'),expense=r=>ordinary(r)&&r.root==='Expense'&&r.code!=='5101',cash=r=>r.root==='Asset'&&['cash','bank'].includes(r.control),income=r=>r.root==='Income'&&ordinary(r);
 let f;
 if(mode==='paid'||mode==='opening'||mode==='allocation'){
  const allocated=mode==='allocation',existing=mode==='opening'||allocated,dateField=field('date','تاريخ الاقتناء / الرصيد',today(),'date'),dt=dateField.querySelector('input');if(existing){dt.removeAttribute('min');dt.removeAttribute('max');}
  const start=field('startMonth','أول شهر للإهلاك',month(today()),'month'),m=start.querySelector('input');dt.onchange=()=>{m.value=month(dt.value);};
  const months=field('months','العمر المتبقي (أشهر)','12','number');Object.assign(months.querySelector('input'),{min:0,max:600,step:1});
  const common=[field('number','رقم الأصل'),field('name','اسم الأصل'),dateField,start,months,decimal('cost','التكلفة بالريال'),decimal('residual','القيمة المتبقية'),...(existing?[decimal('accumulated','مجمع الإهلاك الافتتاحي')]:[]),acct('costAccount','حساب تكلفة الأصل',r=>cost(r)&&(!existing||allocated||!r.assetControl)),acct('accumulatedAccount','حساب مجمع الإهلاك',r=>acc(r)&&(!existing||allocated||!r.assetControl)),acct('expenseAccount','حساب مصروف الإهلاك',expense)];
  let openingControls=[],allocationFields=[];
  if(existing){
   if(allocated){const clearing=r=>ordinary(r)&&r.root==='Asset'&&!r.assetControl;allocationFields=[acct('openingCostAccount','حساب التكلفة الافتتاحي المجمع',clearing),acct('openingAccumulatedAccount','حساب مجمع الإهلاك الافتتاحي',clearing)];}
   const search=optional(field('openingSearch','بحث في القيود الافتتاحية')),choice=select('sourceJournal','القيد الافتتاحي',[['','اختر القيد']]),sel=choice.querySelector('select'),info=E('small',''),nav=E('div',null,'actions');let page=1;
   async function populate(p){const r=await api('asset-lookups',{query:search.querySelector('input').value.trim(),page:p}),old=sel.value;page=r.openings.page;sel.replaceChildren();for(const [id,label] of [['','اختر القيد'],...r.openings.rows.filter(x=>allocated||x.directAvailable).map(x=>[x.id,x.id+' · '+x.date+' · '+x.memo])]){const o=E('option',label);o.value=id;sel.append(o);}sel.value=old;info.textContent=r.openings.count+' قيد · '+page+' / '+r.openings.pages;prev.disabled=page<=1;next.disabled=page>=r.openings.pages;sel.onchange=()=>{const j=r.openings.rows.find(x=>x.id===sel.value);if(j){dt.value=j.date;m.value=month(j.date);if(allocated)info.textContent=j.lines.map(l=>l.account+' · متبقي مدين '+money(l.remainingDebit)+' / دائن '+money(l.remainingCredit)).join(' | ');}};}
   const prev=btn('السابق',guarded(()=>populate(page-1))),next=btn('التالي',guarded(()=>populate(page+1)));nav.append(btn('بحث',guarded(()=>populate(1))),prev,next);openingControls=[search,nav,choice,info,...allocationFields];queueMicrotask(()=>populate(1).catch(error));
  }else openingControls=[acct('paymentAccount','حساب الدفع',cash),field('payee','الجهة المستفيدة'),field('reference','المرجع / رقم الإيصال')];
  f=form([...common,...openingControls],v=>{try{const cmd={number:v.number.trim(),name:v.name.trim(),date:v.date,startMonth:v.startMonth,months:Number(v.months),costMinor:minor(v.cost),residualMinor:minor(v.residual),openingAccumulatedMinor:existing?minor(v.accumulated):0,costAccount:v.costAccount,accumulatedAccount:v.accumulatedAccount,expenseAccount:v.expenseAccount,source:allocated?'Allocated Opening':existing?'Existing Opening':'Paid Acquisition',...(existing?{sourceJournal:v.sourceJournal,...(allocated?{openingCostAccount:v.openingCostAccount,openingAccumulatedAccount:v.openingAccumulatedAccount}:{})}:{paymentAccount:v.paymentAccount,payee:v.payee.trim(),reference:v.reference.trim(),taxTreatment:'gross-no-input-vat'})};commit('asset-register',cmd,allocated?'اعتماد توزيع الرصيد الافتتاحي بقيد إعادة تصنيف متزن، دون زيادة إجمالي الأصول؟':existing?'ربط الرصيد الافتتاحي دون إنشاء قيد جديد؟':'تأكيد اقتناء الأصل وترحيل القيد؟');}catch(e){error(e);}},allocated?'ترحيل توزيع الأصل':existing?'ربط الأصل':'ترحيل الاقتناء');
  box.append(heading(allocated?'توزيع رصيد افتتاحي مجمع':existing?'ربط أصل افتتاحي':'اقتناء أصل مدفوع',allocated?'يوزع جزءًا من رصيد قيد افتتاحي مجمع إلى حسابات الأصول المدارة بقيد إعادة تصنيف، دون زيادة التكلفة أو مضاعفة الرصيد.':existing?'يرتبط بقيد افتتاحي موجود مطابق دون تكراره.':'تسجيل إجمالي التكلفة المدفوعة دون مطالبة بضريبة مدخلات. المشتريات الضريبية مسار مستقل.',cancel));
 }else if(mode==='batch'){
  const cutoff=field('cutoff','الإهلاك المستحق حتى',today(),'date'),inp=cutoff.querySelector('input');inp.max=today()<state.company.open_to?today():state.company.open_to;inp.min=state.company.open_from;inp.value=inp.max;
  const selected=w.rows.filter(r=>r.status==='Due'&&r.next.date>=state.company.open_from&&r.next.date<=state.company.open_to),preview=E('div',null,'table-scroll'),summary=E('p',''),chosen=()=>selected.filter(r=>r.next.date<=inp.value);
  const update=()=>{const ch=chosen();summary.textContent=ch.length+' أصل · إجمالي الإهلاك '+money(ch.reduce((n,r)=>n+r.next.depreciationMinor,0));preview.replaceChildren(table(['الأصل','تاريخ الدفعة','الإهلاك'],ch.map(r=>[r.number+' · '+r.name,r.next.date,money(r.next.depreciationMinor)])));};inp.oninput=update;update();
  box.append(heading('ترحيل الإهلاك الجماعي','دفعة الإهلاك التالية المستحقة لكل أصل من الصفحة الحالية (25 أصلًا كحد أقصى). تُحفظ الدفعة كاملة أو لا يحفظ أي قيد.',cancel),summary,preview);
  f=form([cutoff],()=>{const ch=chosen();if(!ch.length){status('لا يوجد إهلاك مستحق في النطاق المحدد.');return;}commit('asset-depreciation-batch',{entries:ch.map(r=>({asset:r.id,period:r.next.period,date:r.next.date}))},'اعتماد ترحيل '+ch.length+' دفعات إهلاك؟');},'ترحيل الدفعة');
 }else if(mode==='depreciate'){
  if(!a?.next)return;const p=a.next;box.append(heading('ترحيل الإهلاك','الفترة '+p.period+' · '+p.date,cancel),metrics([['قيمة الإهلاك',money(p.depreciationMinor)],['المجمع بعد الترحيل',money(a.input.openingAccumulatedMinor+p.accumulatedMinor)],['القيمة الدفترية بعد الترحيل',money(p.bookMinor)]]));
  f=form([],()=>commit('asset-depreciate',{asset:a.id,period:p.period,date:p.date},'اعتماد إهلاك هذه الفترة فقط؟'),'اعتماد وترحيل');
 }else if(mode==='dispose'){
  const amount=decimal('proceeds','المتحصلات بالريال'),payment=acct('paymentAccount','حساب المتحصلات',cash),sel=payment.querySelector('select'),inp=amount.querySelector('input'),preview=E('p','');sel.required=false;
  const update=()=>{try{const n=minor(inp.value);sel.required=n>0;sel.disabled=n===0;if(n===0)sel.value='';preview.textContent='القيمة الدفترية الحالية '+money(a.bookMinor)+' · '+(n>=a.bookMinor?'ربح متوقع '+money(n-a.bookMinor):'خسارة متوقعة '+money(a.bookMinor-n));}catch{preview.textContent='المبلغ غير صالح';}};inp.oninput=update;update();
  box.append(heading('استبعاد الأصل','قيد داخلي فقط. إصدار الفاتورة الضريبية ليس جزءًا من سند الاستبعاد. يجب ترحيل كل الإهلاك المستحق قبل تاريخ الاستبعاد.',cancel),preview);
  f=form([field('date','تاريخ الاستبعاد',today(),'date'),amount,payment,acct('gainAccount','حساب ربح الاستبعاد',income),acct('lossAccount','حساب خسارة الاستبعاد',expense),field('reason','سبب الاستبعاد')],v=>{try{const n=minor(v.proceeds);commit('asset-dispose',{asset:a.id,date:v.date,proceedsMinor:n,paymentAccount:n?v.paymentAccount:null,gainAccount:v.gainAccount,lossAccount:v.lossAccount,reason:v.reason.trim(),taxTreatment:'internal-book-only'},'اعتماد الاستبعاد النهائي وترحيل القيد؟');}catch(e){error(e);}},'اعتماد الاستبعاد');
 }
 if(f){f.addEventListener('input',()=>{ui.dirty=true;});box.append(f);root.append(box);}
}
