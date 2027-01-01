// Isolated Miniflare entry only. The deployed bundle never imports this file.
// Seed through the test runner's DO binding, not through a public HTTP route.
import {WorkspaceDirectory as Directory,OperationalWorkspace as Workspace} from '../../app/worker.mjs';
import {registerWorkspace,initializeDirectoryProtection,provisionOwner,signInWorkspace} from '../../app/directory.mjs';
import {savePlatformPlan,savePlatformSubscription} from '../../app/entitlement-engine.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueSupplierPayment,workspaceSalesSource,workspaceInventorySource,workspaceInventoryControls,workspacePOSViewSource,workspaceAccountingView,workspaceAccountingDetail,workspaceContactSource,workspacePayrollDetail,workspacePayrollBalances} from '../../app/workspace.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {commercialSalesPage} from '../../app/sales-query.mjs';
import {inventoryDirectory,inventoryView} from '../../app/inventory-view.mjs';
import {paymentVisibility} from '../../app/payment-view.mjs';
export {default,DemoGate,DemoSession} from '../../app/worker.mjs';
export class WorkspaceDirectory extends Directory {
 async fetch(r){
  if(r.url==='https://fixture/legacy-approved'){
   const db=durableStore(this.ctx.storage),owner=await provisionOwner(db,await r.json()),actor={role:'developer',login:'platform-developer'},cfg={developer:true},today=new Date(Date.now()+10800000).toISOString().slice(0,10);
   savePlatformPlan(db,actor,cfg,{requestId:'preupgrade-plan',code:'LEGACY',expectedRevision:0,nameAr:'عميل سابق',nameEn:'Existing customer',modules:['sales','accounting','purchasing','inventory'],annualPriceMinor:0,maxUsers:3,maxBranches:1,enabled:true});
   savePlatformSubscription(db,actor,cfg,{requestId:'preupgrade-subscription',tenant:owner.tenant,expectedRevision:0,plan:'LEGACY',planRevision:1,starts:today,ends:today,status:'Active',reason:'Pre-upgrade fixture'});
   const signed=await signInWorkspace(db,{login:owner.login,key:owner.key},Date.now(),true);
   return Response.json({...owner},{headers:{'Set-Cookie':'__Host-next-workspace='+signed.session+'; Secure; HttpOnly; Path=/'}});
  }
  if(!['https://fixture/seed','https://fixture/legacy-seed'].includes(r.url))return super.fetch(r);
  const db=durableStore(this.ctx.storage);if(r.url==='https://fixture/seed')initializeDirectoryProtection(db);const {session,...account}=await registerWorkspace(db,await r.json());
  return Response.json({ok:true,...account},{headers:{'Set-Cookie':'__Host-next-workspace='+session+'; Secure; HttpOnly; Path=/'}});
 }
}

// Set up a historical scheduler configuration only via the isolated DO binding.
import {createBackupChallenge,configureMonthlyBackup,scheduleWorkspaceAlarm} from '../../app/monthly-backup-engine.mjs';
export class OperationalWorkspace extends Workspace{
 async fetch(r){
  if(['https://fixture/read-budget','https://fixture/inventory-budget','https://fixture/pos-budget','https://fixture/accounting-budget','https://fixture/payment-budget','https://fixture/contact-budget','https://fixture/payroll-budget'].includes(r.url)){
   const {tenant,login,filter,id,refs}=await r.json(),a={tenant,login,role:'owner'},storage=this.ctx.storage;
   const measured=op=>{let rowsRead=0,rowsWritten=0,statements=0;const execute=(sql,...args)=>{const cursor=storage.sql.exec(sql,...args),result=cursor.toArray();rowsRead+=cursor.rowsRead;rowsWritten+=cursor.rowsWritten;statements++;return result;};
    const value=op({run:execute,rows:execute,transaction:fn=>storage.transactionSync(fn)});return {value,rowsRead,rowsWritten,statements};};
   if(r.url==='https://fixture/payroll-budget'){
    const broad=measured(db=>{const first=workspacePayrollDetail(db,a,{run:id,slipPage:1,paymentPage:1,query:''}),rows=[];for(let i=1;i<=first.slips.pages;i++){const d=i===1?first:workspacePayrollDetail(db,a,{run:id,slipPage:i,paymentPage:1,query:''});rows.push(...d.slips.rows.filter(s=>s.remainingMinor>0).map(({employee,name,remainingMinor})=>({employee,name,remainingMinor})));}return rows;});
    const narrow=measured(db=>{const first=workspacePayrollBalances(db,a,{run:id,page:1}),rows=[];for(let i=1;i<=first.pages;i++){const d=i===1?first:workspacePayrollBalances(db,a,{run:id,page:i});rows.push(...d.rows);}return rows;});return Response.json({broad,narrow});
   }
   if(r.url==='https://fixture/contact-budget'){
    const contact={code:'C',kind:'Customer'};
    const broad=measured(db=>workspaceContactSource({...db,rows:(sql,...args)=>sql.includes('SELECT d.id,d.kind,d.date,m.party_code,m.party_kind')?db.rows(sql.replace('COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=d.tenant AND p.invoice=d.id),0)','COALESCE(b.balance,0)').replace('WHERE d.tenant=? AND d.sealed=1 AND m.party_code=?','LEFT JOIN (SELECT invoice,SUM(amount) balance FROM p_ple WHERE tenant=? GROUP BY invoice) b ON b.invoice=d.id WHERE d.tenant=? AND d.sealed=1 AND m.party_code=?'),tenant,...args):db.rows(sql,...args)},a,contact));
    const narrow=measured(db=>workspaceContactSource(db,a,contact));return Response.json({broad,narrow});
   }
   if(r.url==='https://fixture/payment-budget'){
    const actor={...a,roleProfile:{branchCodes:['MAIN'],viewModules:['sales','accounting'],operations:['state','allocated-payment','print'],costs:true,profits:true}};
    const broad=measured(db=>refs.map(x=>paymentVisibility(db,actor).allows(x,'Customer'))),narrow=measured(db=>{const scope=paymentVisibility(db,actor,true);return refs.map(x=>scope.allows(x,'Customer'));});return Response.json({broad,narrow});
   }
   if(r.url==='https://fixture/accounting-budget'){
    const v={source:'P',id},broad=measured(db=>{const company=workspaceAccountingView(db,a,{},true).company.legal_name;return {company,detail:workspaceAccountingDetail(db,a,v)};}),narrow=measured(db=>{const detail=workspaceAccountingDetail(db,a,v),company=db.rows('SELECT legal_name FROM w_company WHERE tenant=?',a.tenant)[0].legal_name;return {company,detail};});return Response.json({broad,narrow});
   }
   if(r.url==='https://fixture/pos-budget'){
    const full=measured(db=>workspacePOSViewSource(db,a,{page:1})),till=measured(db=>workspacePOSViewSource(db,a,{page:1,mode:'till'})),history=measured(db=>workspacePOSViewSource(db,a,{page:1,mode:'history'}));
    return Response.json({full,till,history});
   }
   if(r.url==='https://fixture/inventory-budget'){
    const get=(db,selection)=>inventoryView(workspaceInventorySource(db,a,selection),workspaceInventoryControls(db,a),[]).inventory.entries.find(x=>x.id===id);
    const broad=measured(db=>get(db,{})),narrow=measured(db=>get(db,{tab:'entries',id}));
    const list=(db,selection)=>inventoryDirectory(workspaceInventorySource(db,a,selection),workspaceInventoryControls(db,a),filter).inventory;
    const broadList=measured(db=>list(db,{})),narrowList=measured(db=>list(db,{tab:filter.tab}));
    return Response.json({broad,narrow,broadList,narrowList});
   }
   const cold=measured(db=>initializeWorkspace(db)),warm=measured(db=>this.ensureWorkspaceSchema(db));
   const broad=measured(db=>commercialSalesPage(workspaceSalesSource(db,a),filter)),narrow=measured(db=>commercialSalesPage(workspaceSalesSource(db,a,false,filter),filter));
   return Response.json({cold,warm,broad,narrow});
  }
  if(r.url==='https://fixture/preupgrade-ledger'){
   const {tenant,login}=await r.json(),a={tenant,login,role:'owner'},db=durableStore(this.ctx.storage);
   initializeWorkspace(db);saveCompany(db,a,{name:'Existing company',legalName:'Existing company',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});
   saveParty(db,a,{code:'S',kind:'Supplier',name:'Existing supplier',vat:'',city:''});
   saveItem(db,a,{code:'SERVICE',name:'Existing service',stock:false,wholeUnit:false,warehouse:''});
   const invoice=issueInvoice(db,a,{requestId:'prior-invoice',kind:'Purchase Invoice',date:'2027-01-01',party:'S',discount:'0',included:false,lines:[{item:'SERVICE',quantity:'1',unitPrice:'100'}]});
   const payment=issueSupplierPayment(db,a,{requestId:'prior-payment',invoice:invoice.id,date:'2027-01-01',amountMinor:5000});
   return Response.json({invoice:invoice.id,payment:payment.id});
  }
  if(!['https://fixture/backup-clock' ,'https://fixture/backup-challenge'].includes(r.url))return super.fetch(r);const {actor,input,configuredAt}=await r.json(),db=durableStore(this.ctx.storage);if(r.url==='https://fixture/backup-challenge')return Response.json(await createBackupChallenge(db,actor,input,configuredAt));await configureMonthlyBackup(db,actor,input,configuredAt);return Response.json({alarm:await scheduleWorkspaceAlarm(db,this.ctx.storage,actor.tenant)});}
}
