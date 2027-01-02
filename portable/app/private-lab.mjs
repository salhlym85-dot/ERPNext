// Synthetic, labelled data only. No customer workspaces or live transmission.
// All sample records pass through the same production business engines.
import * as w from './workspace.mjs';
import {expenseTypeDirectory} from './expense-type-policy.mjs';
// Add missing dedicated sample operating accounts only inside the protected synthetic lab.
function ensureLabExpenseTypes(db,a){const categories=[['Operating','مصروفات تشغيلية تجريبية'],['Employees','مصروفات موظفين تجريبية'],['Government','رسوم حكومية تجريبية'],['Administrative','مصروفات إدارية تجريبية']];let number=5291;const rows=()=>expenseTypeDirectory(db,a);for(const [category,name] of categories){if(rows().some(r=>r.enabled&&r.category===category))continue;while(number<5399&&db.rows('SELECT 1 FROM g_account WHERE tenant=? AND code=?',a.tenant,String(number)).length)number++;if(number>=5399)break;const code=String(number++);w.createWorkspaceAccount(db,a,{code,name,root:'Expense',control:'ordinary'});w.workspaceExpenseTypeSave(db,a,{requestId:'lab-expense-type-'+code,account:code,expectedRevision:0,category,enabled:true});}return rows();}
// Depreciation starts on a month boundary no earlier than acquisition.
export function privateLabAssetStartMonth(day){return day.slice(8)==='01'?day.slice(0,7):new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),1)).toISOString().slice(0,7);}
export function seedPrivateLab(db,a,now=new Date()){
 if(a?.privateLab!==true||a.role!=='owner'||a.entitlement?.status!=='PrivateLab')throw Error('Permission denied');
 // A durable marker plus a single atomic transaction guarantees no duplicate
 // seed or overwrite, even if the first HTTP response is lost.
 db.run('CREATE TABLE IF NOT EXISTS w_private_lab_seed(tenant TEXT PRIMARY KEY,version INTEGER NOT NULL,created TEXT NOT NULL) STRICT');
 db.run("CREATE TRIGGER IF NOT EXISTS lab_seed_immutable_update BEFORE UPDATE ON w_private_lab_seed BEGIN SELECT RAISE(ABORT,'Immutable lab seed'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS lab_seed_immutable_delete BEFORE DELETE ON w_private_lab_seed BEGIN SELECT RAISE(ABORT,'Immutable lab seed'); END");
 return db.transaction(()=>{
  if(db.rows('SELECT 1 FROM w_private_lab_seed WHERE tenant=?',a.tenant).length){ensureLabExpenseTypes({...db,transaction:fn=>fn()},a);return {seeded:false};}
  if(db.rows('SELECT 1 FROM w_company WHERE tenant=?',a.tenant).length)throw Error('Invalid private lab seed: existing data');
  const tx={...db,transaction:fn=>fn()},call=(name,input)=>w[name](tx,a,input);
  const today=new Date(now.getTime()+10800000).toISOString().slice(0,10),year=today.slice(0,4),priorEnd=new Date(Date.UTC(Number(year),Number(today.slice(5,7))-1,0)).toISOString().slice(0,10),priorYear=priorEnd.slice(0,4),priorMonth=priorEnd.slice(0,7),from=priorYear+'-01-01',to=priorYear+'-12-31';
  call('saveCompany',{name:'bizmind | مختبر المالك · بيانات تجريبية',legalName:'منشأة افتراضية للاختبار فقط',vat:'',city:'الخبر',openFrom:from,openTo:to,taxRateBps:1500});
  for(const [code,name,root] of [['5201','المصروفات التشغيلية','Expense'],['2204','مطالبات الموظفين','Liability'],['2201','الرواتب المستحقة','Liability'],['1501','المعدات والأصول','Asset'],['1502','مجمع الإهلاك','Asset'],['5301','مصروف الإهلاك','Expense'],['5295','مصروف الرواتب التجريبي','Expense'],['5296','فروقات التصنيع التجريبية','Expense']])call('createWorkspaceAccount',{code,name,root,control:'ordinary'});
  const demoExpenseTypes=ensureLabExpenseTypes(tx,a),demoOperating=demoExpenseTypes.find(r=>r.category==='Operating'&&r.enabled)?.code,demoEmployee=demoExpenseTypes.find(r=>r.category==='Employees'&&r.enabled)?.code;
  call('postWorkspaceJournal',{requestId:'lab-capital',kind:'Opening Balance',date:from,memo:'رأس مال تجريبي للاختبار',original:null,lines:[{account:'1102',debit:2500000,credit:0},{account:'1105',debit:12500000,credit:0},{account:'3100',debit:0,credit:15000000}]});
  // Seed an actual completed historical payroll, with no invented future attendance.
  const employees=[];
  for(const [i,name,department,designation,baseMinor] of [[1,'موظف تجريبي – أحمد','العمليات','مشرف',420000],[2,'موظف تجريبي – سارة','المحاسبة','محاسب',550000],[3,'موظف تجريبي – خالد','المخزون','أمين مستودع',300000]]){
   const employee=call('hireWorkspaceEmployee',{requestId:'lab-hire-'+i,number:'DEMO-EMP-'+i,name,department,designation,joined:priorMonth+'-01'}).employee;
   employees.push(employee);
   call('setWorkspaceCompensation',{requestId:'lab-salary-'+i,employee,effective:priorMonth+'-01',baseMinor,allowancesMinor:0});
   call('batchWorkspaceAttendance',{entries:Array.from({length:Number(priorEnd.slice(8))},(_,j)=>({requestId:'lab-att-'+i+'-'+(j+1),employee,date:priorMonth+'-'+String(j+1).padStart(2,'0'),expectedRevision:0,status:'Present',workMinutes:480,overtimeMinutes:0,reason:''}))});
  }
  const pay=call('workspacePayrollPrepare',{requestId:'lab-payroll',month:priorMonth,expenseAccount:'5295',payableAccount:'2201',defaultOvertimeHourlyMinor:0,overrides:[]});
  call('workspacePayrollConfirm',{token:pay.token,requestId:pay.requestId});
  if(priorYear!==year)call('activateWorkspaceFiscalPeriod',{requestId:'lab-activate-year',expectedRevision:0,from:year+'-01-01',to:year+'-12-31'});
  for(const [code,kind,name] of [['DEMO-C1','Customer','عميل تجريبي – مؤسسة المقاولات'],['DEMO-C2','Customer','عميل تجريبي – شركة الخدمات'],['DEMO-WALK','Customer','عميل نقدي تجريبي'],['DEMO-S1','Supplier','مورد تجريبي – المواد الصناعية'],['DEMO-S2','Supplier','مورد تجريبي – المستلزمات']])call('saveParty',{code,kind,name,vat:'',city:'الخبر'});
  call('saveWarehouse',{code:'DEMO-AUX',name:'مستودع فرعي تجريبي',expected:null});
  for(const [code,name,stock,whole] of [['DEMO-SVC','خدمة تشغيل وصيانة',false,false],['DEMO-RENT','تأجير معدات',false,false],['DEMO-RAW','مواد خام للتصنيع',true,true],['DEMO-PART','قطع غيار صناعية',true,true],['DEMO-FG','منتج نهائي',true,true]])call('saveItem',{code,name,stock,wholeUnit:whole,warehouse:stock?'MAIN':''});
  const invoice=(requestId,kind,party,lines)=>call('issueInvoice',{requestId,kind,date:today,party,lines,discount:'0',included:false});
  const purchase=invoice('lab-purchase','Purchase Invoice','DEMO-S1',[{item:'DEMO-RAW',warehouse:'MAIN',quantity:'100',unitPrice:'20'},{item:'DEMO-PART',warehouse:'MAIN',quantity:'60',unitPrice:'35'}]);
  const sale=invoice('lab-sale','Sales Invoice','DEMO-C1',[{item:'DEMO-PART',warehouse:'MAIN',quantity:'10',unitPrice:'100'},{item:'DEMO-SVC',quantity:'4',unitPrice:'250'}]);
  invoice('lab-sale-2','Sales Invoice','DEMO-C2',[{item:'DEMO-SVC',quantity:'12',unitPrice:'300'}]);
  call('issueReceipt',{requestId:'lab-receipt',invoice:sale.id,date:today,amountMinor:50000});
  call('issueSupplierPayment',{requestId:'lab-payment',invoice:purchase.id,date:today,amountMinor:100000});
  const trade=(kind,party,id,original=null)=>call('issueTrade',{requestId:id,kind,date:today,party,lines:[{item:'DEMO-SVC',quantity:'10',unitPrice:'280'}],discount:'0',included:false,original});
  trade('Quotation','DEMO-C1','lab-quote');
  trade('Sales Order','DEMO-C2','lab-order');
  call('issueTrade',{requestId:'lab-po',kind:'Purchase Order',date:today,party:'DEMO-S2',lines:[{item:'DEMO-PART',warehouse:'MAIN',quantity:'20',unitPrice:'35'}],discount:'0',included:false,original:null});
  call('importWorkspaceBank',{requestId:'lab-bank',account:'1105',date:today,direction:'Deposit',amountMinor:50000,reference:'DEMO-BANK-01',description:'إيداع تجريبي للمطابقة'});
  call('issueWorkspaceExpense',{requestId:'lab-expense',date:today,payee:'مورد تجريبي',reference:'DEMO-EXP-01',memo:'مستلزمات مكتبية تجريبية',account:'1105',taxTreatment:'gross-no-input-vat',category:'Operating',lines:[{account:demoOperating,amountMinor:35000}]});
  call('submitWorkspaceClaim',{requestId:'lab-claim',employee:employees[0],date:today,payee:'متجر افتراضي',reference:'DEMO-CLAIM',memo:'مطالبة مصاريف تجريبية',taxTreatment:'gross-no-input-vat',lines:[{account:demoEmployee,amountMinor:8500}]});
  call('saveWorkspaceLeaveCategory',{requestId:'lab-leave-category',code:'ANNUAL',expectedRevision:0,nameAr:'الإجازة السنوية',nameEn:'Annual leave',kind:'Paid Leave',tracked:true,enabled:true});
  call('saveWorkspaceLeaveQuota',{requestId:'lab-leave-quota',employee:employees[0],category:'ANNUAL',year,expectedRevision:0,days:20,reason:'رصيد تجريبي'});
  call('submitWorkspaceLeave',{requestId:'lab-leave',employee:employees[0],category:'ANNUAL',kind:'Paid Leave',from:today,to:today,reason:'إجازة تجريبية'});
  const asset=call('registerWorkspaceAsset',{requestId:'lab-asset',number:'DEMO-AS-01',name:'معدات صناعية تجريبية',date:today,startMonth:privateLabAssetStartMonth(today),months:60,costMinor:900000,residualMinor:0,openingAccumulatedMinor:0,costAccount:'1501',accumulatedAccount:'1502',expenseAccount:'5301',source:'Paid Acquisition',paymentAccount:'1105',payee:'مورد افتراضي',reference:'DEMO-ASSET-01',taxTreatment:'gross-no-input-vat'});
  const project=call('createWorkspaceProject',{requestId:'lab-project',number:'DEMO-PJ-01',name:'مشروع صيانة وتجهيزات تجريبي',customer:'DEMO-C1',start:today,end:year+'-12-31',budgetMinor:2500000});
  const unit=call('registerWorkspaceRentalUnit',{requestId:'lab-unit',number:'DEMO-EQ-01',name:'معدة تأجير تجريبية',asset:asset.id,serviceItem:'DEMO-RENT'});
  call('bookWorkspaceRental',{requestId:'lab-rental',unit:unit.id,customer:'DEMO-C1',project:project.id,from:today,to:today,rateMinor:25000});
  const bom=call('createWorkspaceBOM',{requestId:'lab-bom',number:'DEMO-BOM-01',name:'وصفة تصنيع تجريبية',output:'DEMO-FG',batchSize:1,materials:[{item:'DEMO-RAW',quantity:2},{item:'DEMO-PART',quantity:1}]});
  const order=call('createWorkspaceWorkOrder',{requestId:'lab-mfg',bom:bom.id,quantity:4,sourceWarehouse:'MAIN',targetWarehouse:'MAIN',date:today});
  call('completeWorkspaceWorkOrder',{requestId:'lab-mfg-batch',order:order.id,date:today,quantity:2,differenceAccount:'5296'});
  const terminal=call('createWorkspacePOSTerminal',{requestId:'lab-pos',number:'DEMO-POS-01',name:'كاشير تجريبي',warehouse:'MAIN',customer:'DEMO-WALK',taxInclusive:true,operators:[a.login],methods:[{method:'CASH',kind:'Cash',account:'1102'},{method:'MADA',kind:'Electronic',account:'1105'}]});
  call('setWorkspacePOSPrice',{requestId:'lab-pos-price',terminal:terminal.id,item:'DEMO-SVC',date:today,priceMinor:11500});
  const shift=call('openWorkspacePOSShift',{requestId:'lab-pos-shift',terminal:terminal.id,date:today,openingCashMinor:0});
  for(const i of [1,2,3])call('createWorkspacePOSTable',{requestId:'lab-table-'+i,terminal:terminal.id,number:'0'+i,name:'طاولة تجريبية '+i,kitchenRequired:true});
  call('postWorkspacePOSSale',{requestId:'lab-pos-sale',shift:shift.id,customer:null,lines:[{item:'DEMO-SVC',quantity:'1'}],payments:[{method:'CASH',amountMinor:11500,tenderedMinor:11500}]});
  // Close the sample shift so a return tomorrow does not inherit an old open shift.
  call('closeWorkspacePOSShift',{requestId:'lab-pos-close',shift:shift.id,countedCashMinor:11500,reason:''});
  call('workspaceCreateConfirmation',{requestId:'lab-confirm',code:'DEMO-C1',kind:'Customer',asOf:today,attention:'محاسب تجريبي',returnTo:'test@example.invalid',language:'both'});
  call('createWorkspaceNote',{requestId:'lab-note',visibility:'Private',referenceType:'Document',referenceId:sale.id,title:'بيانات اختبار فقط',body:'هذه فاتورة اصطناعية للتجربة والترابط. جميع بيانات المختبر مستقلة عن العملاء.'});
  const state=w.workspaceState(tx,a);
  if(!state.company||!state.documents.length||state.ledger.reduce((sum,r)=>sum+r.debit-r.credit,0)!==0)throw Error('Invalid private lab accounting seed');
  db.run('INSERT INTO w_private_lab_seed VALUES(?,1,?)',a.tenant,new Date().toISOString());
  return {seeded:true};
 });
}
