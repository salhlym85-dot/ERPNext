import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'alert-perf-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'notification-sequence-fixture.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});mf=new Miniflare({...convertV4MiniflareOptions({name:'notification-sequence',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});
 const auth=await seedOwner(mf,'alertperf'),own=await auth.json(),ns=await mf.getDurableObjectNamespace('WORKSPACE'),stub=ns.get(ns.idFromName(own.tenant)),actor={tenant:own.tenant,role:'owner',login:'alertperf'};
 const fixture=async(path,v={})=>{const r=await stub.fetch('https://fixture/'+path,{method:'POST',body:JSON.stringify({actor,...v})});assert.ok(r.ok,await r.clone().text());return r.json();};

 await fixture('sequence-init');for(let i=0;i<1000;i+=100)assert.equal((await fixture('sequence-history',{start:i,count:100})).count,100);
 const r=await fixture('sequence-proof');
 for(const x of Object.values(r.comparisons)){assert.equal(x.before.result,x.after.result);assert.ok(x.after.rowsRead<x.before.rowsRead*.01,JSON.stringify(x));}
 assert.equal(r.emitted,r.comparisons.z_notice.after.result);assert.equal(r.mark,r.comparisons.z_notice_state.after.result);assert.ok(r.replayed&&r.markReplay);
 console.log(JSON.stringify(r));
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
