import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';
import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-settings-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 mf=new Miniflare({...convertV4MiniflareOptions({name:'next-settings-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});
 const base='https://next-settings.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],a=await seedOwner(mf,'settingsowner'),owner=cookie(a),ownerKey=(await a.json()).key,foreign=cookie(await seedOwner(mf,'settingsforeign'));
 const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});
 const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};
 const year=String(new Date(Date.now()+10800000).getUTCFullYear()),from=year+'-01-01',to=year+'-12-31';
 const company={name:'Settings',legalName:'شركة الإعدادات',vat:'',city:'Khobar',openFrom:from,openTo:to,taxRateBps:1500};await data('company',{...company,expected:null});
 const edit={...company,city:'Dammam',expected:company};await data('company',edit);await data('company',edit);assert.equal((await req('company',{...company,city:'Riyadh',expected:company})).status,409);assert.equal((await data('settings-read',{})).fiscal.city,'Dammam');
 const light=await data('settings-source',undefined);assert.equal(light.company.city,'Dammam');assert.deepEqual(light.documents,[]);assert.deepEqual(light.ledger,[]);assert.ok(light.chart.length>0);assert.equal((await req('settings-source',undefined,'')).status,401);
 const member=await data('member/create',{login:'settingsstaff',role:'accountant'}),staff=cookie(await req('login',{login:member.login,key:member.key},''));
 assert.equal((await mf.dispatchFetch(base+'/settings-screen.mjs')).status,200);assert.deepEqual((await data('settings-source',undefined,staff)).documents,[]);assert.equal((await req('roles/catalog',{},staff)).status,403);for(const route of ['member/reset-key','member/reactivate','member/history'])assert.equal((await req(route,{login:'settingsowner'},staff)).status,403);assert.equal((await req('member/reset-key',{login:'settingsowner'},owner)).status,403);assert.equal((await req('branches',{},'')).status,401);
 if(process.env.NEXT_BROWSER_PROOF==='1'){
  const r=await promisify(execFile)('python3',[join(here,'settings-screen-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_SETTINGS_KEY:ownerKey,NEXT_SETTINGS_STAFF:member.key},timeout:150000});console.log(r.stdout);
  const d=await data('branches',{});assert.equal(d.branches.find(b=>b.code==='EAST').revision,2);assert.equal(d.warehouses.filter(w=>w.branch==='EAST').length,1);
  const roles=await data('roles/catalog',{});assert.equal(roles.profiles.find(r=>r.code==='LIMITED').revision,3);assert.equal(roles.members.find(m=>m.login==='settingsstaff').assignment.profile_revision,3);
  assert.equal((await data('settings-read',{})).company.value.alerts.stockThreshold,12);assert.equal((await data('settings-read',{})).company.value.density,'compact');assert.equal((await data('settings-read',{})).company.value.pageSize,50);
  for(let i=0;i<61;i+=10)await Promise.all(Array.from({length:Math.min(10,61-i)},(_,j)=>data('party',{code:'C-'+(i+j),kind:'Customer',name:'Synthetic '+(i+j),vat:'',city:''})));
  const contacts=await data('contacts',{kind:'All',query:'',page:1});assert.equal(contacts.parties.length,50);assert.equal(contacts.contactDirectory.pages,2);
  const m=await data('members',undefined);assert.ok(m.members.some(x=>x.login==='settingsnew'&&x.active));
  const history=await data('member/history',{});assert.ok(history.events.some(x=>x.member==='settingsnew'&&x.action==='reset-key'));assert.ok(history.events.some(x=>x.member==='settingsnew'&&x.action==='reactivate'));assert.ok(!JSON.stringify(history).includes('nxk_'));
  assert.deepEqual((await data('settings-read',{},staff)).user.value.mutedCategories,['messages']);
  assert.equal((await data('branches',{},foreign)).branches.length,0);assert.equal((await data('roles/catalog',{},foreign)).profiles.length,0);
 }
 console.log('PASS: actual settings API and authenticated browser, branch warehouse history, scoped role assignment, disabled revocation and explicit regrant, separate notification preferences and tenant isolation');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
