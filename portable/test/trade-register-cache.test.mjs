import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueTrade,invoiceTrade,reviseQuotation} from '../app/workspace.mjs';
import {commercialTradePage} from '../app/sales-query.mjs';
import {createTradeRegisterCache,tradeRegisterSource} from '../app/trade-register-cache.mjs';
import {WorkspaceReadCache} from '../app/workspace-read-cache.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner',entitlement:null},date='2026-12-31';
test('bounded authorized trade source preserves pages, Unicode, metrics, role/range isolation and actual mutation invalidation',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'أعمال المقاولات',vat:'',city:''});saveParty(db,a,{code:'V',kind:'Supplier',name:'Vendor',vat:'',city:''});saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const input={requestId:'q-1',kind:'Quotation',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'100'}],discount:'0',included:false,original:null};
 const quote=issueTrade(db,a,input).id,quote2=issueTrade(db,a,{...input,requestId:'q-2'}).id,order=issueTrade(db,a,{...input,requestId:'so-1',kind:'Sales Order',original:quote2}).id,purchase=issueTrade(db,a,{...input,requestId:'po-1',kind:'Purchase Order',party:'V'}).id;
 const t={kind:'Quotation',query:'',from:'2026-01-01',to:date,page:1},s={...t,kind:'Sales Order'},p={...t,kind:'Purchase Order'},cache=createTradeRegisterCache();
 const get=(v,b=false,actor=a,c=cache)=>commercialTradePage(tradeRegisterSource(db,actor,v,b,c),v,b,1);
 assert.deepEqual(get(t),get(t,false,a,null));assert.deepEqual(get({...t,query:'اعمال',page:2}),get({...t,query:'اعمال',page:2},false,a,null));assert.equal(cache.hits,1);assert.equal(get(t).tradePage.metrics.linked,1);assert.equal(get(s).tradePage.rows[0].id,order);assert.equal(get(p,true).tradePage.rows[0].id,purchase);
 const denied={...a,role:'accountant',roleProfile:{viewModules:['sales'],operations:['state'],branchCodes:['UNKNOWN'],costs:true,profits:true}};
 assert.equal(get(t,false,denied).tradePage.total,0);assert.throws(()=>get(p,true,denied),/Permission denied/);assert.ok(cache.entries.size<=3);
 assert.equal(get({...t,to:'2026-01-01'}).tradePage.total,0);
 const changed=reviseQuotation(db,a,{...input,requestId:'edit',revisionOf:quote,expectedVersion:0,revisionNo:'01',lines:[{item:'S',quantity:'1',unitPrice:'250'}]});assert.equal(changed.id,quote);assert.equal(get({...t,query:quote}).tradePage.rows[0].calculation.totalMinor,28750);
 invoiceTrade(db,a,{requestId:'bill',order,date});assert.equal(get(s).tradePage.metrics.linked,1);invoiceTrade(db,a,{requestId:'bill-po',order:purchase,date});assert.equal(get(p,true).tradePage.metrics.linked,1);
 const tiny=new WorkspaceReadCache({limit:3,maxBytes:10});assert.deepEqual(get(t,false,a,tiny),get(t,false,a,null));assert.equal(tiny.entries.size,0);
 }finally{db.close();}
});
