import test from 'node:test';import assert from 'node:assert/strict';
import * as w from '../app/workspace.mjs';import {nodeStore} from '../src/node-store.mjs';
import {provisionOwner} from '../app/directory.mjs';
import {MODULES,savePlatformActivity,savePlatformPlan,savePlatformSubscription,workspaceEntitlement,platformManagementView,platformTenantDetail} from '../app/entitlement-engine.mjs';
import {enforceWorkspaceEntitlement,permittedDocument,hasModule} from '../app/entitlement-policy.mjs';
import {scopeSalesInput,noteOtherActivities} from '../app/activity-scope.mjs';
import {commercialSalesPage,commercialTradePage,salesListInput,tradeListInput} from '../app/sales-query.mjs';
import {homeProjection} from '../app/home-state.mjs';
import {BUSINESS_ACTIVITIES,EXCLUSIVE_MODULES,activityModules,tableService} from '../app/web/business-activity.mjs';
import {SALES_ACTIVITIES,blankSalesActivity} from '../app/web/sales-activity.mjs';
import {commercialStages} from '../app/web/workspace-navigation.mjs';
import {uiCatalog} from '../app/web/ui-catalog.mjs';
const dev={role:'developer',login:'platform-developer'},config={developer:true},now='2026-12-31T10:00:00.000Z',day='2026-11-01';
const tenant='WS-11111111-2222-4333-8444-555555555555',open={tenant,login:'owner',role:'owner'};
const as=(activity,{status='LegacyPreview',...over}={})=>({...open,...over,entitlement:{managed:false,status,canWrite:true,modules:activityModules([...MODULES],activity),activity}});
const fault=fn=>{try{fn();return null;}catch(e){return e.message;}};
test('every activity is complete, translated and keeps only its own operating modules',()=>{
 for(const [key,a] of Object.entries(BUSINESS_ACTIVITIES)){
  assert.deepEqual(activityModules([...MODULES],key).filter(m=>EXCLUSIVE_MODULES.includes(m)).sort(),[...a.modules].sort(),key);
  for(const m of MODULES.filter(m=>!EXCLUSIVE_MODULES.includes(m)))assert.ok(activityModules([...MODULES],key).includes(m));
  assert.deepEqual(activityModules(['accounting'],key),['accounting'],'an activity never adds to the plan');
  for(const text of [a.ar,a.description,a.title,a.subtitle,...(a.stages??[]).map(x=>x[1])].filter(Boolean))assert.ok(Object.hasOwn(uiCatalog,text),text);
  if(a.sales){assert.ok(SALES_ACTIVITIES[a.sales]);const known=commercialStages(false).map(x=>x[0]);for(const [path] of a.stages)assert.ok(known.includes(path)||path==='projects',path);}
 }
 const paths=k=>BUSINESS_ACTIVITIES[k].stages.map(x=>x[0]);
 assert.ok(!paths('Services').includes('salesDelivery'));for(const k of ['Services','Projects','MaterialSupply'])assert.ok(!paths(k).includes('sales-rental'));assert.equal(paths('Projects')[0],'projects');
 assert.deepEqual(Object.keys(BUSINESS_ACTIVITIES).filter(k=>tableService({activity:k})),['Restaurant']);assert.equal(tableService(undefined),true);
});
test('platform administration records one activity per customer, with history, and narrows the plan',async()=>{
 const db=nodeStore();try{
  const o=await provisionOwner(db,{login:'rentalco'});
  savePlatformPlan(db,dev,config,{requestId:'p',code:'ALL',expectedRevision:0,nameAr:'كاملة',nameEn:'Full',modules:['sales','rental','projects','pos','accounting'],maxUsers:3,maxBranches:1,annualPriceMinor:0,enabled:true},now);
  savePlatformSubscription(db,dev,config,{requestId:'s',tenant:o.tenant,expectedRevision:0,plan:'ALL',planRevision:1,starts:'2026-01-01',ends:'2026-12-31',status:'Active',reason:'Annual'},now);
  const before=workspaceEntitlement(db,o.tenant,now);assert.ok(!Object.hasOwn(before,'activity'));
  const set={requestId:'a1',tenant:o.tenant,expectedRevision:0,activity:'EquipmentRental',reason:'Customer request'};
  assert.equal(savePlatformActivity(db,dev,config,set,now).replayed,false);assert.equal(savePlatformActivity(db,dev,config,set,now).replayed,true);
  assert.throws(()=>savePlatformActivity(db,dev,config,{...set,activity:'Services'},now),/conflict/);assert.throws(()=>savePlatformActivity(db,dev,config,{...set,requestId:'a2'},now),/revision conflict/);
  const e=workspaceEntitlement(db,o.tenant,now);assert.deepEqual(e.modules,['sales','rental','accounting']);assert.equal(e.activity,'EquipmentRental');assert.equal(e.managed,true);
  for(const activity of ['All','Unknown','toString'])assert.throws(()=>savePlatformActivity(db,dev,config,{...set,requestId:'x',expectedRevision:1,activity},now),/Invalid/);
  assert.throws(()=>savePlatformActivity(db,{role:'owner',login:'rentalco',tenant:o.tenant},{},{...set,requestId:'x',expectedRevision:1},now),/Permission/);
  assert.throws(()=>savePlatformActivity(db,dev,config,{...set,requestId:'x',tenant:'private-lab'},now),/Unknown tenant/);
  savePlatformActivity(db,dev,config,{...set,requestId:'a3',expectedRevision:1,activity:'Restaurant',reason:'Changed'},now);assert.deepEqual(workspaceEntitlement(db,o.tenant,now).modules,['pos','accounting']);
  const view=platformManagementView(db,dev,config,{query:'',status:'All',plan:'',page:1,planQuery:'',planPage:1},now);assert.equal(view.tenants.rows[0].activity,'Restaurant');assert.equal(view.tenants.rows[0].activityRevision,2);assert.equal(view.lab,null);
  assert.deepEqual(platformTenantDetail(db,dev,config,{tenant:o.tenant,page:1},now).activityHistory.rows.map(r=>[r.activity,r.reason]),[['Restaurant','Changed'],['EquipmentRental','Customer request']]);
  assert.throws(()=>db.run('DELETE FROM platform_activity'),/Immutable/);
 }finally{db.close();}
});
function setup(){
 const db=nodeStore();w.initializeWorkspace(db);w.saveCompany(db,open,{name:'Test',legalName:'Test',vat:'',city:'Khobar',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 w.saveParty(db,open,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});for(const [code,stock] of [['G',true],['S',false]])w.saveItem(db,open,{code,name:code,stock,wholeUnit:stock,warehouse:stock?'MAIN':''});
 w.issueStockEntry(db,open,{requestId:'stock',date:day,purpose:'Material Receipt',differenceAccount:'5101',memo:'Synthetic',lines:[{item:'G',warehouse:'MAIN',quantity:'10',rateMinor:5000}]});
 const quote=(id,activity,item='S')=>({kind:'Quotation',requestId:'q-'+id,date:day,party:'C',discount:'0',included:false,original:null,...(activity?{activity}:{}),lines:[{item,quantity:'1',unitPrice:'100',...(item==='G'?{warehouse:'MAIN'}:{})}]});
 const activities={Services:{...blankSalesActivity('Services'),scope:'Scope'},MaterialSupply:blankSalesActivity('MaterialSupply')};
 const pair=(id,body)=>{const q=w.issueTrade(db,open,body),o=w.issueTrade(db,open,{...body,requestId:'o-'+id,kind:'Sales Order',original:q.id});return {body,quote:q.id,order:o.id};};
 const service=pair('service',quote('service',activities.Services)),supply=pair('supply',quote('supply',activities.MaterialSupply,'G')),legacy=pair('legacy',quote('legacy',null));
 const invoice=w.issueAttributedWorkspaceDocument(db,open,'trade-invoice',{requestId:'i-legacy',order:legacy.order,date:day});
 return {db,quote,activities,service,supply,legacy,invoice};
}
test('lists, details, home and search of one activity never show another',()=>{
 const x=setup(),{db}=x;try{
  const trades=(a,activity='All')=>{const v=tradeListInput(scopeSalesInput(a,{kind:'Quotation',query:'',from:'',to:'',page:1,activity}));return commercialTradePage(w.workspaceSalesTradeSource(db,a,'Quotation'),v).tradePage.rows.map(r=>r.id).sort();};
  const docs=(a,activity='All')=>{const v=salesListInput(scopeSalesInput(a,{kind:'All',status:'All',query:'',from:'',to:'',page:1,activity}));const page=commercialSalesPage(w.workspaceSalesSource(db,a,false,v),v).salesPage.rows.map(r=>r.id);assert.deepEqual(w.workspaceSalesPagedSource(db,a,v).salesPage.rows.map(r=>r.id),page);return page;};
  const all=[x.service.quote,x.supply.quote,x.legacy.quote].sort();assert.deepEqual(trades(open),all);assert.deepEqual(docs(open),[x.invoice.id]);
  for(const [activity,own] of [['Services',x.service],['MaterialSupply',x.supply]])for(const status of ['PrivateLab','LegacyPreview']){
   const a=as(activity,{status}),clerk=as(activity,{status,role:'sales',login:'clerk'});
   for(const asked of ['All','Legacy','EquipmentRental'])assert.deepEqual(trades(a,asked),[own.quote],'the browser cannot widen the scope');
   assert.deepEqual(docs(a),[]);assert.deepEqual(trades(clerk,'Other'),[own.quote]);
   // Bookkeepers of a real customer may ask for earlier documents; the lab may not.
   const keeps=status!=='PrivateLab',outside=all.filter(id=>id!==own.quote);
   assert.deepEqual(trades(a,'Other'),keeps?outside:[own.quote]);assert.deepEqual(docs(a,'Other'),keeps?[x.invoice.id]:[]);
   assert.equal(!!noteOtherActivities(db,a,{}).otherActivityDocuments,keeps);assert.equal(permittedDocument(db,a,x.legacy.order),keeps);assert.equal(permittedDocument(db,a,x.invoice.id),keeps);
   assert.equal(permittedDocument(db,clerk,x.legacy.order),false);assert.equal(permittedDocument(db,clerk,own.order),true);
   for(const input of [{scope:'all'},{query:'Customer'}]){const r=homeProjection(w.workspaceHomeSource(db,a,input),input);const seen=(r.results??r.home?.recent??r.recent??[]).map(d=>d.id);assert.ok(!seen.some(id=>[x.legacy.quote,x.legacy.order,x.invoice.id].includes(id)),JSON.stringify(seen));if(r.results)assert.ok(seen.includes(own.quote));}
  }
  assert.equal(noteOtherActivities(db,as('Projects'),{}).otherActivityDocuments,true);
 }finally{db.close();}
});
test('the server accepts only the workflow of the activity',()=>{
 const x=setup(),{db}=x;try{
  const go=(a,path,v={})=>fault(()=>enforceWorkspaceEntitlement(db,a,path,v)),order=(body,over={})=>({...body,requestId:'n',kind:'Sales Order',...over});
  const services=as('Services'),rental=as('EquipmentRental'),grocery=as('Grocery'),food=as('Restaurant'),projects=as('Projects');
  assert.equal(go(services,'trade',x.quote('n',x.activities.Services)),null);assert.match(go(services,'trade',x.quote('n',x.activities.MaterialSupply)),/activity differs/);assert.match(go(services,'trade',x.quote('n',null)),/activity differs/);
  assert.equal(go(services,'trade',order(x.service.body)),null);assert.equal(go(services,'trade',order(x.legacy.body,{original:x.legacy.quote})),null,'an agreed earlier quotation may still be fulfilled');
  assert.match(go(as('Services',{role:'sales'}),'trade',order(x.legacy.body,{original:x.legacy.quote})),/Permission/);
  assert.match(go(rental,'trade',order({...x.service.body,activity:blankSalesActivity('EquipmentRental')})),/start from a quotation/);
  for(const a of [services,rental,projects])assert.match(go(a,'invoice',{kind:'Sales Invoice'}),/before invoicing/);assert.equal(go(services,'invoice',{kind:'Purchase Invoice'}),null);
  assert.match(go(rental,'rental-book'),/before renting/);assert.equal(go(rental,'rental-unit'),null);assert.equal(go(rental,'rental-event'),null);
  for(const a of [services,projects,food,grocery])for(const path of ['rental-unit','rental-read'])assert.match(go(a,path),/Permission/);
  for(const a of [services,rental,food])assert.match(go(a,'project-create'),/Permission/);assert.equal(go(projects,'project-create'),null);
  for(const a of [services,rental,projects]){assert.match(go(a,'pos-cart'),/Permission/);assert.equal(hasModule(a,'pos'),false);}
  for(const a of [food,grocery]){assert.equal(go(a,'pos-cart',{table:null}),null);assert.match(go(a,'trade',x.quote('n',x.activities.Services)),/Permission/);assert.match(go(a,'receipt'),/Permission/);assert.equal(go(a,'journal'),null);}
  for(const [path,v] of [['pos-table',{}],['pos-kitchen',{}],['pos-cart',{table:'T1'}]]){assert.equal(go(food,path,v),null);assert.match(go(grocery,path,v),/Permission/);assert.equal(go(open,path,v),null);}
  const lab=as('Services',{status:'PrivateLab'});for(const [path,v] of [['trade-invoice',{order:x.supply.order}],['fulfillment',{order:x.supply.order}],['return',{original:x.invoice.id}],['trade',{kind:'Sales Order',order:x.supply.order,customerPO:{}}]])assert.match(go(lab,path,v),/Permission/,path);
  assert.equal(go(open,'trade',x.quote('n',null)),null);assert.equal(go(open,'rental-book'),null);
 }finally{db.close();}
});
