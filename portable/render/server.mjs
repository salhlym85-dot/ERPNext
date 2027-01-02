import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {readFileSync,statSync} from 'node:fs';
import {resolve,relative,extname,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareDemoDirectory,createSQLiteRuntime} from './sqlite-runtime.mjs';
import {worker} from './load-worker.mjs';
import {createPostgresRuntime} from './postgres-runtime.mjs';
const assetRoot=fileURLToPath(new URL('../app/dist/',import.meta.url));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp'};
function assets(){return {fetch(request){try{const path=decodeURIComponent(new URL(request.url).pathname),file=resolve(assetRoot,'.'+path),rel=relative(assetRoot,file);if(!rel||rel.startsWith('..')||isAbsolute(rel)||!statSync(file).isFile())return new Response(null,{status:404});return new Response(readFileSync(file),{headers:{'Content-Type':MIME[extname(file)]??'application/octet-stream'}});}catch{return new Response(null,{status:404});}}};}
export async function startDemoServer(config=process.env){
 if(config.NEXT_RENDER_DEMO_ONLY!=='1')throw Error('Set NEXT_RENDER_DEMO_ONLY=1; production storage has not been enabled');
 if(!/^[a-f0-9]{64}$/.test(config.NEXT_DEVELOPER_KEY??''))throw Error('NEXT_DEVELOPER_KEY must be a private 64-character lowercase hexadecimal secret');
 const port=Number(config.PORT??10000);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
 const origin=new URL(config.RENDER_EXTERNAL_URL??config.NEXT_PUBLIC_ORIGIN??'http://127.0.0.1:'+port);
 if(origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password||origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname)))throw Error('Invalid public origin');
 if(config.RENDER==='true'&&origin.protocol!=='https:')throw Error('Render HTTPS origin required');
 // Fail early when Build Command has not been run.
 JSON.parse(readFileSync(resolve(assetRoot,'version.json'),'utf8'));
 const pgMode=Boolean(config.DATABASE_URL);
 const nativeVault=config.NEXT_RENDER_NATIVE_VAULT==='1';
 if(config.NEXT_RENDER_NATIVE_VAULT!==undefined&&!['0','1'].includes(config.NEXT_RENDER_NATIVE_VAULT))throw Error('Invalid native vault setting');
 if(nativeVault&&!pgMode)throw Error('Native vault requires PostgreSQL');
 if(config.RENDER==='true'&&!pgMode)throw Error('DATABASE_URL is required on Render; ephemeral financial data are prohibited');
 const root=pgMode?null:prepareDemoDirectory(config.NEXT_DATA_DIR);
 // The 64 MiB PostgreSQL image also contains isolated snapshot/replay data.
 // Expose a conservative tested business and encrypted vault budget for this
 // preview, leaving room for two copies and SQLite indexes during recovery.
 const env={NEXT_APP_MODE:'workspace-development-v1',NEXT_DEVELOPER_KEY:config.NEXT_DEVELOPER_KEY,ASSETS:assets(),...(pgMode?{NEXT_RUNTIME_ARCHIVE_BUDGET:20*1024*1024,NEXT_RUNTIME_VAULT_BUDGET:28*1024*1024}:{})};
 const classes={directory:worker.WorkspaceDirectory,workspace:worker.OperationalWorkspace};
 const runtime=pgMode?await createPostgresRuntime({connectionString:config.DATABASE_URL,space:config.NEXT_DB_NAMESPACE,classes,env,nativeVault}):createSQLiteRuntime(root,classes,env);
 env.DIRECTORY=runtime.namespace('directory');env.WORKSPACE=runtime.namespace('workspace');
 let inFlight=0;const waiting=[];
 function acquire(req){if(inFlight<4){inFlight++;return Promise.resolve(true);}if(waiting.length>=128)return Promise.resolve(false);
  return new Promise(resolve=>{const entry={req,resolve,timer:null};entry.timer=setTimeout(()=>{const index=waiting.indexOf(entry);if(index>=0)waiting.splice(index,1);resolve(false);},45000);entry.timer.unref();waiting.push(entry);});
 }
 function release(){inFlight--;while(waiting.length){const e=waiting.shift();clearTimeout(e.timer);if(e.req.aborted||e.req.destroyed){e.resolve(false);continue;}inFlight++;e.resolve(true);break;}}
 const server=createServer(async(req,res)=>{
  if(!await acquire(req)){if(!res.destroyed){res.writeHead(503,{'Retry-After':'1','Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:'Please retry shortly'}));}return;}
  try{
   if(!req.url?.startsWith('/')||req.url.startsWith('//')){res.writeHead(400);res.end();return;}
   const url=new URL(origin.origin+req.url);
   if(url.origin!==origin.origin){res.writeHead(400);res.end();return;}
   // The free Render demo must not provision customer accounts or activate subscriptions.
   if(req.method==='POST'&&['/api/platform/owner','/api/platform/subscription','/api/platform/owner-key'].includes(url.pathname)){res.writeHead(403,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:'Synthetic demo only; customer provisioning disabled'}));return;}
   const headers=new Headers();for(let i=0;i<req.rawHeaders.length;i+=2)headers.append(req.rawHeaders[i],req.rawHeaders[i+1]);
   const method=req.method??'GET',request=new Request(url,{method,headers,...(!['GET','HEAD'].includes(method)?{body:Readable.toWeb(req),duplex:'half'}:{})});
   const response=await worker.default.fetch(request,env);
   res.statusCode=response.status;for(const [k,v] of response.headers)if(k!=='set-cookie')res.setHeader(k,v);
   const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);
   res.setHeader('X-NEXT-Hosting',pgMode?'render-postgres-synthetic':'render-synthetic-demo');
   if(response.body)await pipeline(Readable.fromWeb(response.body),res);else res.end();
  }catch{if(!res.headersSent)res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});if(!res.destroyed)res.end(JSON.stringify({ok:false,error:'Request outcome unconfirmed'}));}finally{release();}
 });
 try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'0.0.0.0',resolve);});}catch(e){await runtime.close();throw e;}
 return {server,origin:origin.origin,root,async close(){await new Promise(r=>server.close(r));await runtime.close();}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const app=await startDemoServer();console.log('NEXT synthetic demo listening on PORT '+app.server.address().port+'; no production data');
 let closing=false;const shutdown=async()=>{if(closing)return;closing=true;await app.close();process.exit(0);};process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
}
