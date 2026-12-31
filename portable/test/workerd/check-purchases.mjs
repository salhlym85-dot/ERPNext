import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';import {EMPTY_CONTACT} from '../../app/contact-profile.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-commercial-purchases-'));let mf;
try{execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});mf=new Miniflare({...convertV4MiniflareOptions({name:'next-commercial-purchases-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});const base='https://next-purchases.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],account=await seedOwner(mf,'purchaseowner'),owner=cookie(account),key=(await account.json()).key,foreign=cookie(await seedOwner(mf,'purchaseforeign'));const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};const asOf='2026-12-31',today=new Date(Date.now()+10800000).toISOString().slice(0,10),query={code:'C',kind:'Customer',page:1};


const date=asOf,filter={kind:'All',status:'All',query:'',from:'',to:'',page:1};
await data('company',{name:'Purchase test',legalName:'شركة اختبار',vat:'',city:'Khobar',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
await data('party',{code:'SUP',kind:'Supplier',name:'مورد اختباري',vat:'',city:''});
await data('party',{code:'C',kind:'Customer',name:'عميل اختباري',vat:'',city:''});
await data('item',{code:'A',name:'مواد',stock:true,wholeUnit:true,warehouse:'MAIN'});
await data('item',{code:'S',name:'خدمات',stock:false,wholeUnit:false,warehouse:''});
const f=await data('purchase-form',{});assert.deepEqual(f.parties.map(p=>p.code),['SUP']);
const order=(await data('trade',{requestId:'po',date,kind:'Purchase Order',party:'SUP',lines:[{item:'A',warehouse:'MAIN',quantity:'5',unitPrice:'100'}],discount:'0',included:false,original:null})).result;
const recv=(await data('fulfillment',{requestId:'recv',date,order:order.id,event:'Receive',lines:[{lineIndex:0,quantity:3}]})).result;
const bill=(await data('fulfillment',{requestId:'bill',date,order:order.id,event:'Bill',lines:[{lineIndex:0,quantity:2}]})).result;
const list=await data('purchase-list',filter);assert.equal(list.salesPage.total,2);assert.equal(list.salesPage.rows.find(x=>x.id===bill.id).outstanding,23000);assert.equal(list.salesPage.rows.find(x=>x.id===recv.id).status,'Physical');
const po=(await data('purchase-trade-detail',{kind:'Purchase Order',id:order.id})).commercial[0];assert.equal(po.fulfillment.length,2);assert.equal(po.billingComplete,false);
const detail=(await data('purchase-detail',{id:bill.id})).documents[0];assert.equal(detail.outstanding,23000);assert.equal(detail.commercialReference,order.id);
assert.equal((await req('purchase-detail',{id:bill.id},foreign)).status,403);assert.equal((await req('sales-detail',{id:bill.id})).status,409);
await data('allocated-payment',{requestId:'supplier-pay',date,direction:'Pay',party:'SUP',account:'1102',amountMinor:5000,allocations:[{invoice:bill.id,amountMinor:5000}]});
assert.equal((await data('purchase-detail',{id:bill.id})).documents[0].outstanding,18000);
const noteSource=(await data('invoice',{requestId:'service',date,kind:'Purchase Invoice',party:'SUP',lines:[{item:'S',quantity:'1',unitPrice:'100'}],discount:'0',included:false})).result;
const credit=(await data('price-note',{requestId:'credit',original:noteSource.id,date,direction:'Credit',lines:[{originalLineIndex:0,netMinor:2000}],reason:'تعديل سعر'})).result;
assert.equal((await data('purchase-detail',{id:bill.id})).documents[0].settlementCandidates.find(x=>x.id===credit.id).outstanding,-2300);
await data('credit-allocation',{requestId:'allocation',date,direction:'Pay',party:'SUP',credit:credit.id,allocations:[{invoice:bill.id,amountMinor:1000}]});
await data('credit-refund',{requestId:'refund',date,direction:'Receive',party:'SUP',account:'1102',amountMinor:1300,allocations:[{credit:credit.id,amountMinor:1300}]});
assert.equal((await data('purchase-detail',{id:bill.id})).documents[0].outstanding,17000);
const member=await data('member/create',{login:'purchasingstaff',role:'purchasing'}),staff=cookie(await req('login',{login:member.login,key:member.key},''));
assert.equal((await req('sales-list',filter,staff)).status,403);assert.equal((await data('purchase-list',filter,staff)).salesPage.total,4);
assert.equal((await data('purchase-detail',{id:bill.id},staff)).documents[0].gl.length,0);assert.equal((await req('purchase-list',filter,'')).status,401);
if(process.env.NEXT_BROWSER_PROOF==='1'){const r=await promisify(execFile)('python3',[join(here,'purchases-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_PURCHASE_KEY:key,NEXT_PURCHASE_ORDER:order.id,NEXT_PURCHASE_BILL:bill.id},timeout:120000});console.log(r.stdout);}
const dOrder=(await data('trade',{requestId:'discounted-po',date,kind:'Purchase Order',party:'SUP',lines:[{item:'A',warehouse:'MAIN',quantity:'4',unitPrice:'100'}],discount:'20',included:false,original:null})).result;
const dR=(await data('fulfillment',{requestId:'discounted-receipt',date,order:dOrder.id,event:'Receive',lines:[{lineIndex:0,quantity:2}]})).result;assert.equal(dR.valueMinor,19000);
const dB=(await data('fulfillment',{requestId:'discounted-bill',date,order:dOrder.id,event:'Bill',lines:[{lineIndex:0,quantity:2}]})).result;assert.equal(dB.calculation.netMinor,19000);assert.equal(dB.calculation.taxMinor,2850);
const iOrder=(await data('trade',{requestId:'inclusive-po',date,kind:'Purchase Order',party:'SUP',lines:[{item:'A',warehouse:'MAIN',quantity:'2',unitPrice:'115'}],discount:'0',included:true,original:null})).result;
const iR=(await data('fulfillment',{requestId:'inclusive-receipt',date,order:iOrder.id,event:'Receive',lines:[{lineIndex:0,quantity:1}]})).result;assert.equal(iR.valueMinor,10000);const iB=(await data('fulfillment',{requestId:'inclusive-bill',date,order:iOrder.id,event:'Bill',lines:[{lineIndex:0,quantity:1}]})).result;assert.equal(iB.calculation.totalMinor,11500);
const mixed=(await data('trade',{requestId:'mixed-po',date,kind:'Purchase Order',party:'SUP',lines:[{item:'A',warehouse:'MAIN',quantity:'2',unitPrice:'100'},{item:'S',quantity:'1',unitPrice:'50'}],discount:'0',included:false,original:null})).result;
const mR=(await data('fulfillment',{requestId:'mixed-receive',date,order:mixed.id,event:'Receive',lines:[{lineIndex:0,quantity:2}]})).result;assert.equal(mR.valueMinor,20000);
const mB=(await data('fulfillment',{requestId:'mixed-bill',date,order:mixed.id,event:'Bill',lines:[{lineIndex:0,quantity:2}]})).result;assert.equal(mB.calculation.totalMinor,23000);
const progress={requestId:'mixed-service',order:mixed.id,date,reference:'Service milestone',lines:[{lineIndex:1,netMinor:5000}]};
assert.equal((await req('service-progress',progress)).status,403);
const pB=(await data('purchase-progress',progress)).result;assert.equal(pB.kind,'Purchase Invoice');assert.equal(pB.calculation.totalMinor,5750);assert.equal((pB.stocks??[]).length,0);
assert.equal((await data('purchase-trade-detail',{kind:'Purchase Order',id:mixed.id})).commercial[0].billingComplete,true);
assert.equal((await req('purchase-progress',{...progress,requestId:'bad-overbill'})).status,409);
const archive=await data('export',undefined);assert.equal(archive.payload.schemaVersion,40);await data('restore',archive,foreign);assert.deepEqual((await data('purchase-list',filter,foreign)).salesPage,(await data('purchase-list',filter)).salesPage);
console.log('PASS: isolated supplier purchase screen routes, partial purchase receipt and invoice, actual payables, allocation and refund, document access and role scope');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
