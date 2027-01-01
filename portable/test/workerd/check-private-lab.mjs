import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-private-lab-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');
 await build({entryPoints:[join(app,'worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 const key='d'.repeat(64),base='https://next-lab.local';
 const start=()=>new Miniflare({...convertV4MiniflareOptions({name:'next-private-lab',https:true,modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1',NEXT_DEVELOPER_KEY:key},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});
 mf=start();
 const req=(p,v,c='',origin=base)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});
 const data=async(p,v,c)=>{const r=await req(p,v,c);assert.equal(r.status,200,p+': '+await r.clone().text());return r.json();};
 const cookie=r=>r.headers.get('set-cookie').split(';')[0];
 assert.equal((await req('platform/private-lab',{})).status,401);
 assert.equal((await req('platform/private-lab',{},'','https://evil.invalid')).status,403);
 const login=await req('developer/login',{key});assert.equal(login.status,200);const dc=cookie(login);
 // Existing commercial owner is not allowed to obtain a lab or see its data.
 const customer=await data('platform/owner',{login:'testclient'},dc);
 const day=new Date(Date.now()+10800000).toISOString().slice(0,10);
 await data('platform/plan',{requestId:'customer-plan',code:'BASIC',expectedRevision:0,nameAr:'باقة',nameEn:'Basic',modules:['sales'],maxUsers:2,maxBranches:1,annualPriceMinor:50000,enabled:true},dc);
 await data('platform/subscription',{requestId:'customer-sub',tenant:customer.tenant,expectedRevision:0,plan:'BASIC',planRevision:1,starts:day,ends:day,status:'Active',reason:'اختبار'},dc);
 const customerLogin=await req('login',{login:customer.login,key:customer.key});assert.equal(customerLogin.status,200);const cc=cookie(customerLogin);
 assert.equal((await req('platform/private-lab',{},cc)).status,403);
 await data('company',{name:'Customer only',legalName:'Customer only',vat:'',city:'Khobar',openFrom:day.slice(0,4)+'-01-01',openTo:day.slice(0,4)+'-12-31',taxRateBps:1500},cc);
 assert.equal((await data('state',undefined,cc)).documents.length,0);
 // Concurrent presses provision only one persistent lab, one atomic set of records.
 const opens=await Promise.all(Array.from({length:6},()=>req('platform/private-lab',{},dc)));
 for(const r of opens)assert.equal(r.status,200,await r.clone().text());
 const wc=cookie(opens[0]),both=dc+'; '+wc,st=await data('state',undefined,both);
 assert.equal(st.entitlement.status,'PrivateLab');assert.equal(st.entitlement.managed,false);assert.equal(st.entitlement.modules.length,13);assert.match(st.company.name,/تجريبية/);assert.ok(st.documents.length>=9);assert.equal(st.ledger.reduce((v,r)=>v+r.debit-r.credit,0),0);
 assert.equal((await req('state',undefined,wc)).status,401);
 assert.equal((await req('platform/management',{query:'',status:'All',plan:'',page:1,planQuery:'',planPage:1},wc)).status,403);
 const roster=await data('platform/management',{query:'',status:'All',plan:'',page:1,planQuery:'',planPage:1},dc);assert.equal(roster.summary.total,1);assert.equal(roster.tenants.rows[0].tenant,customer.tenant);
 assert.equal((await data('platform/catalog',{before:null,limit:20},dc)).tenants.length,1);
 assert.equal((await req('platform/tenant-detail',{tenant:st.user.tenant,page:1},dc)).status,409);
 const sub=await req('platform/subscription',{requestId:'bad',tenant:st.user.tenant,expectedRevision:0,plan:'BASIC',planRevision:1,starts:day,ends:day,status:'Active',reason:'bad test'},dc);assert.equal(sub.status,409);
 assert.equal((await req('platform/owner-key',{tenant:st.user.tenant,login:st.user.login,requestId:'bad-key',expectedRevision:0,reason:'bad test'},dc)).status,409);
 const member=await data('member/create',{login:'lab-test-staff',role:'sales'},both);assert.notEqual((await req('login',{login:member.login,key:member.key})).status,200);
 const home=await data('home',{scope:'period'},both);assert.equal(home.entitlement.status,'PrivateLab');
 await data('party',{code:'LAB-EDIT',kind:'Customer',name:'اختبار إضافي',vat:'',city:''},both);
 const reopened=await req('platform/private-lab',{},dc);assert.equal(reopened.status,200);const s2=await data('state',undefined,dc+'; '+cookie(reopened));assert.equal(s2.user.tenant,st.user.tenant);assert.equal(s2.documents.length,st.documents.length);assert.ok(s2.parties.some(p=>p.code==='LAB-EDIT'));
 assert.equal((await data('state',undefined,cc)).documents.length,0);
 const logout=await req('developer/logout',{},dc);assert.equal(logout.status,200);assert.equal((await req('state',undefined,both)).status,401);
 await mf.dispose();mf=start();const dev2=cookie(await req('developer/login',{key})),lab2=await req('platform/private-lab',{},dev2);assert.equal(lab2.status,200);const s3=await data('state',undefined,dev2+'; '+cookie(lab2));assert.equal(s3.user.tenant,st.user.tenant);assert.ok(s3.parties.some(p=>p.code==='LAB-EDIT'));assert.equal(s3.documents.length,st.documents.length);
 if(process.env.NEXT_BROWSER_PROOF==='1'){const r=await promisify(execFile)('python3',[join(here,'private-lab-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_LAB_TEST_KEY:key},timeout:process.env.NEXT_LAB_VISUAL_OUTPUT?300000:120000});console.log(r.stdout);}
 console.log('PASS: private developer-only single lab, synthetic posted data, no subscription or customer metrics, concurrent idempotent open, customer isolation, developer logout revokes access, test-member login blocked, persistent after restart');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
