import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';
import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-language-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 mf=new Miniflare({...convertV4MiniflareOptions({name:'next-language-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});
 const base='https://next-language.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],a=await seedOwner(mf,'languageowner'),owner=cookie(a),ownerKey=(await a.json()).key;
 const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});
 const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};
 const year=String(new Date(Date.now()+10800000).getUTCFullYear()),from=year+'-01-01',to=year+'-12-31';
 await data('company',{name:'شركة اللغة',legalName:'شركة اللغة',vat:'',city:'Khobar',openFrom:from,openTo:to,taxRateBps:1500,expected:null});
 await data('party',{code:'C',kind:'Customer',name:'شركة العميل',vat:'',city:'Khobar'});await data('item',{code:'S',name:'خدمة تجريبية',stock:false,wholeUnit:false,warehouse:''});
 const member=await data('member/create',{login:'languagestaff',role:'sales'}),staff=cookie(await req('login',{login:member.login,key:member.key},''));
 const ownBefore=await data('settings-read',{});await data('settings-save',{requestId:'known-settings',scope:'user',expectedRevision:ownBefore.user.revision,value:{...ownBefore.user.value,pageSize:50,mutedCategories:['messages']}});
 assert.equal((await mf.dispatchFetch(base+'/workspace-language.mjs')).status,200);
 const r=await promisify(execFile)('python3',[join(here,'language-control-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_LANGUAGE_KEY:ownerKey,NEXT_LANGUAGE_STAFF:member.key},timeout:60000});console.log(r.stdout);
 const after=await data('settings-read',{}),staffAfter=await data('settings-read',{},staff);assert.equal(after.user.value.language,'en');assert.equal(after.user.value.pageSize,50);assert.deepEqual(after.user.value.mutedCategories,['messages']);assert.equal(after.company.value.language,'ar');assert.equal(staffAfter.user.value.language,'ar');
 console.log('PASS: actual Workerd browser language switch, isolated user preferences, unchanged owner/company/other preferences');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
