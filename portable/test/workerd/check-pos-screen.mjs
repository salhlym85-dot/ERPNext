import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';import {EMPTY_CONTACT} from '../../app/contact-profile.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-pos-screen-'));let mf;
try{execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});mf=new Miniflare({...convertV4MiniflareOptions({name:'next-pos-screen-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});const base='https://next-pos-screen.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],account=await seedOwner(mf,'posowner'),owner=cookie(account),key=(await account.json()).key,foreign=cookie(await seedOwner(mf,'posforeign'));const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};const asOf='2026-12-31',today=new Date(Date.now()+10800000).toISOString().slice(0,10),query={code:'C',kind:'Customer',page:1};



const date=asOf;
await data('company',{name:'POS test',legalName:'مطعم اختبار',vat:'',city:'Khobar',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
await data('party',{code:'NAMED',kind:'Customer',name:'عميل آجل',vat:'',city:''});
await data('party',{code:'WALK',kind:'Customer',name:'عميل نقدي',vat:'',city:''});
await data('item',{code:'MEAL',name:'وجبة',stock:false,wholeUnit:false,warehouse:''});
const cashierKey=(await data('member/create',{login:'poscashier',role:'sales'})).key,cashier=cookie(await req('login',{login:'poscashier',key:cashierKey},''));
const t=(await data('pos-terminal',{requestId:'term',number:'T1',name:'كاشير',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:['posowner','poscashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'},{method:'MADA',kind:'Electronic',account:'1105'},{method:'CREDIT',kind:'Credit',account:null}]})).result;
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
// A second till isolates cashier and tests one-time supervisor verification.
const t2=(await data('pos-terminal',{requestId:'term2',number:'T2',name:'كاشير 2',warehouse:'MAIN',customer:'WALK',taxInclusive:true,receiptWidthMm:58,operators:['poscashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'},{method:'MADA',kind:'Electronic',account:'1105'},{method:'CREDIT',kind:'Credit',account:null}]})).result;
await data('pos-price',{requestId:'price2',terminal:t2.id,item:'MEAL',date,priceMinor:1150});
const t2Table=(await data('pos-table',{requestId:'table2',terminal:t2.id,number:'02',name:'طاولة 2',kitchenRequired:true})).result;
const s2=(await data('pos-open',{requestId:'shift2',terminal:t2.id,date,openingCashMinor:0},cashier)).result;
const denied=(await req('pos-terminal',{requestId:'fakeuser',number:'T3',name:'Fake',warehouse:'MAIN',customer:'WALK',taxInclusive:false,operators:['unregistered'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]}));assert.equal(denied.status,409);
const draft=(await data('pos-cart',{requestId:'cancel-draft',shift:s2.id,table:t2Table.id,customer:null,lines:[{item:'MEAL',quantity:'1'}]},cashier)).result;
await data('pos-kitchen',{requestId:'cancel-kitchen',cart:draft.id,expectedRevision:1},cashier);
const cancel={requestId:'cancel-once',cart:draft.id,expectedRevision:1,reason:'Cancelled by supervisor'};
assert.equal((await req('pos-cart-cancel',cancel,cashier)).status,403);
assert.equal((await req('pos-supervised',{action:'pos-cart-cancel',command:cancel,credential:{login:'posowner',key:'nxk_'+'0'.repeat(64)}},cashier)).status,403);
assert.equal((await req('pos-supervised',{action:'pos-cart-cancel',command:cancel,credential:{login:'poscashier',key:cashierKey}},cashier)).status,403);
assert.equal((await req('pos-supervised',{action:'pos-cart-cancel',command:cancel,credential:{login:'posowner',key}},foreign)).status,403);
const approved=await data('pos-supervised',{action:'pos-cart-cancel',command:cancel,credential:{login:'posowner',key}},cashier);
assert.equal(approved.result.kind,'Cancel');const kitchen=JSON.parse(approved.result.result).kitchen;assert.equal((await req('print/'+kitchen,undefined,cashier)).status,200);
assert.equal((await data('pos-supervised',{action:'pos-cart-cancel',command:cancel,credential:{login:'posowner',key}},cashier)).result.replayed,true);
const c2=(await data('pos-cart',{requestId:'credit-cart',shift:s2.id,table:t2Table.id,customer:'NAMED',lines:[{item:'MEAL',quantity:'2'}]},cashier)).result;
await data('pos-kitchen',{requestId:'credit-kitchen',cart:c2.id,expectedRevision:1},cashier);
const checkout={requestId:'credit-checkout',cart:c2.id,expectedRevision:1,payments:[{method:'CASH',amountMinor:500,tenderedMinor:1000},{method:'CREDIT',amountMinor:1800,tenderedMinor:0}]};
// Use the real isolated listener rather than keeping concurrent Miniflare
// dispatch Response wrappers alive until every request returns. Each body
// is consumed once as it arrives; the same 100 HTTP calls and original
// exact-once assertion remain, plus identical receipt identity.
const listener=new URL(String(await mf.ready).replace('0.0.0.0','127.0.0.1'));assert.equal(listener.hostname,'127.0.0.1');
const all=await Promise.all(Array.from({length:100},async()=>{const r=await fetch(new URL('/api/pos-cart-checkout',listener),{method:'POST',headers:{Origin:listener.origin,Cookie:cashier,'Content-Type':'application/json'},body:JSON.stringify(checkout)});const raw=await r.text();assert.equal(r.status,200,raw);return JSON.parse(raw);}));
assert.equal(all.filter(x=>!x.result.replayed).length,1);assert.equal(new Set(all.map(x=>JSON.parse(x.result.result).sale)).size,1);const receipt=JSON.parse(all[0].result.result).sale;
assert.equal((await data('pos-detail',{id:receipt},cashier)).accountBalanceMinor,1800);
const quote=await data('pos-refund-quote',{shift:s2.id,sale:receipt,lines:[{originalLineIndex:0,quantity:'1'}]},cashier);assert.equal(quote.totalMinor,1150);
const refund={requestId:'credit-refund',shift:s2.id,sale:receipt,lines:[{originalLineIndex:0,quantity:'1'}],payments:[{method:'CREDIT',amountMinor:1150}],reason:'Returned'};
const credited=(await data('pos-supervised',{action:'pos-refund',command:refund,credential:{login:'posowner',key}},cashier)).result;
assert.equal(JSON.parse(credited.result).payments[0].appliedMinor,1150);
const adjusted=await data('pos-detail',{id:receipt},cashier);assert.equal(adjusted.accountBalanceMinor,650);assert.ok(adjusted.related.some(x=>x.id===credited.id));assert.ok((await data('pos-detail',{id:credited.id},cashier)).related.some(x=>x.id===receipt));
const collected=(await data('pos-settlement',{requestId:'collect',shift:s2.id,record:receipt,direction:'Collect',method:'MADA',amountMinor:650,reason:'Collected'},cashier)).result;
assert.equal((await data('pos-detail',{id:receipt},cashier)).accountBalanceMinor,0);assert.equal((await req('print/'+collected.id,undefined,cashier)).status,200);
const filtered=await data('pos-screen',{page:1,terminal:t2.id,query:receipt},cashier);assert.equal(filtered.pos.saleCount,1);assert.equal(filtered.pos.sales[0].id,receipt);assert.equal(filtered.pos.shifts[0].summary.expectedCashMinor,500);assert.equal(filtered.pos.shifts[0].summary.collectionMinor,650);
const till=await data('pos-screen',{page:1,mode:'till'},cashier);assert.equal(till.pos.sales.length,0);assert.equal(till.pos.refunds.length,0);assert.ok(till.pos.prices.length&&till.pos.tables.length&&till.pos.shifts.some(x=>x.id===s2.id));
const hq={page:1,mode:'history',terminal:t2.id,query:receipt,from:date,to:date},hist=await data('pos-screen',hq,cashier);assert.equal(hist.pos.saleCount,1);assert.equal(hist.pos.sales[0].business_day,date);assert.equal(hist.pos.carts.length,0);assert.equal(hist.pos.prices.length,0);
assert.equal((await data('pos-screen',{...hq,from:'2026-01-01',to:'2026-01-01'},cashier)).pos.saleCount,0);
assert.equal((await req('pos-screen',{...hq,from:'2026-02-30'},cashier)).status,409);
const historyCSV=await req('pos-history-export',hq);assert.equal(historyCSV.status,200);const csvText=await historyCSV.text();assert.ok(csvText.includes(receipt)&&csvText.includes('23.00'));assert.equal((await req('pos-history-export',hq,cashier)).status,403);assert.equal((await req('pos-history-export',hq,foreign)).status,403);
const preview=await req('commercial-preview/'+receipt,undefined,cashier);assert.equal(preview.status,200);assert.equal(preview.headers.get('x-frame-options'),'SAMEORIGIN');assert.match(await preview.text(),/width:58mm/);assert.equal((await req('commercial-preview/'+receipt,undefined,foreign)).status,404);
assert.equal((await req('pos-detail',{id:receipt},foreign)).status,403);assert.equal((await req('pos-screen',{page:1,terminal:t2.id},foreign)).status,403);
if(process.env.NEXT_BROWSER_PROOF==='1'){const r=await promisify(execFile)('python3',[join(here,'pos-cashier-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_POS_KEY:key,NEXT_CASHIER_KEY:cashierKey},timeout:150000});console.log(r.stdout);}
const archive=await data('export',undefined);assert.equal(archive.payload.schemaVersion,45);await data('restore',archive,foreign);assert.equal((await data('pos-detail',{id:receipt},foreign)).accountBalanceMinor,0);
console.log('PASS: actual separate POS workspace, 100 checkout retries once, credit settlement, supervisor auth and archive restore');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
