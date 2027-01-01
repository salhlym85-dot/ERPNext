import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';
import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-visual-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 mf=new Miniflare({...convertV4MiniflareOptions({name:'next-visual-test',https:true,modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});

 const base='https://next-visual.local',ownerResponse=await seedOwner(mf,'visualowner'),cookie=ownerResponse.headers.get('set-cookie').split(';')[0],key=(await ownerResponse.json()).key;
 const post=async(path,v)=>{const r=await mf.dispatchFetch(base+'/api/'+path,{method:'POST',headers:{Cookie:cookie,Origin:base,'Content-Type':'application/json'},body:JSON.stringify(v)});assert.equal(r.status,200,path+': '+await r.clone().text());return r.json()};
 const date=new Date(Date.now()+10800000).toISOString().substring(0,10),year=date.slice(0,4);
 await post('company',{name:'شركة NEXT للتجربة المرئية',legalName:'شركة NEXT للتجربة المرئية',vat:'312345678901233',city:'الخبر',openFrom:year+'-01-01',openTo:year+'-12-31',taxRateBps:1500});
 await post('party',{code:'C001',kind:'Customer',name:'مؤسسة الأعمال المتكاملة للتجارة والمقاولات',vat:'',city:'الخبر'});
 await post('party',{code:'S001',kind:'Supplier',name:'شركة توريد المواد الصناعية',vat:'',city:'الدمام'});
 await post('item',{code:'MAT-001',name:'مواد بناء ومستلزمات صناعية',stock:true,wholeUnit:true,warehouse:'MAIN'});
 await post('item',{code:'SRV-001',name:'خدمات تشغيل وصيانة ميدانية',stock:false,wholeUnit:false,warehouse:''});
 await post('invoice',{requestId:'visual-purchase',kind:'Purchase Invoice',date,party:'S001',lines:[{item:'MAT-001',quantity:'100',unitPrice:'40',warehouse:'MAIN'}],discount:'0',included:false});
 let invoice;for(let i=0;i<8;i++)invoice=(await post('invoice',{requestId:'visual-sale-'+i,kind:'Sales Invoice',date,party:'C001',lines:[{item:'MAT-001',quantity:'2',unitPrice:'60',warehouse:'MAIN'},{item:'SRV-001',quantity:'1.5',unitPrice:'120'}],discount:'0',included:false})).result.id;
 await post('receipt',{requestId:'visual-receipt',invoice,date,amountMinor:5000});
 await post('trade',{requestId:'visual-quote',kind:'Quotation',date,party:'C001',lines:[{item:'SRV-001',quantity:'1',unitPrice:'90'}],discount:'0',included:false,original:null});
 const staff=await post('member/create',{login:'visualstaff',role:'sales'});

 const terminal=(await post('pos-terminal',{requestId:'visual-terminal',number:'V1',name:'كاشير تجريبي',warehouse:'MAIN',customer:'C001',taxInclusive:true,operators:['visualowner'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]})).result;
 await post('pos-price',{requestId:'visual-price',terminal:terminal.id,item:'SRV-001',date,priceMinor:1150});
 const table=(await post('pos-table',{requestId:'visual-table',terminal:terminal.id,number:'01',name:'طاولة 1',kitchenRequired:false})).result;
 const shift=(await post('pos-open',{requestId:'visual-shift',terminal:terminal.id,date,openingCashMinor:0})).result;
 const cart=(await post('pos-cart',{requestId:'visual-cart',shift:shift.id,table:table.id,customer:null,lines:[{item:'SRV-001',quantity:'1'}]})).result;
 const sale=(await post('pos-cart-checkout',{requestId:'visual-checkout',cart:cart.id,expectedRevision:1,payments:[{method:'CASH',amountMinor:1150,tenderedMinor:1150}]})).result;
 const receipt=JSON.parse(sale.result).sale,document=(await post('pos-detail',{id:receipt})).document;
 const ledger=await post('accounting-detail',{source:'P',id:document});assert.equal(ledger.posSource,true);assert.equal(ledger.posReceipt,receipt);
 const r=await promisify(execFile)('python3',[join(here,'visual-pos-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_VISUAL_KEY:key,NEXT_VISUAL_POS_RECEIPT:receipt,NEXT_VISUAL_POS_DOCUMENT:document},timeout:90000});console.log(r.stdout);
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
