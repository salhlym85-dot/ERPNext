import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';import {EMPTY_CONTACT} from '../../app/contact-profile.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-pos-screen-'));let mf;
try{execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});mf=new Miniflare({...convertV4MiniflareOptions({name:'next-pos-screen-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});const base='https://next-pos-screen.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],account=await seedOwner(mf,'posowner'),owner=cookie(account),key=(await account.json()).key,foreign=cookie(await seedOwner(mf,'posforeign'));const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};const asOf='2026-12-31',today=new Date(Date.now()+10800000).toISOString().slice(0,10),query={code:'C',kind:'Customer',page:1};



const date=asOf;
await data('company',{name:'POS test',legalName:'مطعم اختبار',vat:'',city:'Khobar',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
await data('party',{code:'WALK',kind:'Customer',name:'عميل نقدي',vat:'',city:''});
await data('item',{code:'MEAL',name:'وجبة',stock:false,wholeUnit:false,warehouse:''});
const t=(await data('pos-terminal',{requestId:'term',number:'T1',name:'كاشير',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:['posowner'],methods:[{method:'CASH',kind:'Cash',account:'1102'},{method:'MADA',kind:'Electronic',account:'1105'}]})).result;
await data('pos-price',{requestId:'price',terminal:t.id,item:'MEAL',date,priceMinor:1150});
const table=(await data('pos-table',{requestId:'table',terminal:t.id,number:'01',name:'طاولة 1',kitchenRequired:true})).result;
const shift=(await data('pos-open',{requestId:'shift',terminal:t.id,date,openingCashMinor:0})).result;
const initial=await data('pos-screen',{page:1});assert.equal(initial.pos.terminals.length,1);assert.equal(initial.pos.tables.length,1);assert.equal(initial.pos.shifts[0].id,shift.id);
assert.equal((await req('pos-screen',{page:1},'')).status,401);
if(process.env.NEXT_BROWSER_PROOF==='1'){const r=await promisify(execFile)('python3',[join(here,'pos-screen-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_POS_KEY:key},timeout:120000});console.log(r.stdout);}
else {
 const c=(await data('pos-cart',{requestId:'cart',shift:shift.id,table:table.id,customer:null,lines:[{item:'MEAL',quantity:'1'}]})).result;
 assert.equal((await data('pos-screen',{page:1})).pos.tables[0].occupied,true);
 const k=(await data('pos-kitchen',{requestId:'kitchen',cart:c.id,expectedRevision:1})).result;
 const sale=(await data('pos-cart-checkout',{requestId:'check',cart:c.id,expectedRevision:1,payments:[{method:'CASH',amountMinor:500,tenderedMinor:1000},{method:'MADA',amountMinor:650,tenderedMinor:650}]})).result;
 const info=JSON.parse(sale.result),next=await data('pos-screen',{page:1});assert.equal(next.pos.tables[0].occupied,false);assert.equal(next.pos.carts.length,0);assert.equal(next.pos.sales.length,1);assert.equal((await data('pos-detail',{id:info.sale})).totalMinor,1150);
}
console.log('PASS: actual separate POS workspace and table checkout');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
