const roots={Asset:'الأصول',Liability:'الالتزامات',Equity:'حقوق الملكية',Income:'الإيرادات',Expense:'المصروفات'};
const controls={ordinary:'عادي',cash:'صندوق',bank:'بنك',receivable:'ذمم العملاء',payable:'ذمم دائنة',inventory:'مخزون',tax:'ضريبة'};
const kinds={'Manual Journal':'قيد يومية','Opening Balance':'رصيد افتتاحي','Cash Transfer':'تحويل نقدي','Reversal':'قيد عكسي','Sales Invoice':'فاتورة مبيعات','Purchase Invoice':'فاتورة مشتريات','Sales Return':'مرتجع مبيعات','Purchase Return':'مرتجع مشتريات','Sales Credit Note':'إشعار دائن','Sales Debit Note':'إشعار مدين','Purchase Credit Note':'إشعار دائن مشتريات','Purchase Debit Note':'إشعار مدين مشتريات','Payment Entry':'سند دفع','Allocated Payment':'سند مخصص','Credit Allocation':'تسوية ذمم','Credit Refund':'استرداد رصيد','Stock Entry':'حركة مخزون','Delivery Note':'إذن تسليم','Purchase Receipt':'إذن استلام'};
const reports={trial:'ميزان المراجعة',income:'قائمة الدخل',position:'المركز المالي',equity:'حركة حقوق الملكية',cash:'حركة النقدية والبنوك',vat:'كشف الضريبة'};
const rid=()=> 'REQ-'+crypto.randomUUID();
const minor=x=>{const s=String(x??'').trim()||'0';if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(s))throw Error('أدخل قيمة مالية صحيحة حتى منزلتين عشريتين.');const [a,b='']=s.split('.');return Number(BigInt(a)*100n+BigInt(b.padEnd(2,'0')));};
export const newAccountingUI=()=>({tab:'overview',from:null,to:null,root:'',account:'',query:'',report:'trial',page:1,detail:null,editing:false,busy:false});
export const accountingQueryFor=(ui,company)=>({tab:ui.tab,from:ui.from??company?.open_from,to:ui.to??company?.open_to,root:ui.root,account:ui.account,query:ui.query,report:ui.report,page:ui.page});
export function renderAccountingScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,optional,money,can,operation,api,save,draw,date,moduleAccess,pendingWrite,writeAccess,errors,fiscalPanel,setState}=ctx;
 const view=state.accounting;if(!view)return;
 const q=view.query,d=view.data,m=view.metrics;
 ui.from=q.from;ui.to=q.to;ui.page=d.page??q.page;
 const status=x=>{document.getElementById('status').textContent=x;},error=e=>status(errors[e.message]??e.message),permit=op=>writeAccess()&&operation(op);
 async function reload(patch={}){if(ui.busy||pendingWrite())return;const old={...ui};Object.assign(ui,patch);ui.busy=true;try{setState(await api('accounting-view',accountingQueryFor(ui,state.company)));ui.detail=null;draw();}catch(e){Object.assign(ui,old);error(e);}finally{ui.busy=false;}}
 function navigate(tab,patch={}){if(ui.editing&&!confirm('هل تريد مغادرة القيد غير المحفوظ؟'))return;void reload({tab,page:1,query:'',editing:false,...patch});}
 const tabs=[['overview','نظرة عامة'],['chart','دليل الحسابات'],['journals','القيود اليومية'],['ledger','دفتر الأستاذ'],['reports','التقارير المالية'],...(moduleAccess('bank')&&operation('bank-state')?[['bank','المطابقة البنكية']]:[]),...(can('profile')?[['fiscal','الفترات والإقفال']]:[])];
 root.append(heading('المحاسبة','القيود الفعلية والمستندات المترابطة والأرصدة المالية'));
 const nav=E('nav',null,'sales-workflow');for(const [k,l] of tabs)nav.append(btn(l,()=>navigate(k),ui.tab===k));root.append(nav);
 const metrics=E('section',null,'insights');for(const [l,v] of [['الأصول',money(m.assets)],['الالتزامات',money(m.liabilities)],['صافي نتيجة الفترة',money(m.profit)],['دفتر الأستاذ',m.balanced?'متوازن':'غير متوازن']])metrics.append(add(E('div'),E('span',l),E('strong',v)));root.append(metrics);
 const filters=E('div',null,'accounting-filters'),f=[]
 if(!['bank','fiscal'].includes(ui.tab)){
  f.push(field('from','من تاريخ',q.from,'date'),field('to','إلى تاريخ',q.to,'date'));
  if(ui.tab==='chart'){const type=select('root','التصنيف',[['','جميع الحسابات'],...Object.entries(roots)],ui.root);type.querySelector('select').required=false;f.push(type);}
  if(ui.tab==='ledger'){const ac=select('account','الحساب',[['','اختر حسابًا'],...view.accounts.map(x=>[x.code,x.code+' · '+x.name])],ui.account);ac.querySelector('select').required=false;f.push(ac);}
  if(['chart','journals','ledger'].includes(ui.tab))f.push(optional(field('query','بحث بالرمز أو المرجع أو البيان',ui.query)));
  if(ui.tab==='reports')f.push(select('report','التقرير',Object.entries(reports),ui.report));
  filters.append(form(f,v=>reload({...v,page:1,editing:false}),'عرض'));root.append(filters);
 }
 const reportTabs=['chart','journals','ledger','reports'];
 if(reportTabs.includes(ui.tab)&&!(ui.tab==='ledger'&&!ui.account)){
  const actions=E('div',null,'actions');if(operation('print'))actions.append(btn('معاينة وطباعة',()=>window.open('/api/accounting-print?'+new URLSearchParams(accountingQueryFor(ui,state.company)),'_blank','noopener')));
  if(['owner','accountant'].includes(state.user.role)&&operation('export'))actions.append(btn('تصدير Excel / CSV',async()=>{try{const r=await fetch('/api/accounting-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(accountingQueryFor(ui,state.company))});if(!r.ok)throw Error('تعذر تصدير التقرير');const u=URL.createObjectURL(await r.blob()),a=E('a');a.href=u;a.download='NEXT-accounting-'+ui.tab+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);}catch(e){error(e);}}));root.append(actions);
 }
 function pager(x){const bar=E('div',null,'pagination'),prev=btn('السابق',()=>reload({page:x.page-1})),next=btn('التالي',()=>reload({page:x.page+1}));prev.disabled=x.page<=1;next.disabled=x.page>=x.pages;bar.append(prev,E('span',x.count+' سجل · '+x.page+' / '+x.pages),next);return bar;}
 const amountRows=(rows,cols)=>rows.map(r=>cols.map(k=>money(r[k])));
 function openRecord(r){return btn('فتح القيد',async()=>{try{ui.detail=await api('accounting-detail',{source:r.source,id:r.id});draw();}catch(e){error(e);}});}
 function showDetail(){const x=ui.detail;if(!x)return;const panel=section('القيد · '+x.id,E('p',(x.closing?'إقفال مالي':kinds[x.kind]??x.kind)+' · '+x.date+' · '+(x.actor??'')+' · '+x.memo),table(['الحساب','مدين','دائن'],[...x.lines.map(l=>[l.label,money(l.debit),money(l.credit)]),['الإجمالي',money(x.totals.debit),money(x.totals.credit)]]),btn('إغلاق المعاينة',()=>{ui.detail=null;draw();}));
 if(operation('print'))panel.append(btn('طباعة القيد',()=>window.open('/api/accounting-journal-print?'+new URLSearchParams({source:x.source,id:x.id}),'_blank','noopener')));
 if(x.canReverse&&can('journal')&&permit('journal'))panel.append(form([field('date','تاريخ التصحيح',date(),'date'),field('memo','سبب التصحيح')],v=>{if(!confirm('اعتماد قيد عكسي مستقل؟ سيبقى القيد الأصلي محفوظًا.'))return;save('journal',{requestId:rid(),kind:'Reversal',date:v.date,memo:v.memo.trim(),lines:[],original:x.id},()=>{ui.detail=null;});},'ترحيل قيد عكسي'));
 if(x.protectedSource)panel.append(E('p','هذا القيد مرتبط بمستند تشغيلي؛ التصحيح من الوحدة الأصلية.','field-note'));root.append(panel);}
 function journalEditor(){
  const accounts=view.accounts.filter(x=>x.manualAllowed),panel=section('قيد يومية جديد'),kindSelect=select('kind','نوع القيد',[['Manual Journal','قيد يدوي'],['Opening Balance','أرصدة افتتاحية (مرة واحدة)'],['Cash Transfer','تحويل بين حسابين نقديين']],'Manual Journal'),dateField=field('date','تاريخ القيد',date(),'date'),memo=field('memo','البيان'),lines=E('div',null,'accounting-line-editor'),total=E('p','', 'field-note'),submit=btn('ترحيل القيد',()=>{},true);submit.type='submit';const formEl=E('form',null,'accounting-journal-form');
  function recalc(){try{const rows=[...lines.children];let dr=0,cr=0,valid=rows.length>=2;for(const row of rows){const d=minor(row.querySelector('[name=debit]').value),c=minor(row.querySelector('[name=credit]').value);dr+=d;cr+=c;valid&&=!!row.querySelector('select').value&&((d>0)!==(c>0));}total.textContent='المدين '+money(dr)+' · الدائن '+money(cr)+' · الفرق '+money(dr-cr);submit.disabled=!valid||dr<=0||dr!==cr||pendingWrite();}catch(e){total.textContent=e.message;submit.disabled=true;}}
  function line(){const box=E('div',null,'accounting-line'),account=select('account','الحساب',[['','اختر حسابًا'],...accounts.map(x=>[x.code,x.code+' · '+x.name])],''),dr=field('debit','مدين','0'),cr=field('credit','دائن','0');for(const el of [dr,cr])el.querySelector('input').inputMode='decimal';box.append(account,dr,cr,btn('حذف',()=>{if(lines.children.length>2){box.remove();recalc();}}));box.addEventListener('input',recalc);lines.append(box);recalc();}
  kindSelect.querySelector('select').onchange=()=>{if(kindSelect.querySelector('select').value==='Opening Balance')dateField.querySelector('input').value=state.company.open_from;};
  const more=btn('إضافة سطر',()=>{if(lines.children.length<100)line();});line();line();
  formEl.append(add(E('div',null,'workspace-form'),kindSelect,dateField,memo),lines,more,total,submit,btn('إلغاء',()=>{ui.editing=false;draw();}));formEl.onsubmit=e=>{e.preventDefault();try{const rows=[...lines.children].map(row=>({account:row.querySelector('select').value,debit:minor(row.querySelector('[name=debit]').value),credit:minor(row.querySelector('[name=credit]').value)}));if(!confirm('اعتماد القيد وترحيله؟'))return;save('journal',{requestId:rid(),kind:kindSelect.querySelector('select').value,date:dateField.querySelector('input').value,memo:memo.querySelector('input').value.trim(),lines:rows,original:null},()=>{ui.editing=false;});}catch(e){error(e);}};panel.append(formEl);root.append(panel);
 }
 if(ui.tab==='overview'){
  root.append(section('الملخص الدفتري',table(['افتتاحي مدين','افتتاحي دائن','حركة مدين','حركة دائن','ختامي مدين','ختامي دائن'],[[...['openingDebit','openingCredit','debit','credit','endingDebit','endingCredit'].map(k=>money(m[k]))]]),E('p','النطاق '+q.from+' إلى '+q.to)),section('آخر القيود في الفترة',table(['الرقم','التاريخ','النوع','البيان','مدين','دائن',''],d.recent.map(r=>[r.id,r.date,r.closing?'إقفال مالي':kinds[r.kind]??r.kind,r.memo,money(r.debit),money(r.credit),openRecord(r)]))));
  if(can('journal')&&permit('journal'))root.append(section('عمليات سريعة',btn('قيد يومية جديد',()=>navigate('journals',{editing:true}),true),btn('ميزان المراجعة',()=>navigate('reports',{report:'trial'})),btn('دليل الحسابات',()=>navigate('chart'))));showDetail();return;
 }
 if(ui.tab==='chart'){
  if(can('chartAdmin')&&permit('account'))root.append(section('إضافة حساب',form([field('code','رمز الحساب'),field('name','اسم الحساب'),select('root','التصنيف',Object.entries(roots)),select('control','النوع',[['ordinary','عادي'],['cash','صندوق'],['bank','بنك']])],v=>save('account',{...v,code:v.code.trim(),name:v.name.trim()}),'إضافة حساب')));
  root.append(section('دليل الحسابات حسب التصنيف',table(['الرمز','الحساب','التصنيف','النوع','مدين','دائن','الرصيد',''],d.rows.map(r=>[r.code,r.name,roots[r.root],controls[r.control],money(r.debit),money(r.credit),money(r.endingMinor),btn('دفتر الحساب',()=>navigate('ledger',{account:r.code}))])),pager(d)));return;
 }
 if(ui.tab==='journals'){
  if(ui.editing)journalEditor();else if(can('journal')&&permit('journal'))root.append(btn('قيد يومية جديد',()=>{ui.editing=true;draw();},true));
  root.append(section('القيود المرحلة',table(['الرقم','التاريخ','النوع','المصدر','البيان','المدين','الدائن',''],d.rows.map(r=>[r.id,r.date,r.closing?'إقفال مالي':kinds[r.kind]??r.kind,r.source==='P'?'مستند تشغيلي':r.reversed?'معكوس':'دفتر اليومية',r.memo,money(r.debit),money(r.credit),openRecord(r)])),pager(d)));showDetail();return;
 }
 if(ui.tab==='ledger'){
  if(!d.account){root.append(section('اختيار الحساب',E('p','اختر الحساب والفترة لعرض الرصيد المكتوب من القيود.')));return;}
  const a=d.account;root.append(section(a.label,table(['افتتاحي','مدين','دائن','ختامي'],[[money(a.openingMinor),money(a.debit),money(a.credit),money(a.endingMinor)]]),table(['المرجع','التاريخ','البيان','مدين','دائن','الرصيد الجاري',''],d.rows.map(r=>[r.id,r.date,r.memo,money(r.debit),money(r.credit),money(r.balanceMinor),openRecord(r)])),pager(d)));showDetail();return;
 }
 if(ui.tab==='reports'){const title=reports[d.report],notice=E('p','تقارير دفترية داخلية من القيود الفعلية. الإفصاح النظامي والتصنيفات الضريبية النهائية تحتاج مراجعة الجهة المختصة.','field-note');let rows,headers,summary=[];
  if(d.report==='trial'){const keys=['openingDebit','openingCredit','debit','credit','endingDebit','endingCredit'];headers=['الحساب','افتتاحي مدين','افتتاحي دائن','حركة مدين','حركة دائن','ختامي مدين','ختامي دائن'];rows=[...d.rows.map(r=>[r.label,...keys.map(k=>money(r[k]))]),['الإجمالي',...keys.map(k=>money(d.totals[k]))]];}
  else if(d.report==='income'){headers=['الحساب','التصنيف','المبلغ'];rows=d.rows.map(r=>[r.label,roots[r.root],money(r.amountMinor)]);summary=[['الإيرادات',money(d.income)],['المصروفات',money(d.expenses)],['صافي الربح / الخسارة',money(d.profit)]];}
  else if(d.report==='position'){headers=['الحساب','التصنيف','الرصيد'];rows=d.rows.map(r=>[r.label,roots[r.root],money(r.amountMinor)]);summary=[['الأصول',money(d.assets)],['الالتزامات',money(d.liabilities)],['حقوق الملكية المرحلة',money(d.postedEquity)],['نتائج غير مقفلة',money(d.unclosedProfit)],['إجمالي حقوق الملكية',money(d.equity)],['فرق المعادلة',money(d.difference)]];}
  else if(d.report==='equity'){headers=['الحساب','افتتاحي (دائن موجب)','مدين','دائن','ختامي'];rows=d.rows.map(r=>[r.label,money(-r.openingMinor),money(r.debit),money(r.credit),money(-r.endingMinor)]);summary=[['افتتاحي حقوق الملكية',money(d.openingEquity)],['ختامي مرحل',money(d.closingEquity)],['نتائج غير مقفلة',money(d.unclosedProfit)],['إجمالي حقوق الملكية',money(d.totalEquity)]];}
  else if(d.report==='vat'){headers=['الحساب','مدين','دائن','الرصيد'];rows=d.rows.map(r=>[r.label,money(r.debit),money(r.credit),money(r.endingMinor)]);summary=[['المدخلات الدفترية',money(d.inputMinor)],['المخرجات الدفترية',money(d.outputMinor)],['فرق الفترة الدفتري',money(d.netMinor)]];notice.textContent='كشف حسابات ضريبة القيمة المضافة، ليس إقرارًا ضريبيًا.';}
  else{headers=['المرجع','التاريخ','النوع','البيان','الصافي',''];rows=d.movements.rows.map(r=>[r.id,r.date,kinds[r.kind]??r.kind,r.memo,money(r.netMinor),openRecord(r)]);summary=[['افتتاحي النقدية والبنوك',money(d.opening)],['المقبوضات الخارجية الصافية',money(d.receipts)],['المدفوعات الخارجية الصافية',money(d.payments)],['صافي التغير',money(d.net)],['الرصيد الختامي',money(d.closing)]];notice.textContent='كشف النقدية الفعلي، غير مصنف بعد إلى أنشطة تشغيل واستثمار وتمويل.';}
  root.append(section(title,notice,...(summary.length?[table(['البند','القيمة'],summary)]:[]),table(headers,rows),...(d.movements?[pager(d.movements)]:[])));showDetail();return;
 }
 if(ui.tab==='fiscal'){root.append(fiscalPanel());return;}
 if(ui.tab==='bank')ctx.renderBank(root,state,ui);
}
