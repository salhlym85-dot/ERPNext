import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';import {EMPTY_CONTACT} from '../../app/contact-profile.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-allocated-sales-'));let mf;
try{execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});mf=new Miniflare({...convertV4MiniflareOptions({name:'next-allocated-sales-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});const base='https://next-allocated.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],account=await seedOwner(mf,'allocatedowner'),owner=cookie(account),key=(await account.json()).key,foreign=cookie(await seedOwner(mf,'allocatedforeign'));const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};const asOf='2026-12-31',today=new Date(Date.now()+10800000).toISOString().slice(0,10),query={code:'C',kind:'Customer',page:1};


const date=asOf;
await data('company',{name:'Allocated contract',legalName:'شركة اختبار',vat:'312345678901233',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
await data('party',{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});
await data('item',{code:'G',name:'Goods',stock:true,wholeUnit:true,warehouse:'MAIN'});
await data('stock-entry',{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Synthetic stock',lines:[{item:'G',warehouse:'MAIN',quantity:'20',rateMinor:4000}]});
const order=(requestId,qty,unitPrice,discount,included)=>data('trade',{requestId,kind:'Sales Order',date,party:'C',lines:[{item:'G',warehouse:'MAIN',quantity:String(qty),unitPrice}],discount,included,original:null});
const move=(id,requestId,event,quantity)=>data('fulfillment',{requestId,order:id,date,event,lines:[{lineIndex:0,quantity}]});
const a1=(await order('discounted',3,'100','0.01',false)).result;
await move(a1.id,'deliver','Deliver',2);
const cmd={requestId:'bill',order:a1.id,date,event:'Bill',lines:[{lineIndex:0,quantity:1}]};
const race=await Promise.all(Array.from({length:12},()=>data('fulfillment',cmd)));assert.equal(race.filter(x=>!x.result.replayed).length,1);
const first=race[0].result;assert.equal(first.allocatedConsideration,true);
await move(a1.id,'bill2','Bill',1);
const credit=(await data('fulfillment-credit',{requestId:'cancel',original:first.id,date,reason:'Cancellation',lines:[{originalLineIndex:0,quantity:'1'}]})).result;
assert.equal(credit.calculation.totalMinor,-first.calculation.totalMinor);
await move(a1.id,'reissue','Bill',1);await move(a1.id,'deliver2','Deliver',1);const last=(await move(a1.id,'last','Bill',1)).result;
const printed=await req('print/'+last.id);assert.equal(printed.status,200);assert.match(await printed.text(),/allocated contractual net/);
const inclusive=(await order('inclusive',5,'115','0',true)).result;
await move(inclusive.id,'inc-deliver1','Deliver',2);const inc1=(await move(inclusive.id,'inc-bill1','Bill',2)).result;assert.equal(inc1.calculation.totalMinor,23000);
await move(inclusive.id,'inc-deliver2','Deliver',3);const inc2=(await move(inclusive.id,'inc-bill2','Bill',3)).result;assert.equal(inc2.calculation.totalMinor,34500);
const final=await data('state',undefined);assert.equal(final.stocks[0].qty,12);assert.equal(final.ledger.reduce((n,l)=>n+l.debit-l.credit,0),0);
assert.equal(final.documents.filter(x=>['Sales Invoice','Sales Return'].includes(x.kind)).reduce((n,x)=>n+x.calculation.netMinor,0),79999);
const archive=await data('export',undefined);assert.equal(archive.payload.schemaVersion,39);await data('restore',archive,foreign);assert.deepEqual((await data('state',undefined,foreign)).ledger,final.ledger);
if(process.env.NEXT_BROWSER_PROOF==='1'){
 const browserOrder=(await order('browser-discount',2,'100','0.01',false)).result;
 const r=await promisify(execFile)('python3',[join(here,'allocated-sales-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_ALLOCATED_KEY:key,NEXT_ALLOCATED_ORDER:browserOrder.id},timeout:90000});console.log(r.stdout);
}
console.log('PASS: Workerd discounted and inclusive fulfillment, exact consideration, 12 concurrent bill replay once, credit and replacement, FIFO once, v39 archive recovery');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
