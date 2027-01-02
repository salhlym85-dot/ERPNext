import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueReceipt,issueReturn,workspaceSalesSource,workspaceSalesRecordPosition,workspaceSalesNavigationIds,workspaceTradeNavigationSource,issueTrade} from '../app/workspace.mjs';
import {commercialSalesPage,tradeNavigationIds,tradeRecordPosition,recordPosition} from '../app/sales-query.mjs';
import {WorkspaceReadCache,preservesWorkspaceReadCache} from '../app/workspace-read-cache.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'},from='2026-01-01',to='2026-12-31';
test('navigation IDs preserve exact indexed fiscal filters, position and immutable IDs under actual financial and quote mutations',()=>{
 const db=nodeStore();try{initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:from,openTo:to,taxRateBps:1500});
 saveParty(db,a,{code:'C',kind:'Customer',name:'عميل أختبار ١',vat:'',city:''});saveParty(db,a,{code:'V',kind:'Supplier',name:'Vendor',vat:'',city:''});saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const inv=(i,kind='Sales Invoice',party='C')=>issueInvoice(db,a,{requestId:'invoice-'+i,kind,date:to,party,discount:'0',included:false,lines:[{item:'S',quantity:'1',unitPrice:'100'}]}).id;
 const first=inv(1),second=inv(2),purchase=inv(3,'Purchase Invoice','V');issueReceipt(db,a,{requestId:'receipt',invoice:first,date:to,amountMinor:11500});issueReturn(db,a,{requestId:'credit',original:second,date:to,lines:[{originalLineIndex:0,quantity:'1'}]});
 const base={kind:'All',status:'All',query:'',from,to,page:1};
 for(const [v,p,id] of [[base,false,second],[{...base,kind:'Sales Invoice',status:'Settled'},false,first],[{...base,kind:'Sales Invoice',query:'اختبار 1',party:'C'},false,first],[{...base,status:'Credit'},false,second],[{...base,to:from},false,first],[{...base,kind:'Purchase Invoice',status:'Open'},true,purchase]]){
  const expected=commercialSalesPage(workspaceSalesSource(db,a,p,v),v,p,25,true).salesPage.rows.map(x=>x.id),ids=workspaceSalesNavigationIds(db,a,v,p);
  assert.deepEqual(ids,expected);assert.deepEqual(recordPosition(ids,id),workspaceSalesRecordPosition(db,a,v,p,id));
 }
 const trade=(n)=>issueTrade(db,a,{requestId:'quote-'+n,kind:'Quotation',date:to,party:'C',discount:'0',included:false,original:null,lines:[{item:'S',quantity:'1',unitPrice:'100'}]}).id;
 const id=trade(1),other=trade(2),q={kind:'Quotation',query:'اختبار 1',from,to,page:1},cache=new WorkspaceReadCache(),ids=()=>cache.get(db,a,'/sales-trade-detail/navigation',q,()=>tradeNavigationIds(workspaceTradeNavigationSource(db,a,q).commercial,q));
 assert.deepEqual(ids(),[other,id]);assert.deepEqual(recordPosition(ids(),id),tradeRecordPosition(workspaceTradeNavigationSource(db,a,q).commercial,q,id));assert.equal(cache.hits,1);
 assert.ok(preservesWorkspaceReadCache('/commercial-preview'));assert.ok(preservesWorkspaceReadCache('/print'));assert.equal(preservesWorkspaceReadCache('/trade'),false);
 const newest=trade(3);assert.deepEqual(ids(),[newest,other,id]);assert.equal(cache.misses,2);
 assert.equal(workspaceSalesNavigationIds(db,{...a,roleProfile:{viewModules:['sales'],operations:['state'],branchCodes:['MAIN'],costs:true,profits:true}},base),undefined);
 saveParty(db,a,{code:'U',kind:'Customer',name:'Ångström',vat:'',city:''});inv(4,'Sales Invoice','U');assert.equal(workspaceSalesNavigationIds(db,a,{...base,query:'Ångström'}),undefined);
 }finally{db.close();}
});
