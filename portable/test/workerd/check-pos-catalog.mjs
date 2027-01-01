import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';import {EMPTY_CONTACT} from '../../app/contact-profile.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-pos-catalog-'));let mf;
try{execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});mf=new Miniflare({...convertV4MiniflareOptions({name:'next-pos-catalog-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});const base='https://next-pos-screen.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],account=await seedOwner(mf,'posowner'),owner=cookie(account),key=(await account.json()).key,foreign=cookie(await seedOwner(mf,'posforeign'));const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};const asOf='2026-12-31',today=new Date(Date.now()+10800000).toISOString().slice(0,10),query={code:'C',kind:'Customer',page:1};



const date=asOf;
await data('company',{name:'POS catalog',legalName:'POS catalog test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
await data('party',{code:'WALK',kind:'Customer',name:'عميل نقدي',vat:'',city:''});
for(const [code,name] of [['MEAL','وجبة'],['DRINK','مشروب']])await data('item',{code,name,stock:false,wholeUnit:false,warehouse:'',expected:null});
const cashierKey=(await data('member/create',{login:'poscashier',role:'sales'})).key,cashier=cookie(await req('login',{login:'poscashier',key:cashierKey},''));
const t=(await data('pos-terminal',{requestId:'term',number:'T1',name:'Catalog POS',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:['posowner','poscashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]})).result;
for(const item of ['MEAL','DRINK'])await data('pos-price',{requestId:'price-'+item,terminal:t.id,item,date,priceMinor:1150});
const table=(await data('pos-table',{requestId:'table',terminal:t.id,number:'01',name:'طاولة 1',kitchenRequired:false})).result;
await data('pos-open',{requestId:'shift',terminal:t.id,date,openingCashMinor:0});
const cmd={requestId:'drink-cat',item:'DRINK',expectedRevision:0,category:'مشروبات',barcode:'629000000002'};
assert.equal((await req('pos-catalog',cmd,cashier)).status,403);assert.equal((await req('pos-catalog',cmd,foreign)).status,409);
await data('pos-catalog',cmd);
assert.equal((await req('pos-catalog',{...cmd,requestId:'collision',item:'MEAL'})).status,409);
if(process.env.NEXT_BROWSER_PROOF==='1'){const r=await promisify(execFile)('python3',[join(here,'pos-catalog-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_POS_KEY:key},timeout:120000});console.log(r.stdout);}
else await data('pos-catalog',{requestId:'meal-cat',item:'MEAL',expectedRevision:0,category:'وجبات',barcode:'629000000001'});
const actual=await data('pos-screen',{page:1,mode:'settings'});assert.equal(actual.items.find(i=>i.code==='MEAL').category,'وجبات');assert.equal(actual.items.find(i=>i.code==='MEAL').barcode,'629000000001');
const archive=await data('export',undefined);assert.equal(archive.payload.schemaVersion,63);assert.equal(archive.payload.data.ps_catalog_event.length,2);await data('restore',archive,foreign);const recovered=await data('pos-screen',{page:1,mode:'settings'},foreign);assert.deepEqual(recovered.items.map(i=>[i.code,i.category,i.barcode]),actual.items.map(i=>[i.code,i.category,i.barcode]));
console.log('PASS: actual isolated persistent categories, barcode search, role and tenant gates, v63 restore');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
