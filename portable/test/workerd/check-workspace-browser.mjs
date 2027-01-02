import {seedOwner,browserAccounts} from './fixture-owner.mjs';
import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app');
const root=mkdtempSync(join(tmpdir(),'next-workspace-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});
 const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 function start(){return new Miniflare({...convertV4MiniflareOptions({name:'next-workspace-test',https:false,modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});}

 mf=start();
 {const url=String(await mf.ready).replace('0.0.0.0','127.0.0.1');const r=await promisify(execFile)('python3',[join(here,'workspace-browser.py'),url],{env:await browserAccounts(mf,'browserowner','browserrecover','browserfiscal','browserfiscalrecover'),cwd:repo,maxBuffer:1024*1024,timeout:360000});console.log(r.stdout);}
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
