import {spawnSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),mode=process.argv[2];
const isPreview=process.env.WORKERS_CI==='1'||process.env.NEXT_PREVIEW_BUILD==='1';
function run(c,args,cwd=root){const q=spawnSync(c,args,{cwd,stdio:'inherit',shell:process.platform==='win32'});if(q.error)throw q.error;if(q.status!==0)process.exit(q.status??1);}
if(mode==='install'){
 if(isPreview)console.log('NEXT preview: native Frappe islands not installed in Worker build');
 else for(const dir of ['banking','islands'])run('corepack',['yarn','install','--frozen-lockfile'],resolve(root,dir));
}else if(mode==='build'){
 if(isPreview)run(process.execPath,[resolve(root,'portable/preview/build.mjs')]);
 else for(const dir of ['banking','islands'])run('corepack',['yarn','build'],resolve(root,dir));
}else if(mode==='native'){
 for(const dir of ['banking','islands'])run('corepack',['yarn','build'],resolve(root,dir));
}else throw Error('Unknown build command');
