// Unified read-only report projection. Domain models remain the only source
// of calculations, dates, permissions and accounting totals.
import {workspaceEmployeeCostReport,workspaceReportDirectory,workspaceFinancialAudit,workspaceAccountingView,workspaceBankView,workspaceSalesSource,workspaceSalesPagedSource,workspaceSalesTradeSource,workspacePaymentView,workspaceInventorySource,workspaceInventoryPagedSource,workspaceInventoryControls,workspaceProjectView,workspaceAssetView,workspaceRentalView,workspaceManufacturingView,workspaceDocumentsView,workspaceExpenseView,workspaceHRView,workspaceHRAttendanceView,workspacePayrollView,workspaceStockLedger,workspacePOSShiftReport,readWorkspaceSettings} from './workspace.mjs';
import {projectEntitledState} from './entitlement-policy.mjs';
import {projectBranchState} from './branch-scope.mjs';
import {commercialSalesPage,commercialTradePage} from './sales-query.mjs';
import {inventoryDirectory,inventoryCSV,stockLedgerCSV,renderInventoryPrint} from './inventory-view.mjs';
import {accountingTable,accountingPrint,accountingCSV,bankTable,bankPrint,bankCSV} from './accounting-print.mjs';
import {paymentTableModel,paymentPrint,paymentCSV} from './payment-print.mjs';
import {expenseTableModel,expensePrint,expenseCSV} from './expense-print.mjs';
import {projectTableModel,projectPrint,projectCSV} from './project-print.mjs';
import {assetTableModel,assetPrint,assetCSV} from './asset-print.mjs';
import {rentalTableModel,rentalPrint,rentalCSV} from './rental-print.mjs';
import {manufacturingTableModel,manufacturingPrint,manufacturingCSV} from './manufacturing-print.mjs';
import {hrTableModel,attendanceTableModel,hrDirectoryPrint,hrAttendancePrint,hrCSV,attendanceCSV} from './hr-print.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const monthOK=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const money=n=>n==null?'—':Number.isSafeInteger(n)?(n<0?'-':'')+String(Math.floor(Math.abs(n)/100))+'.'+String(Math.abs(n)%100).padStart(2,'0'):'—';
const status=v=>({Open:'مستحق',Paid:'مدفوع',Settled:'مسدد',Credit:'رصيد دائن',Posted:'مرحل',PartiallyPaid:'مدفوع جزئيًا',Reversed:'معكوس',Voided:'ملغى',Completed:'مكتمل',Pending:'معلق',Physical:'حركة مادية',Active:'نشط',Inactive:'غير نشط',Draft:'مسودة'})[v]??v;
const labels={'Sales Invoice':'فاتورة بيع','Purchase Invoice':'فاتورة شراء','Sales Return':'مرتجع بيع','Purchase Return':'مرتجع شراء','Sales Credit Note':'إشعار دائن للمبيعات','Sales Debit Note':'إشعار مدين للمبيعات','Purchase Credit Note':'إشعار دائن للمشتريات','Purchase Debit Note':'إشعار مدين للمشتريات','Delivery Note':'إذن تسليم','Delivery Return':'مرتجع تسليم','Purchase Receipt':'إذن استلام','Purchase Receipt Return':'مرتجع استلام'};
const filters={
 'financial-audit':{range:true,search:true},finance:{range:true,search:false},'account-picker':{range:true,search:true,selector:'accounts'},'bank-picker':{range:true,search:true,selector:'banks',statuses:['All','Reconciled','Partial','Unreconciled']},
 'commercial-summary':{range:true,search:true},commercial:{range:true,search:true,statuses:['All','Open','Settled','Credit','Physical']},trade:{range:true,search:true},payment:{range:true,search:true,statuses:['All','Receive','Pay','Allocation']},inventory:{search:true,selector:'warehouses'},
 project:{range:true,search:true,statuses:['All','Open','Closed']},asset:{search:true,statuses:['All','Active','Due','Complete','Disposed']},
 rental:{range:true,search:true,statuses:['All','Booked','Dispatched','Returned','Cancelled','Billed','Unbilled','Overdue']},manufacturing:{range:true,search:true,statuses:['All','Open','In Progress','Completed','Cancelled']},pos:{range:true,search:true},'pos-shifts':{range:true,search:true,selector:'terminals'},'pos-methods':{range:true,search:true,selector:'terminals'},'stock-ledger':{range:true,selector:'warehouses',stockItem:true},
 expense:{range:true,search:true},'employee-costs':{range:true,search:true},hr:{asOf:true,search:true,statuses:['All','Active','Inactive']},attendance:{month:true},payroll:{month:true,optionalMonth:true}
};
export function reportFilters(r){return {...filters[r.mode],...(['journals','budgets'].includes(r.id)?{search:true}:{}),...(r.id==='stock-entries'||r.id==='stock-counts'?{range:true}:{}),...(r.tab==='aging'?{range:false,asOf:true,statuses:['All','Open','Credit','Settled']}:{}),...(r.mode==='expense'?{statuses:r.tab==='claims'?['All','Pending','Approved','Rejected','PartiallyPaid','Paid','Voided']:['All','Posted','Reversed']}:{} )};}
function queryFor(v,r,c,dir){
 const keys=['id','from','to','query','selector','month','status','page'];ok(v&&Object.keys(v).length===keys.length+(Object.hasOwn(v,'item')?1:0)&&keys.every(k=>Object.hasOwn(v,k))&&v.id===r.id&&typeof v.query==='string'&&v.query.length<=120&&typeof v.selector==='string'&&v.selector.length<=96&&typeof v.month==='string'&&typeof v.status==='string'&&Number.isSafeInteger(v.page)&&v.page>=1&&v.page<=100000,'Invalid report query');
 ok(v.item===undefined||typeof v.item==='string'&&v.item.length<=96,'Invalid stock item');
 const f=reportFilters(r),to=v.to||c.open_to,rawFrom=v.from||c.open_from,from=!f.range&&rawFrom>to?to:rawFrom;ok(iso(from)&&iso(to)&&from<=to,'Invalid report range');
 const month=v.month||(!f.optionalMonth?to.slice(0,7):'');ok(!month||monthOK(month),'Invalid report month');
 const options=f.selector?dir[f.selector]:[],selector=v.selector||(f.selector==='accounts'||f.selector==='banks'||f.stockItem?options[0]?.code??'':'');ok(!selector||options.some(x=>x.code===selector),'Permission denied');
 ok((f.statuses??['All']).includes(v.status),'Invalid report status');
 const item=f.stockItem?(v.item||dir.stockItems[0]?.code||''):'';ok(!item||dir.stockItems.some(x=>x.code===item),'Permission denied');return {id:r.id,from,to,query:f.search?v.query.trim():'',selector,month,status:v.status,page:v.page,item};
}
const paged=(data,all,pageSize=50)=>({count:data.count??data.total??data.rows?.length??0,page:data.page??1,pages:data.pages??1});
function pageModel(m,q,all){const count=m.rows.length,pages=Math.max(1,Math.ceil(count/50)),page=Math.min(q.page,pages);return {model:{...m,rows:all?m.rows:m.rows.slice((page-1)*50,page*50)},pageInfo:{count,page,pages}};}
function csvGrid(csv){ // Exact CSV generated by the existing inventory renderer.
 const text=csv.replace(/^\ufeff/,''),grid=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=c;}else if(c==='"'&&!cell)quoted=true;else if(c===','){row.push(cell);cell='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);grid.push(row);row=[];cell='';}else cell+=c;}
 if(cell||row.length){row.push(cell);grid.push(row);}ok(!quoted&&grid.length,'Invalid native report CSV');return {headers:grid[0],rows:grid.slice(1)};
}
const scoped=(db,a,s)=>projectEntitledState(db,a,projectBranchState(db,a,s));
const csvCell=x=>{let s=String(x??'');if(/^[\s]*[=+@-]/.test(s)&&!/^[-+]?\d+(?:\.\d+)?$/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
const genericCSV=m=>'\ufeff'+[m.headers,...m.rows,...(m.summary?.length?[[],['البيان','القيمة'],...m.summary]:[]),[],[m.title,m.range??''],[m.notice??'']].map(r=>r.map(csvCell).join(',')).join('\r\n');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function genericPrint(company,m){return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>'+esc(m.title)+'</title><style>@font-face{font-family:NextAr;src:url(/NotoSansArabic-Regular.ttf)}@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:11px NextAr,Arial,sans-serif;color:#35261c}h1{font-size:20px}h2{font-size:15px}header{border-bottom:2px solid #ad895f}table{border-collapse:collapse;width:100%;table-layout:fixed}thead{display:table-header-group}th,td{border:1px solid #d9cab9;text-align:start;overflow-wrap:anywhere;padding:5px}th{background:#f1e5d5}tr{break-inside:avoid}.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.summary div{padding:6px;border:1px solid #ddcdb9}</style><header><h1>'+esc(company)+'</h1><h2>'+esc(m.title)+'</h2><p>'+esc(m.range??'')+'</p></header><p>'+esc(m.notice??'')+'</p><div class="summary">'+(m.summary??[]).map(x=>'<div>'+esc(x[0])+' · <b>'+esc(x[1])+'</b></div>').join('')+'</div><table><thead><tr>'+m.headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+m.rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></html>';}
const exactAdd=(a,b)=>{ok(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&Number.isSafeInteger(a+b),'Report amount limit');return a+b;};
function summarizeCommercial(rows,purchase,groupBy){
 const prefix=purchase?'Purchase':'Sales',map=new Map(),totals={invoices:0,debits:0,credits:0,net:0,due:0,count:0};
 for(const row of rows){
  if(![prefix+' Invoice',prefix+' Debit Note',prefix+' Credit Note',prefix+' Return'].includes(row.kind))continue;
  const key=groupBy==='day'?row.date:row.party.code,label=groupBy==='day'?row.date:row.party.code+' · '+row.party.name;
  let g=map.get(key);if(!g){g={key,label,invoices:0,debits:0,credits:0,net:0,due:0,count:0};map.set(key,g);}
  const type=row.kind===prefix+' Invoice'?'invoices':row.kind===prefix+' Debit Note'?'debits':'credits';
  for(const target of [g,totals]){target[type]=exactAdd(target[type],row.totalMinor);target.net=exactAdd(target.net,row.totalMinor);target.due=exactAdd(target.due,row.outstanding??0);target.count++;}
 }
 return {groups:[...map.values()].sort((a,b)=>a.key.localeCompare(b.key)),totals};
}
export function unifiedReport(db,a,input,mode='preview',options={}){
 const directory=workspaceReportDirectory(db,a),dir=directory.reportDirectory,c=directory.company;ok(dir&&c,'Complete company setup first');const r=dir.items.find(x=>x.id===input?.id);ok(r,'Permission denied');ok(mode==='preview'||mode==='export'&&r.canExport||mode==='print'&&r.canPrint,'Permission denied');
 const q=queryFor(input,r,c,dir),all=mode!=='preview',company=c.legal_name,range='من '+q.from+' إلى '+q.to;
 let model,info,nativeCSV,nativePrint,rowLinks=[],source={view:r.module};
 const links=(rows,fn)=>{rowLinks=rows.map(fn);},link=(view,recordId,options)=>({view,recordId,...(options?{options}:{})});
 const set=(m,d)=>{model=m;info=paged(d,all);};
 const sourceState=(x)=>scoped(db,a,x);
 const pageSize=readWorkspaceSettings(db,a).effective.pageSize;
 if(['finance','account-picker'].includes(r.mode)){
  const v={tab:r.tab??'reports',report:r.report??'trial',from:q.from,to:q.to,root:'',account:q.selector,query:q.query,cashScope:'current',page:q.page};
  const d=workspaceAccountingView(db,a,v,all,options).accounting;ok(d,'Report unavailable');const m=accountingTable(d),pg=d.data.details??d.data.movements??(d.data.pages?d.data:null);
  if(pg)set(m,pg);else{const p=pageModel(m,q,all);model=p.model;info=p.pageInfo;}
  nativeCSV=()=>accountingCSV(d);nativePrint=()=>accountingPrint(company,d);
  model.notice=r.id==='budgets'?'الأهداف تخطيطية؛ الفعلي من القيود المرحلة دون قيود الإقفال، حتى تاريخ التقرير.':'تقرير دفاتر محاسبي داخلي بالريال السعودي. لا يمثل قوائم إفصاح معتمدة أو إقرارًا ضريبيًا.';source={view:'accounting',options:v};
  const entries=r.tab==='journals'||r.tab==='ledger'?d.data.rows:r.report==='vat'?d.data.details.rows:r.report==='cash'?d.data.movements.rows:[];links(entries,x=>['P','G'].includes(x.source)&&x.id?link('accounting',x.source+':'+x.id):null);
 } else if(r.mode==='financial-audit'){
  const d=workspaceFinancialAudit(db,a,{from:q.from,to:q.to,query:q.query,page:q.page},all);
  set({title:r.title,headers:['تسلسل','وقت التسجيل (السعودية)','المستخدم','العملية','المرجع','تاريخ المستند'],rows:d.rows.map(x=>[String(x.seq),x.localTime,x.actor,x.actionLabel,x.entity,x.document_date??'—']),summary:[['الأحداث المالية المطابقة',d.count]],notice:'الفترة تخص توقيت تسجيل الحدث بالسعودية لا تاريخ القيد. هذا سجل الأحداث الثابتة؛ لا يدّعي عرض قيم قبل/بعد غير مسجلة.'},d);
  source={view:'accounting',options:{tab:'journals'}};links(d.rows,x=>x.source?link('accounting',x.source+':'+x.entity):null);
 } else if(r.mode==='bank-picker'){
  const v={account:q.selector,from:q.from,to:q.to,status:q.status,query:q.query,page:q.page,legPage:q.page};let d=workspaceBankView(db,a,v,all);const pages=Math.max(d.statements.pages,d.legs.pages),page=Math.min(q.page,pages);
  if(!all&&page!==q.page){v.page=v.legPage=page;d=workspaceBankView(db,a,v,false);}
  // Native statement and unmatched-ledger cursors are independent. Do not
  // repeat the last page of one side while the other side still has records.
  const visible=all?d:{...d,statements:{...d.statements,rows:page>d.statements.pages?[]:d.statements.rows},legs:{...d.legs,rows:page>d.legs.pages?[]:d.legs.rows}};
  model={...bankTable(visible),notice:'إجماليات الحساب والفترة قبل البحث والحالة؛ ليست تأكيدًا لرصيد كشف البنك ما لم تتوافر أرصدة مستندية.'};info={count:d.statements.count+d.legs.count,page,pages};nativeCSV=()=>bankCSV(d);nativePrint=()=>bankPrint(company,d);source={view:'accounting',options:{tab:'bank',from:q.from,to:q.to,bankQuery:v}};
  links([...visible.statements.rows,...visible.legs.rows],x=>x.leg?link('accounting',x.leg.split(':').slice(0,2).join(':')):link('accounting',null,{...source.options,bankSelected:x.id}));
 } else if(r.mode==='commercial'){
  const purchase=r.id==='purchases',v={kind:'All',status:q.status,query:q.query,from:q.from,to:q.to,page:q.page},d=(!all&&!Array.isArray(a.roleProfile?.branchCodes)?workspaceSalesPagedSource(db,a,v,purchase,pageSize):commercialSalesPage(sourceState(workspaceSalesSource(db,a,purchase,v)),v,purchase,pageSize,all)).salesPage,m=d.metrics;
  set({title:r.title,headers:['رقم المستند','النوع','التاريخ','الجهة','الإجمالي SAR','المستحق SAR','الحالة'],rows:d.rows.map(x=>[x.id,labels[x.kind]??x.kind,x.date,x.party.name,money(x.totalMinor),money(x.outstanding),status(x.status)]),summary:[['عدد الفواتير',m.invoiceCount],['إجمالي الفواتير',money(m.invoices)],['الإشعارات المدينة',money(m.debits)],['المرتجعات والدائنة',money(m.credits)],['المستحق',money(m.open)],['الأرصدة الدائنة',money(m.availableCredits)]],notice:'الإجماليات للفترة المحددة قبل تصفية البحث، والقيم من المستندات المرحلة (دون نقاط البيع).'},d);source={view:purchase?'purchases':'sales',options:{...v,party:''}};links(d.rows,x=>link(source.view,x.id));
 } else if(r.mode==='commercial-summary'){
  const purchase=r.family==='purchasing',v={kind:'All',status:'All',query:q.query,from:q.from,to:q.to,page:1};
  const scopedData=sourceState(workspaceSalesSource(db,a,purchase,v)),actual=commercialSalesPage(scopedData,v,purchase,pageSize,true).salesPage.rows,{groups,totals}=summarizeCommercial(actual,purchase,r.groupBy);
  const data={title:r.title,headers:[r.groupBy==='day'?'التاريخ':purchase?'المورد':'العميل','عدد المستندات','الفواتير SAR','الإشعارات المدينة SAR','الدائنة والمرتجعات SAR','صافي الفواتير SAR','الرصيد المتبقي SAR'],rows:groups.map(g=>[g.label,g.count,money(g.invoices),money(g.debits),money(g.credits),money(g.net),money(g.due)]),summary:[['عدد المستندات',totals.count],['الفواتير',money(totals.invoices)],['التعديلات الدائنة والمرتجعات',money(totals.credits)],['صافي الفواتير',money(totals.net)],['الرصيد المتبقي',money(totals.due)]],notice:'صافي قيمة الفواتير شامل الضريبة والتعديلات، لا يمثل إيرادًا محاسبيًا قبل الضريبة. يستبعد أذون المخزون ونقاط البيع، والرصيد كما هو مسجل حاليًا.'};
  const paginated=pageModel(data,q,all);model=paginated.model;info=paginated.pageInfo;source={view:purchase?'purchases':'sales',options:{...v,party:''}};
  const visible=all?groups:groups.slice((info.page-1)*50,info.page*50);links(visible,g=>link(purchase?'purchases':'sales',null,r.groupBy==='day'?{...v,from:g.key,to:g.key,party:''}:{...v,query:'',party:g.key}));
 } else if(r.mode==='trade'){
  const purchase=r.kind==='Purchase Order',v={kind:r.kind,query:q.query,from:q.from,to:q.to,page:q.page},d=commercialTradePage(sourceState(workspaceSalesTradeSource(db,a,r.kind,purchase)),v,purchase,pageSize,all).tradePage,m=d.metrics;
  set({title:r.title,headers:['الرقم','التاريخ','الجهة','القيمة SAR','المستند المرتبط'],rows:d.rows.map(x=>[x.id,x.date,x.party.name,money(x.calculation.totalMinor),x.linkedOrder??x.linkedInvoice??'—']),summary:[['عدد المستندات',m.count],['القيمة الإجمالية',money(m.totalMinor)],['مرتبطة أو مكتملة',m.linked],['غير مكتملة',m.unlinked]],notice:'ملخص الفترة قبل البحث. التنفيذ الجزئي وتفاصيل المستندات في الوحدة الأصلية.'},d);source={view:purchase?'purchaseOrders':r.kind==='Quotation'?'quotes':'salesOrders',options:v};links(d.rows,x=>link(source.view,x.id));
 } else if(r.mode==='payment'){
  const v={tab:r.tab,side:r.side??'All',query:q.query,party:'',from:q.from,to:q.to,asOf:q.to,page:q.page,status:q.status},d=workspacePaymentView(db,a,v,all).payments;set(paymentTableModel(d),r.tab==='aging'?d.aging:d.history);nativeCSV=()=>paymentCSV(d);nativePrint=()=>paymentPrint(company,d);source={view:'payments',options:v};links(r.tab==='aging'?d.aging.rows:d.history.rows,x=>link(r.tab==='aging'&&/(Invoice|Return|Credit Note|Debit Note)$/.test(x.kind)?x.partyKind==='Customer'?'sales':'purchases':'payments',x.id));
 } else if(r.mode==='inventory'){
  const v={tab:r.tab,query:q.query,warehouse:q.selector,status:'All',page:q.page},controls=workspaceInventoryControls(db,a),optimized=!options.legacy&&!all&&r.tab==='balances'&&!Array.isArray(a.roleProfile?.branchCodes)?workspaceInventoryPagedSource(db,a,v,controls,pageSize):null;
  let d=optimized?projectEntitledState(db,a,optimized).inventory:inventoryDirectory(sourceState(workspaceInventorySource(db,a,{tab:v.tab},{legacy:!!options.legacy})),controls,v,true,pageSize).inventory;
  if(r.tab!=='balances'){const rows=d.rows.filter(x=>x.date>=q.from&&x.date<=q.to),count=rows.length,pages=Math.max(1,Math.ceil(count/pageSize)),page=Math.min(q.page,pages);d={...d,rows:all?rows:rows.slice((page-1)*pageSize,page*pageSize),total:count,page,pages};}
  else if(!all&&!optimized){d={...d,rows:d.rows.slice((d.page-1)*pageSize,d.page*pageSize)};}
  const m=csvGrid(inventoryCSV(d));set({title:r.title,...m,summary:r.tab==='balances'?[['الأصناف المخزنية',d.metrics.stockItems],['عدد المستودعات',d.metrics.warehouses],['القيمة الحالية SAR',money(d.metrics.totalValue)]]:[],notice:r.tab==='balances'?'الأرصدة الحالية من محرك المخزون؛ الملخص للمستودع المحدد قبل البحث ولا يمثل رصيدًا بتاريخ سابق.':'الحركات ومحاضر الجرد الفعلية ضمن الفترة؛ القيم بالهللة حيث يوضح عنوان العمود.'},d);nativeCSV=()=>inventoryCSV(d);source={view:'inventory',options:v};if(r.tab!=='balances')links(m.rows,x=>link('inventory',r.tab==='counts'?'count:'+x[0]:x[0]));
 } else if(r.mode==='stock-ledger'){
  const v={item:q.item,warehouse:q.selector,from:q.from,to:q.to,...(all?{}:{page:q.page})};
  if(!v.item||!v.warehouse){set({title:r.title,headers:['التاريخ','المستند','الكمية','الرصيد'],rows:[],notice:'اختر صنفًا مخزنيًا ومستودعًا لعرض الحركة.'},{count:0,page:1,pages:1});source={view:'inventory',options:{tab:'ledger'}};}
  else {const d=workspaceStockLedger(db,a,v),m=csvGrid(stockLedgerCSV(d));set({title:r.title,...m,summary:[['الرصيد الافتتاحي (كمية)',d.opening],['الرصيد الختامي (كمية)',d.closing],...(d.costs?[['القيمة الافتتاحية SAR',money(d.openingValue)],['القيمة الختامية SAR',money(d.closingValue)]]:[])],notice:'الأرصدة التاريخية الفعلية من محرك المخزون. القيم بالهللة كما في عنوان العمود.'},d);nativeCSV=()=>stockLedgerCSV(d);nativePrint=()=>renderInventoryPrint(c,{type:'ledger',item:v.item,warehouse:v.warehouse,from:v.from,to:v.to},d,d.costs);source={view:'inventory',options:{tab:'ledger',ledgerRequest:{...v,page:q.page}}};links(d.rows,x=>x.linkedView?link(x.linkedView,x.id):x.printable?link('inventory',x.id):null);}
 } else if(r.mode==='project'){
  const v={from:q.from,to:q.to,query:q.query,status:q.status,page:q.page},d=workspaceProjectView(db,a,v,all).projects;set(projectTableModel(d),d);nativeCSV=()=>projectCSV(d,'list');nativePrint=()=>projectPrint(company,d,'list');source={view:'projects',options:v};links(d.rows,x=>link('projects',x.id));
 } else if(r.mode==='asset'){
  const v={query:q.query,status:q.status,page:q.page},d=workspaceAssetView(db,a,v,all).assets;set(assetTableModel(d),d);nativeCSV=()=>assetCSV(d,'list');nativePrint=()=>assetPrint(company,d,'list');source={view:'assets',options:v};links(d.rows,x=>link('assets',x.id));
 } else if(r.mode==='rental'){
  const v={tab:'contracts',query:q.query,status:q.status,from:q.from,to:q.to,page:q.page},d=workspaceRentalView(db,a,v,all).rental;set(rentalTableModel(d),d);nativeCSV=()=>rentalCSV(d,'list');nativePrint=()=>rentalPrint(company,d,'list');source={view:'rental',options:v};links(d.rows,x=>link('rental',x.id));
 } else if(r.mode==='manufacturing'){
  const v={tab:'orders',query:q.query,status:q.status,from:q.from,to:q.to,page:q.page},d=workspaceManufacturingView(db,a,v,all).manufacturing;set(manufacturingTableModel(d),d);nativeCSV=()=>manufacturingCSV(d,'list');nativePrint=()=>manufacturingPrint(company,d,'list');source={view:'manufacturing',options:v};links(d.rows,x=>link('manufacturing',x.id));
 } else if(r.mode==='pos-shifts'){
  const v={from:q.from,to:q.to,query:q.query,terminal:q.selector,page:q.page},d=workspacePOSShiftReport(db,a,v,all);set({title:r.title,headers:['الوردية','التاريخ','النقطة','المستخدم','الحالة','المبيعات SAR','المرتجعات SAR','الصافي SAR','المتوقع نقدًا SAR','العد الفعلي SAR','الفرق SAR','طرق الدفع (صافي البيع)'],rows:d.rows.map(x=>[x.id,x.day,x.terminal,x.operator,x.closed?'مقفلة':'مفتوحة',money(x.summary.salesMinor),money(x.summary.refundsMinor),money(x.summary.netSalesMinor),money(x.summary.expectedCashMinor),money(x.summary.countedCashMinor),money(x.summary.differenceMinor),x.summary.methods.map(m=>m.method+': '+money(m.salesMinor-m.refundsMinor)).join(' · ')]),summary:[['الورديات',d.count],['المبيعات',money(d.summary.salesMinor)],['المرتجعات',money(d.summary.refundsMinor)],['صافي المبيعات',money(d.summary.netSalesMinor)]],notice:'القيمة من مبيعات ومرتجعات الوردية فقط. حركات الصندوق وتسويات الآجل لا تضخم الإيرادات.'},d);source={view:'pos',options:{tab:'history',query:q.query}};
 } else if(r.mode==='pos-methods'){
  const v={from:q.from,to:q.to,query:q.query,terminal:q.selector,page:1},d=workspacePOSShiftReport(db,a,v,true),methods=new Map();
  for(const x of d.rows)for(const m of x.summary.methods){const g=methods.get(m.method)??{method:m.method,sales:0,refunds:0};g.sales=exactAdd(g.sales,m.salesMinor);g.refunds=exactAdd(g.refunds,m.refundsMinor);methods.set(m.method,g);}
  const rows=[...methods.values()].sort((a,b)=>a.method.localeCompare(b.method)),m={title:r.title,headers:['طريقة الدفع المسجلة','المبيعات SAR','المرتجعات SAR','الصافي SAR'],rows:rows.map(x=>[x.method,money(x.sales),money(x.refunds),money(exactAdd(x.sales,-x.refunds))]),summary:[['الورديات المصرح بها',d.count],['المبيعات',money(d.summary.salesMinor)],['المرتجعات',money(d.summary.refundsMinor)],['الصافي',money(d.summary.netSalesMinor)]],notice:'المصدر طرق الدفع من المبيعات والمرتجعات الفعلية في الورديات المصرح بها؛ لا تشمل حركات الصندوق أو دفعات سابقة كإيراد.'};
  const paginated=pageModel(m,q,all);model=paginated.model;info=paginated.pageInfo;source={view:'pos',options:{tab:'history',query:q.query}};
 } else if(r.mode==='pos'){
  const d=workspaceDocumentsView(db,a,{family:'pos',query:q.query,from:q.from,to:q.to,page:q.page},mode==='preview'?false:mode).documentRegister;
  set({title:r.title,headers:['الرقم','نوع المستند','التاريخ','المستخدم','المرجع','القيمة SAR','الحالة'],rows:d.rows.map(x=>[x.id,x.kindName,x.date,x.party,x.reference,money(x.amountMinor),x.statusName]),notice:'هذا سجل مستندات نقطة البيع، وليس إجمالي إيرادات. يشمل المستندات المصرح بها فقط.'},d);source={view:'pos',options:{tab:'history',query:q.query}};links(d.rows,x=>x.recordId?link('pos',x.recordId):null);
 } else if(r.mode==='employee-costs'){
  const d=workspaceEmployeeCostReport(db,a,{from:q.from,to:q.to,query:q.query}),rows=d.rows,amounts=rows.map(x=>exactAdd(exactAdd(x.directMinor,x.claimMinor),d.payrollVisible?x.payrollMinor:0)),total=key=>rows.reduce((n,x)=>exactAdd(n,x[key]),0);
  const m={title:r.title,headers:['رقم الموظف','الموظف','مصروفات دفعتها الشركة SAR','مطالبات معترف بها SAR',...(d.payrollVisible?['رواتب وتكاليف رب العمل SAR']:[]),'الإجمالي SAR'],rows:rows.map((x,i)=>[x.number,x.name,money(x.directMinor),money(x.claimMinor),...(d.payrollVisible?[money(x.payrollMinor)]:[]),money(amounts[i])]),summary:[['مصروفات دفعتها الشركة',money(total('directMinor'))],['مطالبات معترف بها',money(total('claimMinor'))],...(d.payrollVisible?[['رواتب وتكاليف رب العمل',money(total('payrollMinor'))]]:[]),['الإجمالي',money(amounts.reduce(exactAdd,0))]],notice:'تشمل القيود الفعلية بعد العكس للمصروفات والتعويضات والرواتب المصرح بها. سداد المطالبة لا يكرر المصروف. التكاليف غير المنسوبة مستبعدة.'};
  const page=pageModel(m,q,all);model=page.model;info=page.pageInfo;source={view:null};
 } else if(r.mode==='expense'){
  const v={tab:r.tab,query:q.query,from:q.from,to:q.to,status:q.status,page:q.page},d=workspaceExpenseView(db,a,v,all).expenses;set({...expenseTableModel(d),notice:'ملخص الفترة قبل مرشحات البحث والحالة؛ السداد ليس مصروفًا مكررًا.'},d);nativeCSV=()=>expenseCSV(d);nativePrint=()=>expensePrint(company,d);source={view:'expenses',options:v};links(d.rows,x=>link('expenses',(r.tab==='claims'?'claim:':'direct:')+x.id));
 } else if(r.mode==='hr'){
  const v={date:q.to,query:q.query,status:q.status,department:'',page:q.page,expiryPage:1},d=workspaceHRView(db,a,v,all).hr;set(hrTableModel(d),d);nativeCSV=()=>hrCSV(d);nativePrint=()=>hrDirectoryPrint(company,d);source={view:'hr',options:{...v,tab:'employees'}};links(d.rows,x=>link('hr','employee:'+x.id,{date:q.to}));
 } else if(r.mode==='attendance'){
  const v={month:q.month,employee:null,page:q.page},d=workspaceHRAttendanceView(db,a,v,all);set(attendanceTableModel(d),{...d,count:d.summary.days});nativeCSV=()=>attendanceCSV(d);nativePrint=()=>hrAttendancePrint(company,d);source={view:'hr',options:{...v,tab:'attendance'}};links(d.rows,x=>link('hr','employee:'+x.employee,{date:x.date}));
 } else if(r.mode==='payroll'){
  const v={month:q.month,page:q.page},d=workspacePayrollView(db,a,v,all).payroll;set({title:r.title,headers:['المسير','الشهر','المراجعة','الموظفون','إجمالي الرواتب SAR','الصافي SAR','المدفوع SAR','المتبقي SAR','الحالة'],rows:d.rows.map(x=>[x.id,x.month,x.revision,x.employees,money(x.totals.grossMinor),money(x.totals.netMinor),money(x.paid),money(x.remaining),x.voided?'ملغى':'معتمد']),summary:[['المسيرات الفعلية',d.summary.runs],['الصافي',money(d.summary.netMinor)],['المدفوع',money(d.summary.paidMinor)],['المتبقي',money(d.summary.remainingMinor)]],notice:'المسيرات الملغاة محفوظة في السجل ومستبعدة من الإجماليات.'},d);source={view:'payroll',options:{...v,tab:'history'}};links(d.rows,x=>link('payroll','run:'+x.id));
 }
 ok(model&&info,'Report unavailable');model={title:model.title??r.title,headers:model.headers,rows:model.rows,summary:model.summary??[],range:model.range??model.desc??(reportFilters(r).month?q.month||'جميع الأشهر':reportFilters(r).asOf?'حتى '+q.to:reportFilters(r).range?range:'الحالة الحالية'),notice:model.notice??model.note??''};
 if(mode==='export')return nativeCSV?nativeCSV():genericCSV(model);
 if(mode==='print')return nativePrint?nativePrint():genericPrint(company,model);
 return {report:r,filters:reportFilters(r),query:q,source,...info,model,rowLinks:rowLinks.length===model.rows.length?rowLinks:[]};
}
