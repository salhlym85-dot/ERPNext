import {mountDocumentWorkbench} from './document-workbench.mjs';
import {uiMessage,uiLabel,uiTextNode,setUiText,setUiAttribute,setUiProperty,uiOption,translate,setUiLanguage,switchLanguageNodes,markLanguageText} from './workspace-language.mjs';
const roots={Asset:'الأصول',Liability:'الالتزامات',Equity:'حقوق الملكية',Income:'الإيرادات',Expense:'المصروفات'};
const controls={ordinary:'عادي',cash:'صندوق',bank:'بنك',receivable:'ذمم العملاء',payable:'ذمم دائنة',inventory:'مخزون',tax:'ضريبة'};
const kinds={'Manual Journal':'قيد يومية','Opening Balance':'رصيد افتتاحي','Cash Transfer':'تحويل نقدي','Reversal':'قيد عكسي','Sales Invoice':'فاتورة مبيعات','Purchase Invoice':'فاتورة مشتريات','Sales Return':'مرتجع مبيعات','Purchase Return':'مرتجع مشتريات','Sales Credit Note':'إشعار دائن','Sales Debit Note':'إشعار مدين','Purchase Credit Note':'إشعار دائن مشتريات','Purchase Debit Note':'إشعار مدين مشتريات','Payment Reversal':'تصحيح سند','Payment Entry':'سند دفع','Allocated Payment':'سند مخصص','Credit Allocation':'تسوية ذمم','Credit Refund':'استرداد رصيد','Stock Entry':'حركة مخزون','Delivery Note':'إذن تسليم','Purchase Receipt':'إذن استلام'};
const reports={trial:'ميزان المراجعة',income:'قائمة الدخل',position:'المركز المالي',equity:'حركة حقوق الملكية',cash:'حركة النقدية والبنوك',vat:'كشف الضريبة'};
const classes={Current:'متداول',Noncurrent:'غير متداول',CurrentAsset:'أصول متداولة',NoncurrentAsset:'أصول غير متداولة',CurrentLiability:'التزامات متداولة',NoncurrentLiability:'التزامات غير متداولة',Equity:'حقوق الملكية',Operating:'تشغيلي',Investing:'استثماري',Financing:'تمويلي',IncomeTax:'ضريبة الدخل',Discontinued:'عمليات متوقفة',Unclassified:'يتطلب تصنيفًا',UnclassifiedAsset:'أصول تحتاج تصنيفًا',UnclassifiedLiability:'التزامات تحتاج تصنيفًا',UnclassifiedEquity:'حقوق ملكية تحتاج تصنيفًا'};
const bases={Management:'عرض إداري داخلي',IFRS18:'IFRS الكاملة (IFRS 18)', 'IFRS-SME-2025':'IFRS للمنشآت الصغيرة والمتوسطة - 2025',IAS1:'IAS 1 (الفترات السابقة)', 'IFRS-SME-2015':'IFRS للمنشآت الصغيرة والمتوسطة - 2015'};
const cashStatuses={Opening:'رصيد افتتاحي',Transfer:'تحويل داخلي',Confirmed:'مصنف',Unclassified:'بانتظار التصنيف'};
const rid=()=> 'REQ-'+crypto.randomUUID();
const minor=x=>{const s=String(x??'').trim()||'0';if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(s))throw Error('أدخل قيمة مالية صحيحة حتى منزلتين عشريتين.');const [a,b='']=s.split('.');return Number(BigInt(a)*100n+BigInt(b.padEnd(2,'0')));};
export const newAccountingUI=()=>({tab:'overview',from:null,to:null,root:'',account:'',query:'',report:'trial',cashScope:'current',page:1,detail:null,detailStack:[],showPreview:false,editing:false,budgetEditing:null,budgetDirty:false,bankDirty:false,bankSelected:null,bankQuery:null,bankTab:'statements',busy:false});
export const accountingQueryFor=(ui,company)=>({tab:ui.tab,from:ui.from??company?.open_from,to:ui.to??company?.open_to,root:ui.root,account:ui.account,query:ui.query,report:ui.report,cashScope:ui.cashScope,page:ui.page});
export function renderAccountingScreen(ctx){
 const {root,state,ui,E,add,btn,field,select,form,table,section,heading,optional,money,can,operation,api,save,draw,date,moduleAccess,pendingWrite,writeAccess,sourceAction,errors,fiscalPanel,setState}=ctx;
 const view=state.accounting;if(!view)return;
 const q=view.query,d=view.data,m=view.metrics;
 ui.from=q.from;ui.to=q.to;ui.page=d.page??d.movements?.page??d.details?.page??q.page;
 const status=x=>{setUiText(document.getElementById('status'),uiLabel(x));},error=e=>status(errors[e.message]??e.message),permit=op=>writeAccess()&&operation(op);
 async function reload(patch={}){if(ui.busy||pendingWrite())return;if(ui.bankDirty){if(!confirm(translate(uiMessage("مغادرة تخصيصات المطابقة غير المحفوظة؟"))))return;ui.bankDirty=false;ui.bankSelected=null;}if(ui.budgetDirty){if(!confirm(translate(uiMessage("مغادرة الموازنة غير المحفوظة؟"))))return;ui.budgetEditing=null;ui.budgetDirty=false;}const old={...ui};Object.assign(ui,patch);ui.busy=true;try{setState(await api('accounting-view',accountingQueryFor(ui,state.company)));ui.detail=null;ui.detailStack=[];ui.showPreview=false;draw();}catch(e){Object.assign(ui,old);error(e);}finally{ui.busy=false;}}
 function navigate(tab,patch={}){if(ui.budgetDirty&&!confirm(translate(uiMessage("مغادرة الموازنة غير المحفوظة؟"))))return;ui.budgetEditing=null;ui.budgetDirty=false;if(ui.editing&&!confirm(translate(uiMessage("هل تريد مغادرة القيد غير المحفوظ؟"))))return;void reload({tab,page:1,query:'',editing:false,...patch});}
 const tabs=[['overview','نظرة عامة'],['chart','دليل الحسابات'],['journals','القيود اليومية'],['ledger','دفتر الأستاذ'],['reports','التقارير المالية'],['budgets','الموازنات'],['presentation','سياسة العرض'],...(moduleAccess('bank')&&operation('bank-state')?[['bank','المطابقة البنكية']]:[]),...(can('profile')?[['fiscal','الفترات والإقفال']]:[])];
 if(ui.detail){showDetail();return;}
 root.append(heading(uiMessage("المحاسبة"),uiMessage("القيود الفعلية والمستندات المترابطة والأرصدة المالية")));
 const nav=E('nav',null,'sales-workflow');for(const [k,l] of tabs)nav.append(btn(uiLabel(l),()=>navigate(k),ui.tab===k));root.append(nav);
 if(ui.editing){journalEditor();return;}
 if(m){const metrics=E('section',null,'insights');for(const [l,v] of [['الأصول',money(m.assets)],['الالتزامات',money(m.liabilities)],['صافي نتيجة الفترة',money(m.profit)],['دفتر الأستاذ',m.balanced?'متوازن':'غير متوازن']])metrics.append(add(E('div'),E('span',uiLabel(l)),E('strong',uiLabel(v))));root.append(metrics);}
 const filters=E('div',null,'accounting-filters'),f=[]
 if(!['bank','fiscal'].includes(ui.tab)){
  f.push(field('from',uiMessage("من تاريخ"),q.from,'date'),field('to',uiMessage("إلى تاريخ"),q.to,'date'));
  if(ui.tab==='chart'){const type=select('root',uiMessage("التصنيف"),[['',uiMessage("جميع الحسابات")],...Object.entries(roots)],ui.root);type.querySelector('select').required=false;f.push(type);}
  if(ui.tab==='ledger'){const ac=select('account',uiMessage("الحساب"),[['',uiMessage("اختر حسابًا")],...view.accounts.map(x=>[x.code,x.code+' · '+x.name])],ui.account);ac.querySelector('select').required=false;f.push(ac);}
  if(['chart','journals','ledger','budgets'].includes(ui.tab))f.push(optional(field('query',uiMessage("بحث بالرمز أو المرجع أو البيان"),ui.query)));
  if(ui.tab==='reports'){f.push(select('report',uiMessage("التقرير"),Object.entries(reports),ui.report));if(ui.report==='cash'&&d.comparative?.hasEvidence)f.push(select('cashScope',uiMessage("حركات التصنيف"),[['current',uiMessage("الفترة الحالية")],['comparative',uiMessage("فترة المقارنة")]],d.cashScope));}
  filters.append(form(f,v=>{if(ui.editing&&!confirm(translate(uiMessage("مغادرة القيد غير المحفوظ؟"))))return;reload({...v,page:1,editing:false});},uiMessage("عرض")));root.append(filters);
 }
 const reportTabs=['chart','journals','ledger','reports','budgets'];
 if(reportTabs.includes(ui.tab)&&!(ui.tab==='ledger'&&!ui.account)){
  const actions=E('div',null,'actions accounting-register-actions');
  if(ui.tab==='journals'&&can('journal')&&permit('journal'))actions.append(btn(uiMessage('قيد يومية جديد'),()=>{ui.editing=true;draw();},true));
  if(operation('print'))actions.append(btn(uiMessage("معاينة وطباعة"),()=>window.open('/api/accounting-print?'+new URLSearchParams(accountingQueryFor(ui,state.company)),'_blank','noopener')));
  if(['owner','accountant'].includes(state.user.role)&&operation('export'))actions.append(btn(uiMessage("تصدير Excel / CSV"),async()=>{try{const r=await fetch('/api/accounting-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(accountingQueryFor(ui,state.company))});if(!r.ok)throw Error('تعذر تصدير التقرير');const u=URL.createObjectURL(await r.blob()),a=E('a');a.href=u;a.download='NEXT-accounting-'+ui.tab+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);}catch(e){error(e);}}));if(actions.childElementCount)filters.append(actions);
 }
 function pager(x){const bar=E('div',null,'pagination'),prev=btn(uiMessage("السابق"),()=>reload({page:x.page-1})),next=btn(uiMessage("التالي"),()=>reload({page:x.page+1}));prev.disabled=x.page<=1;next.disabled=x.page>=x.pages;bar.append(prev,E('span',uiMessage("{0} سجل · {1} / {2}",x.count,x.page,x.pages)),next);return bar;}
 const amountRows=(rows,cols)=>rows.map(r=>cols.map(k=>money(r[k])));
 function openRecord(r,related=false){return btn(uiMessage("فتح القيد"),async()=>{if(ui.editing){if(!confirm(translate(uiMessage("مغادرة القيد غير المحفوظ؟"))))return;ui.editing=false;}try{const detail=await api('accounting-detail',{source:r.source,id:r.id});ui.detailStack=related&&ui.detail?[...(ui.detailStack??[]),ui.detail]:[];ui.detail=detail;ui.showPreview=false;draw();window.scrollTo(0,0);}catch(e){error(e);}});}
 function showDetail(){const x=ui.detail;if(!x)return;
  const query=new URLSearchParams({source:x.source,id:x.id});
  const back=()=>{ui.detail=ui.detailStack?.pop()??null;ui.showPreview=false;draw();};
  const type=x.closing?uiMessage('إقفال مالي'):uiLabel(kinds[x.kind]??x.kind);
  const actions=[];
  const allowed=can('journal')&&permit('journal');
  const operational=x.source==='P'||x.protectedSource;
  const blocked=operational?uiMessage('تصحيح هذا القيد يتم من المستند الأصلي.'):
   x.reversedBy?uiMessage('تم عكس هذا القيد بالفعل.'):
   !x.canReverse||x.closing?uiMessage('العكس غير متاح لهذا النوع من القيود.'):
   !allowed?uiMessage('صلاحياتك الحالية لا تسمح بعكس القيد.'):null;
  const eligible=['Manual Journal','Cash Transfer'].includes(x.kind)&&!operational&&!x.closing&&allowed;
  const canCopy=eligible&&x.lines.every(l=>view.accounts?.some(a=>a.manualAllowed&&a.code===l.code));
  const draftBlocked=blocked||(!canCopy?uiMessage('لا يمكن فتح مسودة لأن بعض الحسابات غير متاحة للإدخال اليدوي.'):null);
  function finishCorrection(copy,postingDate){
   ui.detail=null;ui.detailStack=[];ui.showPreview=false;
   ui.editing=copy?{id:x.id,kind:x.kind,memo:x.memo,date:postingDate,lines:x.lines}:false;
  }
  function correction(copy){
   const note=copy?uiMessage('سيُرحّل قيد عكسي مستقل ثم تُفتح نسخة غير محفوظة للتعديل. يبقى الأصل محفوظًا، ولا تُرحّل النسخة إلا بعد اعتمادك.'):uiMessage('القيد المرحل ثابت؛ أي تصحيح يتم بقيد عكسي أو من المصدر الأصلي.');
   const initial=[date(),x.date,state.company?.open_from].filter(Boolean).sort().at(-1);
   return add(E('div'),E('p',note,'field-note'),form([
    field('date',uiMessage('تاريخ التصحيح'),initial,'date'),field('memo',uiMessage('سبب التصحيح'))
   ],v=>{
    if(!confirm(translate(copy?uiMessage('تأكيد عكس القيد وفتح نسخة غير محفوظة؟'):uiMessage('اعتماد قيد عكسي مستقل؟ سيبقى القيد الأصلي محفوظًا.'))))return;
    save('journal',{requestId:rid(),kind:'Reversal',date:v.date,memo:v.memo.trim(),lines:[],original:x.id},()=>finishCorrection(copy,v.date));
   },copy?uiMessage('عكس وفتح مسودة'):uiMessage('ترحيل قيد عكسي')));
  }
  actions.push({label:uiMessage('عكس القيد'),key:'reverse',disabled:blocked,panel:blocked?null:correction(false)},
   {label:uiMessage('إرجاع لمسودة'),key:'redraft',disabled:draftBlocked,panel:draftBlocked?null:correction(true)});
  if(x.reversedBy&&canCopy)actions.push({label:uiMessage('فتح نسخة للتعديل'),run:()=>{finishCorrection(true,x.date);draw();}});
  const origin=sourceAction?.(x);
  if(origin)actions.push({label:uiMessage('فتح المستند التشغيلي'),run:()=>origin.click(),primary:true});
  if(allowed)actions.push({label:uiMessage('قيد يومية جديد'),run:()=>navigate('journals',{editing:true})});
  if(operation('print'))actions.push(
   {label:ui.showPreview?uiMessage('إخفاء المعاينة'):uiMessage('معاينة القيد'),run:()=>{ui.showPreview=!ui.showPreview;draw();}},
   {label:uiMessage('طباعة القيد'),run:()=>window.open('/api/accounting-journal-print?'+query,'_blank','noopener')});
  const related=E('div',null,'inventory-linked-records'),source=origin;if(source)related.append(source);
  for(const [label,id] of [['القيد الأصلي',x.original],['القيد العكسي',x.reversedBy]])if(id){const b=openRecord({source:'G',id},true);setUiText(b,uiMessage('{0} · {1}',uiLabel(label),id));related.append(b);}
  if(!related.childElementCount)related.append(E('p',uiMessage("لا توجد مستندات مرتبطة متاحة لهذا القيد."),'field-note'));
  const lines=table([uiMessage('الحساب'),uiMessage('مدين'),uiMessage('دائن')],[
   ...x.lines.map(l=>[l.label,money(l.debit),money(l.credit)]),
   [uiMessage('الإجمالي'),money(x.totals.debit),money(x.totals.credit)]]);
  lines.classList.add('journal-lines');
  const rows=ui.tab==='journals'&&q.tab==='journals'?d.rows??[]:[];
  const i=rows.findIndex(r=>r.source===x.source&&r.id===x.id);
  const position=i<0?null:{position:i+1,total:rows.length,previous:rows[i-1],next:rows[i+1]};
  const page={
   register:{label:uiMessage(ui.tab==='ledger'?'دفتر الأستاذ':'القيود اليومية'),open:()=>{if(q.tab!==ui.tab){navigate(ui.tab);return;}ui.detailStack=[];back();}},
   type,actions,steps:[[uiMessage('مسودة'),false],[uiMessage('مرحل'),!x.reversedBy],...(x.reversedBy?[[uiMessage('معكوس'),true]]:[])],
   notice:draftBlocked,
   facts:[[[uiMessage('المرجع'),x.reference||x.id],[uiMessage('البيان'),x.memo||'—']],
    [[uiMessage('تاريخ القيد'),x.date],[uiMessage('المصدر'),uiMessage(x.source==='P'?'مستند تشغيلي':'قيد دفتر اليومية')]]],
   tabs:[{key:'lines',label:uiMessage('بنود القيد المحاسبي'),nodes:[lines]},
    {key:'links',label:uiMessage('المستندات والبيانات المرتبطة'),nodes:[related]}],
   history:[{action:'journal.post',actor:x.actor,created:x.created,entity:x.id}]
  };
  const {grid:layout,side:history}=mountDocumentWorkbench({root,d:{id:x.id,kind:x.kind??'',recordPosition:position},page,E,add,btn,table,money,
   back:ui.detailStack?.length?back:null,go:(_,row)=>openRecord(row).click()});
  if(operation('print')&&ui.showPreview){const side=E('aside',null,'card document-preview-card accounting-preview-card'),frame=E('iframe'),area=E('div',null,'document-preview-area'),tools=E('div',null,'document-preview-toolbar');setUiProperty(frame,"title",uiMessage("معاينة قيد {0}",x.id));frame.setAttribute('sandbox','');frame.src='/api/accounting-journal-preview?'+query;area.append(frame);let scale=1,expanded=false;const label=E('small','100%'),zoom=n=>{scale=Math.max(.75,Math.min(1.5,n));frame.style.transform='scale('+scale+')';setUiText(label,Math.round(scale*100)+'%');},expand=btn(uiMessage("توسيع"),()=>setExpanded(!expanded));function setExpanded(v){expanded=v;side.classList.toggle('preview-expanded',v);setUiText(expand,(v?uiMessage("إغلاق التوسيع"):uiMessage("توسيع")));}side.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){setExpanded(false);expand.focus();}});tools.append(btn('−',()=>zoom(scale-.25)),uiTextNode(uiLabel(label)),btn('+',()=>zoom(scale+.25)),btn(uiMessage("ملاءمة"),()=>zoom(1)),expand,btn(uiMessage("طباعة القيد"),print));side.append(add(E('div',null,'document-preview-head'),E('strong',uiMessage("معاينة القيد")),btn(uiMessage("إغلاق المعاينة"),()=>{ui.showPreview=false;draw();})),E('div',x.id,'document-preview-name'),area,tools);layout.insertBefore(side,history);history.classList.add('journal-preview-history');}
 }
 function journalEditor(){
  const draft=typeof ui.editing==='object'?ui.editing:null;
  const accounts=view.accounts.filter(x=>x.manualAllowed),panel=section(draft?uiMessage('مسودة تصحيح للقيد {0}',draft.id):uiMessage('قيد يومية جديد')),kindSelect=select('kind',uiMessage("نوع القيد"),[['Manual Journal',uiMessage("قيد يدوي")],['Opening Balance',uiMessage("أرصدة افتتاحية (مرة واحدة)")],['Cash Transfer',uiMessage("تحويل بين حسابين نقديين")]],draft?.kind??'Manual Journal'),dateField=field('date',uiMessage("تاريخ القيد"),draft?.date??date(),'date'),memo=field('memo',uiMessage("البيان"),draft?.memo??""),lines=E('div',null,'accounting-line-editor'),total=E('p','', 'field-note'),submit=btn(uiMessage("ترحيل القيد"),()=>{},true);submit.type='submit';const formEl=E('form',null,'accounting-journal-form');
  function recalc(){try{const rows=[...lines.children];let dr=0,cr=0,valid=rows.length>=2;for(const row of rows){const d=minor(row.querySelector('[name=debit]').value),c=minor(row.querySelector('[name=credit]').value);dr+=d;cr+=c;valid&&=!!row.querySelector('select').value&&((d>0)!==(c>0));}setUiText(total,uiMessage("المدين {0} · الدائن {1} · الفرق {2}",money(dr),money(cr),money(dr-cr)));submit.disabled=!valid||dr<=0||dr!==cr||pendingWrite();}catch(e){setUiText(total,e.message);submit.disabled=true;}}
  const decimal=n=>Math.floor(n/100)+'.'+String(n%100).padStart(2,'0');
  function line(item){const box=E('div',null,'accounting-line'),account=select('account',uiMessage("الحساب"),[['',uiMessage("اختر حسابًا")],...accounts.map(x=>[x.code,x.code+' · '+x.name])],item?.code??''),dr=field('debit',uiMessage("مدين"),item?decimal(item.debit):'0'),cr=field('credit',uiMessage("دائن"),item?decimal(item.credit):'0');for(const el of [dr,cr])el.querySelector('input').inputMode='decimal';box.append(account,dr,cr,btn(uiMessage("حذف"),()=>{if(lines.children.length>2){box.remove();recalc();}}));box.addEventListener('input',recalc);lines.append(box);recalc();}
  kindSelect.querySelector('select').onchange=()=>{if(kindSelect.querySelector('select').value==='Opening Balance')dateField.querySelector('input').value=state.company.open_from;};
  const more=btn(uiMessage("إضافة سطر"),()=>{if(lines.children.length<100)line();});
  if(draft){panel.append(E('p',uiMessage('تم عكس الأصل. هذه المسودة غير محفوظة وستُفقد عند المغادرة.'),'field-note'));draft.lines.forEach(line);}
  else{line();line();}
  formEl.append(add(E('div',null,'workspace-form'),kindSelect,dateField,memo),lines,more,total,submit,btn(uiMessage("إلغاء"),()=>{if(draft&&!confirm(translate(uiMessage("هل تريد مغادرة القيد غير المحفوظ؟"))))return;ui.editing=false;draw();}));formEl.onsubmit=e=>{e.preventDefault();try{const rows=[...lines.children].map(row=>({account:row.querySelector('select').value,debit:minor(row.querySelector('[name=debit]').value),credit:minor(row.querySelector('[name=credit]').value)}));if(!confirm(translate(uiMessage("اعتماد القيد وترحيله؟"))))return;save('journal',{requestId:rid(),kind:kindSelect.querySelector('select').value,date:dateField.querySelector('input').value,memo:memo.querySelector('input').value.trim(),lines:rows,original:null},()=>{ui.editing=false;});}catch(e){error(e);}};panel.append(formEl);root.append(panel);
 }
 if(ui.tab==='overview'){
  root.append(section(uiMessage("الملخص الدفتري"),table([uiMessage("افتتاحي مدين"),uiMessage("افتتاحي دائن"),uiMessage("حركة مدين"),uiMessage("حركة دائن"),uiMessage("ختامي مدين"),uiMessage("ختامي دائن")],[[...['openingDebit','openingCredit','debit','credit','endingDebit','endingCredit'].map(k=>money(m[k]))]]),E('p',uiMessage("النطاق {0} إلى {1}",q.from,q.to))),section(uiMessage("آخر القيود في الفترة"),table([uiMessage("الرقم"),uiMessage("التاريخ"),uiMessage("النوع"),uiMessage("البيان"),uiMessage("مدين"),uiMessage("دائن"),''],d.recent.map(r=>[r.id,r.date,(r.closing?uiMessage("إقفال مالي"):(uiLabel(kinds[r.kind])??r.kind)),r.memo,money(r.debit),money(r.credit),openRecord(r)]))));
  if(can('journal')&&permit('journal'))root.append(section(uiMessage("عمليات سريعة"),btn(uiMessage("قيد يومية جديد"),()=>navigate('journals',{editing:true}),true),btn(uiMessage("ميزان المراجعة"),()=>navigate('reports',{report:'trial'})),btn(uiMessage("دليل الحسابات"),()=>navigate('chart'))));showDetail();return;
 }
 function hierarchy(){
  const tree=view.tree??{groups:[],assignments:[]},current=tree.groups.filter(g=>g.active===1),assignments=new Map(tree.assignments.map(x=>[x.account,x])),box=section(uiMessage("شجرة الحسابات"));
  const names=new Map(current.map(g=>[g.group_id,g.name])),accountByCode=new Map(view.accounts.map(a=>[a.code,a]));
  function branch(parent,rootType){const container=E('div',null,'account-tree-level');for(const g of current.filter(x=>x.parent===parent&&x.root===rootType)){const node=E('details',null,'account-tree-node'),owned=view.accounts.filter(a=>assignments.get(a.code)?.group_id===g.group_id);node.append(E('summary',uiMessage("{0} · {1} حساب مباشر",g.name,owned.length)),branch(g.group_id,rootType));for(const a of owned)node.append(btn(a.code+' · '+a.name,()=>navigate('ledger',{account:a.code})));container.append(node);}return container;}
  const grid=E('div',null,'account-tree-grid');for(const [k,label] of Object.entries(roots)){const accounts=view.accounts.filter(a=>a.root===k),unassigned=accounts.filter(a=>!assignments.get(a.code)?.group_id),rootNode=E('details',null,'account-tree-root');rootNode.append(E('summary',uiMessage('{0} · {1}',uiLabel(label),accounts.length)),branch(null,k));if(unassigned.length){const group=E('details',null,'account-tree-node');group.append(E('summary',uiMessage("حسابات دون مجموعة · {0}",unassigned.length)));for(const a of unassigned)group.append(btn(a.code+' · '+a.name,()=>navigate('ledger',{account:a.code})));rootNode.append(group);}grid.append(rootNode);}box.append(grid);
  if(can('chartAdmin')&&permit('account')){
   const groupSelect=select('group',uiMessage("إنشاء أو تعديل"),[['',uiMessage("مجموعة جديدة")],...tree.groups.map(g=>[g.group_id,g.name+' · '+roots[g.root]+(g.active?'':' (موقوفة)')])],'');groupSelect.querySelector('select').required=false;
   const rootSelect=select('root',uiMessage("التصنيف"),Object.entries(roots)),parentSelect=select('parent',uiMessage("المجموعة الأم"),[['',uiMessage("دون مجموعة أم")]]),name=field('name',uiMessage("اسم المجموعة")),active=select('active',uiMessage("الحالة"),[['true',uiMessage("نشطة")],['false',uiMessage("موقوفة")]]);parentSelect.querySelector('select').required=false;
   const refreshParents=()=>{const sel=parentSelect.querySelector('select'),rootType=rootSelect.querySelector('select').value,group=groupSelect.querySelector('select').value,old=sel.value;sel.replaceChildren();for(const [v,l] of [['',uiMessage('دون مجموعة أم')],...current.filter(g=>g.root===rootType&&g.group_id!==group).map(g=>[g.group_id,g.name])]){const o=E('option',l);o.value=v;sel.append(o);}sel.value=old;};
   rootSelect.querySelector('select').onchange=refreshParents;groupSelect.querySelector('select').onchange=()=>{const g=tree.groups.find(x=>x.group_id===groupSelect.querySelector('select').value);rootSelect.querySelector('select').disabled=!!g;if(g){rootSelect.querySelector('select').value=g.root;name.querySelector('input').value=g.name;active.querySelector('select').value=g.active?'true':'false';}else{name.querySelector('input').value='';active.querySelector('select').value='true';}refreshParents();parentSelect.querySelector('select').value=g?.parent??'';};refreshParents();
   box.append(form([groupSelect,rootSelect,parentSelect,name,active],v=>{const g=tree.groups.find(x=>x.group_id===v.group);save('account-group',{requestId:rid(),group:g?.group_id??null,expectedRevision:g?.revision??0,root:g?.root??v.root,parent:v.parent||null,name:v.name.trim(),active:v.active==='true'});},uiMessage("حفظ المجموعة")));
   const account=select('account',uiMessage("الحساب"),view.accounts.map(a=>[a.code,a.code+' · '+a.name])),target=select('target',uiMessage("المجموعة"),[['',uiMessage("بدون مجموعة")]]);target.querySelector('select').required=false;
   function assignChoices(){const code=account.querySelector('select').value,a=accountByCode.get(code),s=target.querySelector('select');s.replaceChildren();for(const [v,l] of [['',uiMessage('بدون مجموعة')],...current.filter(g=>g.root===a?.root).map(g=>[g.group_id,g.name])]){const o=E('option',l);o.value=v;s.append(o);}s.value=assignments.get(code)?.group_id??'';}account.querySelector('select').onchange=assignChoices;assignChoices();
   box.append(form([account,target],v=>save('account-assign',{requestId:rid(),account:v.account,group:v.target||null,expectedRevision:assignments.get(v.account)?.revision??0}),uiMessage("ربط الحساب بالمجموعة")));
  }root.append(box);
 }
 if(ui.tab==='chart'){
  hierarchy();if(can('chartAdmin')&&permit('account'))root.append(section(uiMessage("إضافة حساب"),form([field('code',uiMessage("رمز الحساب")),field('name',uiMessage("اسم الحساب")),select('root',uiMessage("التصنيف"),Object.entries(roots)),select('control',uiMessage("النوع"),[['ordinary',uiMessage("عادي")],['cash',uiMessage("صندوق")],['bank',uiMessage("بنك")]])],v=>save('account',{...v,code:v.code.trim(),name:v.name.trim()}),uiMessage("إضافة حساب"))));
  root.append(section(uiMessage("دليل الحسابات حسب التصنيف"),table([uiMessage("الرمز"),uiMessage("الحساب"),uiMessage("التصنيف"),uiMessage("المجموعة"),uiMessage("النوع"),uiMessage("مدين"),uiMessage("دائن"),uiMessage("الرصيد"),''],d.rows.map(r=>[r.code,r.name,uiLabel(roots[r.root]),view.tree?.groups.find(g=>g.group_id===view.tree.assignments.find(x=>x.account===r.code)?.group_id)?.name??'—',uiLabel(controls[r.control]),money(r.debit),money(r.credit),money(r.endingMinor),btn('دفتر الحساب',()=>navigate('ledger',{account:r.code}))])),pager(d)));return;
 }
 if(ui.tab==='journals'){
  root.append(section(uiMessage("القيود المرحلة"),table([uiMessage("الرقم"),uiMessage("التاريخ"),uiMessage("النوع"),uiMessage("المصدر"),uiMessage("البيان"),uiMessage("المدين"),uiMessage("الدائن"),''],d.rows.map(r=>[r.id,r.date,(r.closing?uiMessage("إقفال مالي"):(uiLabel(kinds[r.kind])??r.kind)),(r.source==='P'?uiMessage("مستند تشغيلي"):(r.reversed?uiMessage("معكوس"):uiMessage("دفتر اليومية"))),r.memo,money(r.debit),money(r.credit),openRecord(r)])),pager(d)));showDetail();return;
 }
 if(ui.tab==='ledger'){
  if(!d.account){root.append(section(uiMessage("اختيار الحساب"),E('p',uiMessage("اختر الحساب والفترة لعرض الرصيد المكتوب من القيود."))));return;}
  const a=d.account;root.append(section(a.label,table([uiMessage("افتتاحي"),uiMessage("مدين"),uiMessage("دائن"),uiMessage("ختامي")],[[money(a.openingMinor),money(a.debit),money(a.credit),money(a.endingMinor)]]),table([uiMessage("المرجع"),uiMessage("التاريخ"),uiMessage("البيان"),uiMessage("مدين"),uiMessage("دائن"),uiMessage("الرصيد الجاري"),''],d.rows.map(r=>[r.id,r.date,r.memo,money(r.debit),money(r.credit),money(r.balanceMinor),openRecord(r)])),pager(d)));showDetail();return;
 }
 function reportPolicy(){
  const p=d.policy,editable=can('chartAdmin')&&permit('account'),box=section(uiMessage("أساس العرض المالي للفترة"),E('p',uiMessage("يحدد المسؤول إطار العرض والفترة المقارنة صراحةً. التصنيفات توثيق للعرض ولا تعدّل دفتر الأستاذ أو تؤكد الامتثال. المقارنة تعيد العرض وفق التصنيف المختار دون تغيير القيود."),'field-note'));
  box.append(E('p',(p?uiMessage("{0} · مراجعة {1} · {2}",uiLabel(bases[p.basis]),p.revision,(p.compareFrom?p.compareFrom+' / '+p.compareTo:uiMessage("دون مقارنة محددة"))):uiMessage("لا توجد سياسة عرض محفوظة لهذه الفترة."))));
  if(editable)box.append(form([select('basis',uiMessage("الإطار"),Object.entries(bases),p?.basis??'Management'),optional(field('compareFrom',uiMessage("بداية فترة المقارنة"),p?.compareFrom??'','date')),optional(field('compareTo',uiMessage("نهاية فترة المقارنة"),p?.compareTo??'','date')),optional(field('note',uiMessage("ملاحظة / مرجع القرار"),p?.note??''))],v=>save('account-reporting',{requestId:rid(),kind:'Policy',from:q.from,to:q.to,expectedRevision:p?.revision??0,basis:v.basis,compareFrom:v.compareFrom||null,compareTo:v.compareTo||null,note:v.note.trim()}),uiMessage("حفظ سياسة العرض")));
  root.append(box);if(!p)return;
  const map=new Map(d.mappings.map(x=>[x.account,x])),accounts=view.accounts,items=accounts.map(x=>[x.code,x.code+' · '+x.name]);
  const mappings=section(uiMessage("تصنيف حسابات التقارير"),table([uiMessage("الحساب"),uiMessage("جذر الحساب"),uiMessage("تصنيف العرض"),uiMessage("المراجعة")],accounts.map(x=>[x.code+' · '+x.name,uiLabel(roots[x.root]),(uiLabel(classes[map.get(x.code)?.classification])??uiMessage("يتطلب تصنيفًا")),map.get(x.code)?.revision??'—'])));
  if(editable&&accounts.length){const ac=select('account',uiMessage("الحساب"),items),cl=select('classification',uiMessage("تصنيف العرض"),[['Unclassified',uiLabel(classes.Unclassified)]]),note=optional(field('note',uiMessage("مرجع التصنيف")));
   const choices=()=>{const a=accounts.find(x=>x.code===ac.querySelector('select').value),el=cl.querySelector('select'),list=a.root==='Asset'||a.root==='Liability'?['Current','Noncurrent']:a.root==='Equity'?['Equity']:['Operating','Investing','Financing','IncomeTax','Discontinued'];el.replaceChildren();for(const cat of ['Unclassified',...list]){const o=E('option',uiLabel(classes[cat]));o.value=cat;el.append(o);}el.value=map.get(a.code)?.classification??'Unclassified';note.querySelector('input').value=map.get(a.code)?.note??'';};ac.querySelector('select').onchange=choices;choices();
   mappings.prepend(form([ac,cl,note],v=>save('account-reporting',{requestId:rid(),kind:'Mapping',from:q.from,to:q.to,expectedRevision:map.get(v.account)?.revision??0,account:v.account,classification:v.classification,note:v.note.trim()}),uiMessage("حفظ تصنيف الحساب")));
  }root.append(mappings);
 }
 function classifyMovement(r){
  const old=r.classification,sectionEl=section(uiMessage("تصنيف الحركة · {0}",r.id),E('p',uiMessage("مدين النقدية: {0} · دائن النقدية: {1} · الصافي: {2}",money(r.cashDebit),money(r.cashCredit),money(r.netMinor))),E('p',uiMessage("قسّم المقبوضات والمدفوعات حسب النشاط. التحويل الداخلي يحسم بالتساوي من الطرفين. يلزم تطابق الإجماليات مع القيد، ولا يغير التصنيف القيد."),'field-note'));
  const amount=n=>((n??0)/100).toFixed(2),cats=['Operating','Investing','Financing'],fields=[];for(const k of cats){const row=old?.splits.find(s=>s.category===k);fields.push(field(k+'R',uiMessage("مقبوضات {0}",uiLabel(classes[k])),amount(row?.receipts)),field(k+'P',uiMessage("مدفوعات {0}",uiLabel(classes[k])),amount(row?.payments)));}
  fields.push(field('transfer',uiMessage("تحويل داخلي (كل طرف)"),amount(old?.internalTransfer)),field('note',uiMessage("سبب / مرجع التصنيف"),old?.note??''));
  sectionEl.append(form(fields,v=>{try{const splits=cats.map(category=>({category,receipts:minor(v[category+'R']),payments:minor(v[category+'P'])})).filter(x=>x.receipts||x.payments);save('account-reporting',{requestId:rid(),kind:'Cash',from:q.from,to:q.to,expectedRevision:old?.revision??0,source:r.source,id:r.id,splits,internalTransfer:minor(v.transfer),note:v.note.trim()});}catch(e){error(e);}},uiMessage("تأكيد تصنيف الحركة")),btn(uiMessage("إغلاق"),()=>sectionEl.remove()));root.append(sectionEl);
 }
 function presented(d,mode){
  if(!d.classified)return;const c=d.classified,hasPrior=d.comparative?.hasEvidence,box=section(uiMessage("العرض المصنف"),E('p',(d.presentationPolicy?bases[d.presentationPolicy.basis]+' · '+(d.comparative?d.comparative.from+' / '+d.comparative.to+(hasPrior?'':' (لا توجد قيود مقارنة)'):'دون فترة مقارنة'):uiMessage("لا توجد سياسة عرض محفوظة؛ جميع التصنيفات غير المؤكدة تبقى للمراجعة.")),'field-note'));
  const rows=c.groups.map(x=>[classes[x.category]??x.category,money(x.amountMinor),money(x.comparativeMinor)]);
  if(mode==='position')rows.push(['نتائج غير مقفلة (ضمن حقوق الملكية)',money(d.unclosedProfit),money(d.comparativeMetrics?.unclosedProfit??null)]);
  if(mode==='income'&&d.presentationPolicy?.basis==='IFRS18'&&!c.unclassified.length){const a=c.groups.find(x=>x.category==='Operating'),b=c.groups.find(x=>x.category==='Investing');rows.push(['النتيجة التشغيلية',money(a.amountMinor),money(a.comparativeMinor)],['النتيجة قبل التمويل وضريبة الدخل (عرض إداري)',money(a.amountMinor+b.amountMinor),money(hasPrior?a.comparativeMinor+b.comparativeMinor:null)]);}
  box.append(table([uiMessage("البند"),uiMessage("الفترة الحالية"),uiMessage("المقارنة")],rows),table([uiMessage("الحساب"),uiMessage("تصنيف العرض"),uiMessage("الفترة الحالية"),uiMessage("المقارنة")],c.rows.map(x=>[x.label,(uiLabel(classes[x.category])??x.category),money(x.amountMinor),money(x.comparativeMinor)])));
  if(c.unclassified.length)box.append(E('p',uiMessage("حسابات ذات أرصدة أو حركة تحتاج مراجعة: {0}",c.unclassified.join('، ')),'field-note'));
  box.append(btn(uiMessage("إدارة سياسة العرض"),()=>navigate('presentation')));root.append(box);
 }
 if(ui.tab==='budgets'){
  const formFields=(r=null)=>[select('account',uiMessage("الحساب"),view.accounts.filter(a=>a.active&&['Income','Expense'].includes(a.root)).map(a=>[a.code,a.code+' · '+a.name]),r?.account),field('from',uiMessage("بداية الموازنة"),r?.from??q.from,'date'),field('to',uiMessage("نهاية الموازنة"),r?.to??q.to,'date'),field('target',uiMessage("المبلغ المستهدف بالريال"),r?(r.targetMinor/100).toFixed(2):''),select('active',uiMessage("الحالة"),[['true',uiMessage("نشطة")],['false',uiMessage("موقوفة")]],r?.active===false?'false':'true'),optional(field('note',uiMessage("ملاحظة"),r?.note??''))];
  const op=E('div',null,'actions'),editor=E('div',null,'budget-editor');
  const edit=r=>{const fields=formFields(r);if(r)for(const name of ['account','from','to'])fields.find(x=>x.querySelector('[name='+name+']'))?.querySelector('[name='+name+']')?.setAttribute('readonly','');const budgetForm=form(fields,v=>{try{save('financial-budget',{requestId:rid(),budget:r?.id??null,expectedRevision:r?.revision??0,account:r?.account??v.account,from:r?.from??v.from,to:r?.to??v.to,targetMinor:minor(v.target),active:v.active==='true',note:(v.note??'').trim()},()=>{ui.budgetEditing=null;ui.budgetDirty=false;});}catch(e){error(e);}},(r?uiMessage("حفظ المراجعة"):uiMessage("إنشاء الموازنة")));budgetForm.addEventListener('input',()=>{ui.budgetDirty=true;});budgetForm.addEventListener('change',()=>{ui.budgetDirty=true;});if(r){budgetForm.elements.account.disabled=true;budgetForm.elements.from.disabled=true;budgetForm.elements.to.disabled=true;}editor.replaceChildren(section((r?uiMessage("تعديل الموازنة · {0}",r.id):uiMessage("موازنة مالية جديدة")),budgetForm,btn(uiMessage("إلغاء"),()=>{if(ui.budgetDirty&&!confirm(translate(uiMessage("إلغاء التعديلات غير المحفوظة؟"))))return;ui.budgetEditing=null;ui.budgetDirty=false;editor.replaceChildren();})));};
  if(d.canEdit&&permit('journal'))op.append(btn(uiMessage("موازنة جديدة"),()=>{ui.budgetEditing='new';edit(null);},true));root.append(op,editor);
  const rows=d.rows.map(r=>[r.id,r.label,roots[r.root],r.from,r.to,r.asOf,money(r.targetMinor),money(r.actualMinor),money(r.remainingMinor),E('span',(r.active?uiMessage("نشطة"):uiMessage("موقوفة")),'pill'),d.canEdit&&permit('journal')?btn(uiMessage("تعديل"),()=>{ui.budgetEditing=r.id;edit(r);}):'—']);
  root.append(section(uiMessage("الموازنات المالية"),E('p',uiMessage("المستهدف مستقل عن القيود. الفعلي من القيود المرحلة حتى التاريخ المحدد، ولا تشمل النتيجة قيود الإقفال. الفرق للمصروفات هو المتاح؛ وللإيرادات هو المطلوب لاستكمال المستهدف."),'field-note'),table([uiMessage("الموازنة"),uiMessage("الحساب"),uiMessage("النوع"),uiMessage("من"),uiMessage("إلى"),uiMessage("فعلي حتى"),uiMessage("المستهدف"),uiMessage("الفعلي"),uiMessage("الفرق"),uiMessage("الحالة"),''],rows),pager(d)));
  if(ui.budgetEditing==='new')edit(null);else if(ui.budgetEditing){const r=d.rows.find(x=>x.id===ui.budgetEditing);if(r)edit(r);}
  return;
 }
 if(ui.tab==='presentation'){reportPolicy();return;}
 if(ui.tab==='reports'){const title=reports[d.report],notice=E('p',uiMessage("تقارير دفترية داخلية من القيود الفعلية. الإفصاح النظامي والتصنيفات الضريبية النهائية تحتاج مراجعة الجهة المختصة."),'field-note');let rows,headers,summary=[];
  if(d.report==='trial'){const keys=['openingDebit','openingCredit','debit','credit','endingDebit','endingCredit'];headers=['الحساب','افتتاحي مدين','افتتاحي دائن','حركة مدين','حركة دائن','ختامي مدين','ختامي دائن'];rows=[...d.rows.map(r=>[r.label,...keys.map(k=>money(r[k]))]),['الإجمالي',...keys.map(k=>money(d.totals[k]))]];}
  else if(d.report==='income'){headers=['الحساب','التصنيف','المبلغ'];rows=d.rows.map(r=>[r.label,roots[r.root],money(r.amountMinor)]);summary=[['الإيرادات',money(d.income)],['المصروفات',money(d.expenses)],['صافي الربح / الخسارة',money(d.profit)]];}
  else if(d.report==='position'){headers=['الحساب','التصنيف','الرصيد'];rows=d.rows.map(r=>[r.label,roots[r.root],money(r.amountMinor)]);summary=[['الأصول',money(d.assets)],['الالتزامات',money(d.liabilities)],['حقوق الملكية المرحلة',money(d.postedEquity)],['نتائج غير مقفلة',money(d.unclosedProfit)],['إجمالي حقوق الملكية',money(d.equity)],['فرق المعادلة',money(d.difference)]];}
  else if(d.report==='equity'){headers=['الحساب','افتتاحي (دائن موجب)','مدين','دائن','ختامي'];rows=d.rows.map(r=>[r.label,money(-r.openingMinor),money(r.debit),money(r.credit),money(-r.endingMinor)]);summary=[['افتتاحي حقوق الملكية المرحلة',money(d.openingEquity)],['نتائج افتتاحية غير مقفلة',money(d.openingUnclosed)],['إجمالي افتتاحي الحقوق',money(d.openingTotal)],['حركة الحقوق المرحلة',money(d.directEquityMovement)],['تغير النتائج غير المقفلة',money(d.unclosedMovement)],['صافي حركة الحقوق',money(d.totalMovement)],['ختامي مرحل',money(d.closingEquity)],['نتائج غير مقفلة',money(d.unclosedProfit)],['إجمالي حقوق الملكية',money(d.totalEquity)]];}
  else if(d.report==='vat'){headers=['الحساب','مدين','دائن','الرصيد'];rows=d.rows.map(r=>[r.label,money(r.debit),money(r.credit),money(r.endingMinor)]);summary=[['المدخلات الدفترية',money(d.inputMinor)],['المخرجات الدفترية',money(d.outputMinor)],['فرق الفترة الدفتري',money(d.netMinor)]];setUiText(notice,uiMessage("كشف حسابات ضريبة القيمة المضافة، ليس إقرارًا ضريبيًا."));}
  else{headers=['المرجع','التاريخ','النوع','البيان','الصافي','الحالة',''];rows=d.movements.rows.map(r=>[r.id,r.date,kinds[r.kind]??r.kind,r.memo,money(r.netMinor),cashStatuses[r.status]??r.status,add(E('div',null,'actions'),openRecord(r),...(d.presentationPolicy&&can('chartAdmin')&&permit('account')&&!['Opening','Transfer'].includes(r.status)?[btn(uiMessage("تصنيف"),()=>classifyMovement(r))]:[]))]);summary=[['افتتاحي النقدية والبنوك',money(d.opening)],['الحركة المدينة الصافية (تشمل الافتتاحي)',money(d.receipts)],['الحركة الدائنة الصافية',money(d.payments)],['صافي التغير',money(d.net)],['الرصيد الختامي',money(d.closing)]];setUiText(notice,uiMessage("التصنيفات المعتمدة داخليًا من القيود، وليست إفصاحًا ماليًا نظاميًا مكتملًا."));}
  root.append(section(uiLabel(title),notice,...(summary.length?[table([uiMessage("البند"),uiMessage("القيمة")],summary)]:[]),table(headers,rows),...(d.movements?[pager(d.movements)]:[])));
  if(d.report==='income'||d.report==='position')presented(d,d.report);
  if(d.report==='equity'&&d.comparative)root.append(section(uiMessage("حقوق الملكية المقارنة"),E('p',d.comparative.from+' / '+d.comparative.to),table([uiMessage("الحساب"),uiMessage("ختامي الفترة"),uiMessage("ختامي المقارنة")],d.rows.map(r=>[r.label,money(-r.endingMinor),money(r.comparativeMinor)]))));
  if(d.report==='vat')root.append(section(uiMessage("مصادر حركة الضريبة الدفترية"),table([uiMessage("المرجع"),uiMessage("التاريخ"),uiMessage("النوع"),uiMessage("صافي المستند"),uiMessage("ضريبة المستند"),uiMessage("إجمالي المستند"),uiMessage("مدخلات (صافي)"),uiMessage("مخرجات (صافي)"),''],d.details.rows.map(r=>[r.id,r.date,(uiLabel(kinds[r.kind])??r.kind),money(r.documentNetMinor),money(r.documentTaxMinor),money(r.documentTotalMinor),money(r.inputMinor),money(r.outputMinor),openRecord(r)])),E('p',uiMessage("فروقات مبلغ ضريبة المستند عن القيود: {0}",d.sourceDifferences),'field-note'),pager(d.details),E('p',uiMessage("مجموع مصادر القيود مطابق لحسابات الضريبة؛ لا يحدد الاستحقاق النظامي أو الخصم المسموح تلقائيًا."),'field-note')));
  if(d.report==='cash'){const box=section(uiMessage("تصنيف التدفقات النقدية"),table([uiMessage("النشاط"),uiMessage("المقبوضات"),uiMessage("المدفوعات"),uiMessage("الصافي"),uiMessage("المقارنة (صافي)")],d.categories.map(x=>[uiLabel(classes[x.category]),money(x.receipts),money(x.payments),money(x.netMinor),money(d.priorCash?.categories.find(y=>y.category===x.category)?.netMinor??null)])),table([uiMessage("البند"),uiMessage("المبلغ")],[[uiMessage("تسويات الرصيد الافتتاحي"),money(d.openingAdjustment)],[uiMessage("التحويلات الداخلية (كل طرف)"),money(d.transfers)],[uiMessage("مقبوضات غير مصنفة"),money(d.unclassifiedReceipts)],[uiMessage("مدفوعات غير مصنفة"),money(d.unclassifiedPayments)],[uiMessage("عدد الحركات غير المصنفة"),d.unclassifiedCount],[uiMessage("صافي حركة النقدية (متطابق)"),money(d.netMinor)],...(d.priorCash?[['تغير المقارنة',money(d.priorCash.net)],['افتتاحي ضمن حركة المقارنة',money(d.priorCash.openingAdjustment)],['مقبوضات مقارنة غير مصنفة',money(d.priorCash.unclassifiedReceipts)],['مدفوعات مقارنة غير مصنفة',money(d.priorCash.unclassifiedPayments)],['حركات مقارنة غير مصنفة',d.priorCash.unclassifiedCount]]:[])]),btn(uiMessage("إدارة سياسة العرض"),()=>navigate('presentation')));root.append(box);}
  showDetail();return;
 }
 if(ui.tab==='fiscal'){root.append(fiscalPanel());return;}
 if(ui.tab==='bank')ctx.renderBank(root,state,ui);
}
