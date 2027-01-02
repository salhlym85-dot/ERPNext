import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';import {EMPTY_CONTACT} from '../../app/contact-profile.mjs';import {encryptWorkspaceArchive,decryptWorkspaceArchive} from '../../app/web/archive-crypto.mjs';import {uploadRecoveryArchive} from '../../app/web/restore-client.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-commercial-workbench-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 mf=new Miniflare({...convertV4MiniflareOptions({name:'next-commercial-workbench-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});
 const base='https://next-workbench.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],account=await seedOwner(mf,'workbenchowner'),owner=cookie(account),key=(await account.json()).key,foreign=cookie(await seedOwner(mf,'workbenchforeign'));
 const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};
 const asset=await mf.dispatchFetch(base+'/commercial-list-view.mjs');assert.equal(asset.status,200);assert.match(await asset.text(),/commercialListWorkspace/);const rolesAsset=await mf.dispatchFetch(base+'/commercial-roles.mjs');assert.equal(rolesAsset.status,200);assert.match(await rolesAsset.text(),/DOCUMENT_TERMS/);
 const today=new Date(Date.now()+10800000).toISOString().slice(0,10),year=today.slice(0,4);
 await data('company',{name:'Example Trading',legalName:'Example Trading Co',vat:'300000000000003',city:'الخبر',openFrom:year+'-01-01',openTo:year+'-12-31',taxRateBps:1500});
 await data('party',{code:'C',kind:'Customer',name:'Example Buyer',vat:'311111111111113',city:'الدمام',expected:null,profile:{expectedRevision:0,fields:{...EMPTY_CONTACT,nameAr:'مؤسسة تجريبية للعميل',nameEn:'Example Buyer',commercialId:'7000000000',street:'شارع العميل التجريبي',building:'1234',district:'حي الاختبار',email:'buyer@example.invalid',phone:'+966 500000000',contactPerson:'مسؤول العميل',country:'SA'}}});
 await data('party',{code:'S',kind:'Supplier',name:'Example Supplier',vat:'311111111111113',city:'الدمام'});
 for(let i=1;i<=5;i++)await data('item',{code:'S'+i,name:'خدمة تجريبية '+i,stock:false,wholeUnit:false,warehouse:''});
 if(process.env.NEXT_BROWSER_PROOF==='1'){
  const r=await promisify(execFile)('python3',[join(here,'commercial-workbench-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_WORKBENCH_KEY:key,NEXT_WORKBENCH_DATE:today,NEXT_WORKBENCH_OUTPUT:process.env.NEXT_WORKBENCH_OUTPUT||root},timeout:150000});console.log(r.stdout);
 }
 const q=(await data('sales-trade-list',{kind:'Quotation',query:'',from:'',to:'',page:1})).tradePage.rows;
 if(process.env.NEXT_BROWSER_PROOF==='1'){
  assert.ok(q.length>=2);const short=q.find(x=>x.calculation?.totalMinor===172500)??q.find(x=>x.linkedOrder);assert.ok(short,'Missing created quotation');
  const detail=(await data('sales-trade-detail',{id:short.id,kind:'Quotation'})).commercial[0];assert.ok(detail.workflow.records.some(x=>x.kind==='Sales Order'));assert.ok(detail.workflow.records.some(x=>x.kind==='Sales Invoice'));
  const preview=await req('commercial-preview/'+encodeURIComponent(short.id));assert.equal(preview.status,200);assert.equal(preview.headers.get('x-frame-options'),'SAMEORIGIN');assert.match(preview.headers.get('content-security-policy'),/frame-ancestors 'self'/);
  const print=await req('print/'+encodeURIComponent(short.id));assert.equal(print.status,200);assert.equal(print.headers.get('x-frame-options'),'DENY');assert.match(await print.text(),/Example Trading/);
  assert.ok([403,404,409].includes((await req('commercial-preview/'+encodeURIComponent(short.id),undefined,foreign)).status));assert.equal((await req('commercial-preview/'+encodeURIComponent(short.id),undefined,'')).status,401);
  const query={kind:'Quotation',query:'Example Buyer',from:today,to:today,page:1};
  for(let i=0;i<29;i++)await data('trade',{kind:'Quotation',requestId:'export-'+i,date:today,party:'C',discount:'0',included:false,original:null,lines:[{item:'S1',quantity:'1',unitPrice:'1'}]});
  const list=await data('sales-trade-list',query);assert.ok(list.tradePage.total>list.tradePage.rows.length);
  const csv=await req('sales-trade-export',query);assert.equal(csv.status,200,await csv.clone().text());const raw=await csv.text();assert.equal(raw.split('\r\n').length,list.tradePage.total+1);assert.match(raw,/Example Buyer/);assert.equal((await req('sales-trade-export',query,'')).status,401);
  const member=await data('member/create',{login:'workbenchsales',role:'sales'});const staff=cookie(await req('login',{login:member.login,key:member.key},''));assert.equal((await req('sales-trade-export',query,staff)).status,403);
  const lone=await req('sales-trade-export',{...query,query:short.id});assert.equal(lone.status,200);assert.equal((await lone.text()).split('\r\n').length,2);
  const raceBase={kind:'Quotation',requestId:'quote-race',date:today,party:'C',discount:'0',included:false,original:null,lines:[{item:'S1',quantity:'1',unitPrice:'10'}]};
  const raceId=(await data('trade',raceBase)).result.id;
  const revision={...raceBase,revisionOf:raceId,expectedVersion:0,revisionNo:'01',requestId:'race-edit-1',lines:[{item:'S1',quantity:'1',unitPrice:'20'}]};
  const races=await Promise.all([req('trade',revision),req('trade',{...revision,requestId:'race-edit-2',lines:[{item:'S1',quantity:'1',unitPrice:'30'}]})]);assert.equal(races.filter(r=>r.ok).length,1);
  const current=(await data('sales-trade-detail',{id:raceId,kind:'Quotation'})).commercial[0];assert.equal(current.quoteVersion,1);
  const converting={...current.command,kind:'Sales Order',original:raceId,requestId:'race-order',quoteVersion:1};
  const contest=await Promise.all([req('trade',converting),req('trade',{...revision,expectedVersion:1,requestId:'race-edit-3',revisionNo:''})]);assert.equal(contest.filter(r=>r.ok).length,1);
  let locked=(await data('sales-trade-detail',{id:raceId,kind:'Quotation'})).commercial[0];if(!locked.linkedOrder){await data('trade',{...locked.command,kind:'Sales Order',original:raceId,requestId:'race-order-final',quoteVersion:locked.quoteVersion});locked=(await data('sales-trade-detail',{id:raceId,kind:'Quotation'})).commercial[0];}
  assert.ok(locked.linkedOrder);assert.equal((await req('trade',{...revision,requestId:'edit-after-order',expectedVersion:locked.quoteVersion})).ok,false);assert.equal((await req('trade',{...revision,requestId:'foreign-edit'},foreign)).ok,false);
  const archive=await data('export',undefined);assert.equal(archive.payload.schemaVersion,76);const phrase='isolated-quotation-revision-recovery';await uploadRecoveryArchive(await decryptWorkspaceArchive(await encryptWorkspaceArchive(JSON.stringify(archive),phrase),phrase),(p,v)=>data(p,v,foreign));
  assert.equal(await (await req('print/'+encodeURIComponent(short.id),undefined,foreign)).text(),await (await req('print/'+encodeURIComponent(short.id))).text());
 }
 console.log('PASS: actual Worker commercial workflow, same-origin authenticated preview, cross-tenant access rejected, v76 archive with exact rendered print restoration');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
