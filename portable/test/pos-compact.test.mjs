import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,postWorkspacePOSSale,workspacePOSViewSource,workspaceHomeSource,readWorkspacePOS} from '../app/workspace.mjs';
import {homeProjection} from '../app/home-state.mjs';
import {projectEntitledState} from '../app/entitlement-policy.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},cashier={...a,login:'cashier',role:'sales'},other={...a,login:'other',role:'sales'},date='2027-01-01';
test('2001 posted POS receipts: no old fixed sequence limit, compact history and true POS-only metrics',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Retail',legalName:'Retail',vat:'',city:'',openFrom:date,openTo:'2027-12-31',taxRateBps:1500});
 for(const code of ['WALK','NAMED'])saveParty(db,a,{code,kind:'Customer',name:code,vat:'',city:''});
 saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 const t=createWorkspacePOSTerminal(db,a,{requestId:'term',number:'T',name:'Till',warehouse:'MAIN',customer:'WALK',taxInclusive:false,operators:['cashier'],methods:[{method:'CREDIT',kind:'Credit',account:null}]});
 setWorkspacePOSPrice(db,a,{requestId:'price',terminal:t.id,item:'S',date,priceMinor:100});const shift=openWorkspacePOSShift(db,cashier,{requestId:'open',terminal:t.id,date,openingCashMinor:0});
 const cmd={shift:shift.id,customer:'NAMED',lines:[{item:'S',quantity:'1'}],payments:[{method:'CREDIT',amountMinor:115,tenderedMinor:0}]};
 for(let i=1;i<=2001;i++)postWorkspacePOSSale(db,cashier,{...cmd,requestId:'sale-'+i});
 const paged=workspacePOSViewSource(db,cashier,{page:1}),last=workspacePOSViewSource(db,cashier,{page:81}),full=readWorkspacePOS(db,cashier);
 assert.equal(paged.pos.saleCount,2001);assert.equal(paged.pos.pages,81);assert.equal(paged.pos.sales.length,25);assert.equal(last.pos.sales.length,1);assert.equal(last.pos.sales[0].id,'POS-X-00000001');assert.equal(paged.pos.sales[0].id,'POS-X-00002001');
 assert.equal(paged.pos.shifts[0].summary.salesMinor,230115);assert.equal(paged.pos.shifts[0].summary.expectedCashMinor,0);
 const filtered=workspacePOSViewSource(db,cashier,{page:1,query:'POS-X-00001234',terminal:t.id});assert.equal(filtered.pos.saleCount,1);assert.equal(filtered.pos.sales[0].id,'POS-X-00001234');assert.equal(workspacePOSViewSource(db,other,{page:1}).pos.saleCount,0);
 const plan={...cashier,entitlement:{managed:true,modules:['pos'],canWrite:true}},home=homeProjection(projectEntitledState(db,plan,workspaceHomeSource(db,plan)),{scope:'period'});assert.equal(home.home.cards.find(c=>c.view==='pos').amountMinor,230115);assert.equal(home.home.cards.find(c=>c.view==='pos').count,2001);assert.equal(home.home.cards.some(c=>c.view==='sales'),false);
 const compactBytes=Buffer.byteLength(JSON.stringify(paged)),fullBytes=Buffer.byteLength(JSON.stringify(full));assert.ok(compactBytes<fullBytes/10);console.log(JSON.stringify({posReceipts:2001,compactBytes,fullBytes}));
 }finally{db.close();}
});
