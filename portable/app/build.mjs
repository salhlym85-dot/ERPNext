import {cpSync,mkdirSync,rmSync,writeFileSync,readFileSync,readdirSync,existsSync} from 'node:fs';
import {resolve,dirname,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../..'),out=resolve(here,'dist');
const branch=process.env.WORKERS_CI_BRANCH;
if(process.env.WORKERS_CI==='1'&&branch!=='dot/next-portable-free-20261231')throw Error('Workspace must build only from the designated test branch');
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
cpSync(resolve(here,'web'),out,{recursive:true});
// The invoice form previews totals with the same module that posts them.
cpSync(resolve(here,'../src/exact-invoice-calculation.mjs'),resolve(out,'exact-invoice-calculation.mjs'));
const base=resolve(out,'assets/erpnext'),native=resolve(root,'erpnext/public');
for(const type of ['css','js','images'])mkdirSync(resolve(base,type),{recursive:true});
for(const f of ['next_login.css','next_login_transition.css','sumou_native_desk.css','next_internal_desk.css'])cpSync(resolve(native,'css',f),resolve(base,'css',f));
for(const f of ['next_login.js','next_login_transition.js'])cpSync(resolve(native,'js',f),resolve(base,'js',f));
cpSync(resolve(native,'images/next-theme'),resolve(base,'images/next-theme'),{recursive:true});
const theme=resolve(native,'images/next-theme');
for(const f of ['dunes.svg','NotoSansArabic-Regular.ttf','NotoSansArabic-Bold.ttf'])cpSync(resolve(theme,f),resolve(out,f));
for(let i=0;i<12;i++)cpSync(resolve(theme,'reference-icon'+i+'.svg'),resolve(out,'icon'+i+'.svg'));
const commit=process.env.WORKERS_CI_COMMIT_SHA||execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(!/^[a-f0-9]{40}$/.test(commit))throw Error('Invalid build commit');
// Every release has distinct browser cache keys, including nested lazy
// modules and archive decoders. HTML is no-store; the cached assets can
// remain fast without leaving a previous release visible after a reload.
const stamp=commit.slice(0,16),filePattern=/\.(?:js|mjs|css|svg|ttf)(?:\?[^'"\s)<>]*)?$/i;
function versioned(ref,origin){if(!filePattern.test(ref)||/^(?:https?:|data:|blob:|\/\/)/i.test(ref))return ref;const [name,query='']=ref.split('?',2),path=name.startsWith('/')?resolve(out,'.'+name):resolve(dirname(origin),name);const inside=relative(out,path);if(!inside||inside==='..'||inside.startsWith('..'+sep)||isAbsolute(inside)||!existsSync(path))return ref;const q=new URLSearchParams(query);q.delete('v');q.set('build',stamp);return name+'?'+q.toString();}
function stampFiles(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){const p=resolve(dir,entry.name);if(entry.isDirectory()){stampFiles(p);continue;}if(!/\.(?:html|css|js|mjs)$/.test(entry.name))continue;let content=readFileSync(p,'utf8');if(entry.name.endsWith('.html'))content=content.replace(/(\b(?:src|href)\s*=\s*)(['"])([^'"<>]+)\2/gi,(_,prefix,quote,ref)=>prefix+quote+versioned(ref,p)+quote);else if(entry.name.endsWith('.css'))content=content.replace(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/gi,(whole,quote,ref)=>'url('+quote+versioned(ref,p)+quote+')');else content=content.replace(/(['"])((?:\.{1,2}\/|\/)[A-Za-z0-9_./-]+\.(?:mjs|js|css|svg|ttf)(?:\?[^'"\s]*)?)\1/g,(_,quote,ref)=>quote+versioned(ref,p)+quote);writeFileSync(p,content);}}
stampFiles(out);
writeFileSync(resolve(out,'version.json'),JSON.stringify({commit,branch:branch||'local-isolated-test',mode:'workspace-development-v1',production:false})+'\n');
console.log('Built NEXT operational workspace from '+commit.slice(0,12));
