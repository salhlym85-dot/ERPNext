// Runs old and new worker bundles against the same isolated persisted DO.
// The pinned baseline must be present in the checkout. No hosted account.
import {readFileSync,mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..');
const baseline='ee985bd609f59b9db2ff95fc29dcedb8fa2d59ae';
const root=mkdtempSync(join(tmpdir(),'next-posting-migration-'));
const legacy=join(root,'legacy'),v1=join(root,'v1'),v2=join(root,'v2'),v5=join(root,'v5'),v6=join(root,'v6'),v7=join(root,'v7'),v8=join(root,'v8'),v9=join(root,'v9'),v10=join(root,'v10'),persist=join(root,'persist');
mkdirSync(legacy);mkdirSync(v1);mkdirSync(v2);mkdirSync(v5);mkdirSync(v6);mkdirSync(v7);mkdirSync(v8);mkdirSync(v9);mkdirSync(v10);mkdirSync(persist);
let mf;
try{
 const tar=join(root,'legacy.tar');
 writeFileSync(tar,execFileSync('git',['archive','--format=tar',baseline,'portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',legacy]);
 writeFileSync(tar,execFileSync('git',['archive','--format=tar','70ecf82d1c29a734b6f4193c3da21e87952a5424','portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',v1]);
 writeFileSync(tar,execFileSync('git',['archive','--format=tar','f26e100dc9a16f30a02ac86b8f8596dcfc1782a3','portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',v2]);
 writeFileSync(tar,execFileSync('git',['archive','--format=tar','5d67d05a951436a9bd2a65f3c243804ad24e11f6','portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',v5]);
 writeFileSync(tar,execFileSync('git',['archive','--format=tar','11e5385e109cea0f6d241fd7b91d6018a3898252','portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',v6]);
 writeFileSync(tar,execFileSync('git',['archive','--format=tar','7899ad6308b2cafd48a9df9a600d66805e507fff','portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',v7]);
 writeFileSync(tar,execFileSync('git',['archive','--format=tar','b575b1835bf8fd846244f3859608a879b666d9f9','portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',v8]);
 writeFileSync(tar,execFileSync('git',['archive','--format=tar','0eb3f72bdac8a2ac11973ad44c80d3a6c1378182','portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',v9]);
 writeFileSync(tar,execFileSync('git',['archive','--format=tar','864412198736f6e64361de265aa3b27d3eb0879c','portable'],{cwd:repo,maxBuffer:32*1024*1024}));
 execFileSync('tar',['-xf',tar,'-C',v10]);
 const paths=[join(legacy,'portable/test/workerd/worker.mjs'),join(v1,'portable/test/workerd/worker.mjs'),join(v2,'portable/test/workerd/worker.mjs'),join(v5,'portable/test/workerd/worker.mjs'),join(v6,'portable/test/workerd/worker.mjs'),join(v7,'portable/test/workerd/worker.mjs'),join(v8,'portable/test/workerd/worker.mjs'),join(v9,'portable/test/workerd/worker.mjs'),join(v10,'portable/test/workerd/worker.mjs'),join(here,'worker.mjs')];
 const bundles=[];
 for(let i=0;i<paths.length;i++){
  const out=join(root,`worker-${i}.mjs`);
  await build({entryPoints:[paths[i]],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],loader:{'.pdf':'binary'},outfile:out});bundles.push(readFileSync(out,'utf8'));
 }
 function start(i){
  const opts=convertV4MiniflareOptions({name:'next-portable-synthetic-proof',modules:true,script:bundles[i],compatibilityDate:'2026-12-31',durableObjects:{REFERENCE:{className:'ReferenceProof',useSQLite:true}},bindings:{LOCAL_PROOF:'local-synthetic-only'},cf:false});
  return new Miniflare({...opts,resourcePersistencePath:persist});
 }
 async function get(route){
  const res=await mf.dispatchFetch(`http://127.0.0.1:8796/${route}`),body=await res.text();assert.equal(res.status,200,body);
  const result=JSON.parse(body);assert.equal(result.state,'PASS');return result;
 }
 const routes=['fifo-proof','posting-proof','returns-proof'];
 mf=start(0);const before=await Promise.all(routes.map(get));console.log('LEGACY',JSON.stringify(before));await mf.dispose();mf=undefined;
 mf=start(1);const intermediate=await Promise.all(routes.map(get));assert.deepEqual(intermediate,before);
 const multi=await get('multiline-service-proof');assert.deepEqual(multi,{state:'PASS',checked:8,documents:8,gl:24,ple:8,stock:0,rollback:true});
 assert.equal((await get('migration-proof')).version,1);await mf.dispose();mf=undefined;
 mf=start(2);const midV2=await Promise.all(routes.map(get));assert.deepEqual(midV2,before);
 assert.equal((await get('migration-proof')).version,2);const oldProof=await get('native-multiline-proof');await mf.dispose();mf=undefined;
 mf=start(3);const midV5=await Promise.all(routes.map(get));assert.deepEqual(midV5,before);assert.equal((await get('migration-proof')).version,5);assert.deepEqual(await get('native-multiline-proof'),oldProof);await mf.dispose();mf=undefined;
 mf=start(4);const midV6=await Promise.all(routes.map(get));assert.deepEqual(midV6,before);assert.equal((await get('migration-proof')).version,6);assert.deepEqual(await get('native-multiline-proof'),oldProof);await mf.dispose();mf=undefined;
 mf=start(5);const midV7=await Promise.all(routes.map(get));assert.deepEqual(midV7,before);assert.equal((await get('migration-proof')).version,7);assert.deepEqual(await get('native-multiline-proof'),oldProof);await mf.dispose();mf=undefined;
 mf=start(6);const midV8=await Promise.all(routes.map(get));assert.deepEqual(midV8,before);assert.equal((await get('migration-proof')).version,8);assert.deepEqual(await get('native-multiline-proof'),oldProof);await mf.dispose();mf=undefined;
 mf=start(7);const midV9=await Promise.all(routes.map(get));assert.deepEqual(midV9,before);assert.equal((await get('migration-proof')).version,9);assert.deepEqual(await get('native-multiline-proof'),oldProof);await mf.dispose();mf=undefined;
 mf=start(8);const midV10=await Promise.all(routes.map(get));assert.deepEqual(midV10,before);assert.equal((await get('migration-proof')).version,10);assert.deepEqual(await get('native-multiline-proof'),oldProof);await mf.dispose();mf=undefined;
 mf=start(9);const after=await Promise.all(routes.map(get));assert.deepEqual(after,before);console.log('UPGRADED V0 -> V1 -> V2 -> V3 -> V4 -> V5 -> V6 -> V7 -> V8 -> V9 -> V10 -> V11',JSON.stringify(after));
 assert.deepEqual(await get('multiline-service-proof'),multi);console.log('MULTILINE',JSON.stringify(multi));
 const migration=await get('migration-proof');assert.deepEqual(migration,{state:'PASS',version:11,legacyDocuments:4,legacySnapshots:4,missingSnapshotRejected:true});console.log('MIGRATION',JSON.stringify(migration));
 assert.deepEqual(await get('return-calculation-proof'),{state:'PASS',notes:3});console.log('NATIVE SIGNED RETURN CALCULATION PASS');
 const proof=await get('native-multiline-proof');assert.deepEqual(proof,oldProof);assert.deepEqual(proof,{state:'PASS',documents:7,gl:28,ple:7,stock:15,queues:15});console.log('NATIVE POSTED',JSON.stringify(proof));
 const notes=await get('native-multiline-return-proof');assert.equal(notes.notes,3);assert.equal(notes.links,5);assert.equal(notes.documents,7);console.log('NATIVE LINKED NOTES',JSON.stringify(notes));
 const replay=await Promise.all(Array.from({length:100},()=>get('native-multiline-replay')));assert.ok(replay.every(r=>r.replayed&&r.documents===7&&r.stock===15&&r.gl===28));console.log('100 CONCURRENT INVOICE REPLAY PASS');
 const replays=await Promise.all(Array.from({length:100},()=>get('native-multiline-return-replay')));assert.ok(replays.every(r=>r.replayed&&r.documents===7&&r.notes===3&&r.links===5));console.log('100 CONCURRENT NOTE REPLAY PASS');
 await mf.dispose();mf=undefined;
 mf=start(9);assert.deepEqual(await get('native-multiline-return-proof'),notes);assert.deepEqual(await get('native-multiline-proof'),proof);assert.deepEqual(await get('multiline-service-proof'),multi);assert.deepEqual(await get('migration-proof'),migration);console.log('RESTART',JSON.stringify(migration));
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
