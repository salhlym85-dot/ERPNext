import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';import {createHash} from 'node:crypto';
import {workspaceArchiveFrames,restoreArchiveFile} from '../../app/web/archive-stream-file.mjs';import {retryArchiveCall} from '../../app/web/archive-stream-client.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-customer-po-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 mf=new Miniflare({...convertV4MiniflareOptions({name:'next-customer-po',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});
 const base='https://next-evidence.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],o=await seedOwner(mf,'customerpoowner'),owner=cookie(o),key=(await o.json()).key,foreign=cookie(await seedOwner(mf,'customerpoforeign')),recovery=cookie(await seedOwner(mf,'customerporecover'));
 const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});
 const data=async(p,v,c=owner)=>{const r=await req(p,v,c);if(!r.ok){const e=Error(p+' '+r.status+' '+await r.text());e.definitive=r.status<500;throw e;}return r.json();};
 const date=new Date(Date.now()+10800000).toISOString().slice(0,10),year=date.slice(0,4);
 await data('company',{name:'Evidence',legalName:'Evidence Ltd',vat:'',city:'Khobar',openFrom:year+'-01-01',openTo:year+'-12-31',taxRateBps:1500});
 await data('party',{code:'C',kind:'Customer',name:'Synthetic Buyer',vat:'',city:'Khobar'});await data('item',{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 // The customer's PO reaches the order after conversion, then follows its invoice, search, delivery and encrypted recovery.
 const activity={type:'Services',scope:'Maintenance',acceptance:'',billing:'completion'},body={date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'100'}],discount:'0',included:false,activity};
 const quote=(await data('trade',{...body,requestId:'q',kind:'Quotation',original:null})).result.id,order=(await data('trade',{...body,requestId:'o',kind:'Sales Order',original:quote})).result.id;
 const bytes=Buffer.from('%PDF-1.4\n% synthetic PO\n%%EOF'),evidenceId=(await data('commercial-evidence-upload',{requestId:'po-file',order,flow:'trade',purpose:'CustomerPO',name:'PO.pdf',data:bytes.toString('base64')})).result.id;
 const v={kind:'Sales Order',order,requestId:'po',customerPO:{number:'PO-7788',date,evidenceId}};
 const repeats=await Promise.all(Array.from({length:20},()=>data('trade',v)));assert.equal(new Set(repeats.map(r=>r.result.id)).size,1);assert.equal(repeats.filter(r=>!r.result.replayed).length,1);
 assert.notEqual((await req('trade',{...v,customerPO:{...v.customerPO,number:'OTHER'}})).status,200);assert.notEqual((await req('trade',{...v,requestId:'foreign'},foreign)).status,200);assert.notEqual((await req('trade',{...v,requestId:'anonymous'},'')).status,200);
 const bill=(await data('service-progress',{requestId:'bill',order,date,reference:'Completion',evidenceId,lines:[{lineIndex:0,netMinor:10000}]})).result,list=(activityName,c=owner)=>data('sales-list',{kind:'All',status:'All',query:'PO-7788',from:'',to:'',page:1,activity:activityName},c);
 assert.deepEqual((await list('Services')).salesPage.rows.map(r=>r.id),[bill.id]);assert.deepEqual((await list('EquipmentRental')).salesPage.rows,[]);
 const cycle=async c=>(await data('sales-trade-detail',{kind:'Quotation',id:quote},c)).commercial[0].cycle,before=await cycle(owner);assert.equal(before.customerPO,'PO-7788');assert.equal(before.billedMinor,11500);
 assert.equal((await data('sales-delivery',{activity:'All',stage:'All',query:'',page:1})).deliveryPage.total,0);
 console.log('WORKER PASS: customer PO on order, 20 same-request retries, tenant isolation, activity register and quotation cycle');
 const snapshot=await data('stream-export-begin',{});assert.equal(snapshot.manifest.schemaVersion,91);assert.equal(snapshot.manifest.counts.w_customer_po,1);
 async function* source(){let offset=0;while(offset!==null){const r=await req('stream-export-range',{id:snapshot.id,offset});assert.equal(r.status,200);yield new Uint8Array(await r.arrayBuffer());const next=r.headers.get('X-NEXT-Snapshot-Next');offset=next==='end'?null:Number(next);}}
 const call=(p,v)=>retryArchiveCall((p,v)=>data(p,v,recovery),p,v),pass='synthetic-customer-po-recovery';
 const recovered=await restoreArchiveFile(workspaceArchiveFrames(snapshot.manifest,source(),pass),{pass},{begin:v=>call('stream-restore-begin',v),stage:v=>call('stream-restore-chunk',{job:v.job,part:v.part,data:Buffer.from(v.bytes).toString('base64')}),complete:async v=>{await call('stream-restore-validate',{job:v.job});return call('stream-restore-commit',{job:v.job});},abort:async()=>{}});
 assert.ok(recovered.result);await data('stream-export-abort',{id:snapshot.id});
 assert.deepEqual(await cycle(recovery),before);assert.deepEqual((await list('Services',recovery)).salesPage.rows.map(r=>r.id),[bill.id]);
 const file=await req('commercial-evidence-download?id='+evidenceId,undefined,recovery);assert.equal(file.status,200);assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
 console.log('WORKER PASS: v91 encrypted stream export and replay keeps the customer PO, its file and the sales cycle');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
