import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import pg from './node_modules/pg/lib/index.js';
import {startDemoServer} from './server.mjs';
import {createPostgresRuntime} from './postgres-runtime.mjs';
import {worker} from './load-worker.mjs';
import {registerWorkspace,initializeDirectoryProtection} from '../app/directory.mjs';
import {durableStore} from '../src/do-store.mjs';
const url=process.env.NEXT_TEST_DATABASE_URL;
assert.ok(url&&['localhost','127.0.0.1'].includes(new URL(url).hostname),'Use an isolated loopback PostgreSQL test cluster only');
const space='bizmind_test_'+randomBytes(6).toString('hex'),key=randomBytes(32).toString('hex');
const pool=new pg.Pool({connectionString:url,max:2});
const cfg=port=>({NEXT_RENDER_DEMO_ONLY:'1',NEXT_DEVELOPER_KEY:key,PORT:String(port),NEXT_PUBLIC_ORIGIN:'http://127.0.0.1:'+port,DATABASE_URL:url,NEXT_DB_NAMESPACE:space});
let app,second;
const request=(app,path,input,cookie='')=>fetch(app.origin+'/api/'+path,{method:input===undefined?'GET':'POST',headers:{...(cookie?{Cookie:cookie}:{}),...(input===undefined?{}:{Origin:app.origin,'Content-Type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});
const json=async(...args)=>{const r=await request(...args);assert.equal(r.status,200,args[1]+' '+await r.clone().text());return r.json();};
const cookies=r=>r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
try{
 // Seed independent test owners through internal object binding only;
 // no public provisioning route is added to the hosted demo.
 class FixtureDirectory extends worker.WorkspaceDirectory{
  async fetch(r){if(r.url!=='https://fixture/seed')return super.fetch(r);const db=durableStore(this.ctx.storage);initializeDirectoryProtection(db);return Response.json(await registerWorkspace(db,await r.json()));}
 }
 const fixtureEnv={},fixture=await createPostgresRuntime({connectionString:url,space,classes:{directory:FixtureDirectory,workspace:worker.OperationalWorkspace},env:fixtureEnv});
 fixtureEnv.DIRECTORY=fixture.namespace('directory');fixtureEnv.WORKSPACE=fixture.namespace('workspace');
 const accounts={};for(const login of ['browserowner','browserrecover','browserfiscal','browserfiscalrecover','isolatedowner']){const r=await fixtureEnv.DIRECTORY.getByName('workspace-accounts-v1').fetch('https://fixture/seed',{method:'POST',body:JSON.stringify({login})});accounts[login]=await r.json();}
 await fixture.close();
 app=await startDemoServer(cfg(18081));second=await startDemoServer(cfg(18082));
 assert.equal((await request(app,'register',{login:'publicowner'})).status,404);
 assert.equal((await request(app,'platform/owner',{login:'blockedowner'})).status,403);
 assert.equal((await request(app,'state')).status,401);
 assert.equal((await fetch(app.origin+'/api/login',{method:'POST',headers:{Origin:'https://foreign.invalid','Content-Type':'application/json'},body:JSON.stringify({login:'platform-developer',key})})).status,403);
 const logins=await Promise.all([app,second].map(x=>request(x,'login',{login:'platform-developer',key})));
 for(const r of logins){assert.equal(r.status,200,await r.clone().text());assert.equal(r.headers.getSetCookie().length,2);assert.ok(r.headers.getSetCookie().every(x=>x.includes('Secure')&&x.includes('HttpOnly')));}
 const cookie=cookies(logins[0]),cookie2=cookies(logins[1]),before=await json(app,'state',undefined,cookie),b2=await json(second,'state',undefined,cookie2);
 assert.equal(before.user.tenant,b2.user.tenant);assert.equal(before.documents.length,b2.documents.length);assert.equal(before.ledger.reduce((n,x)=>n+x.debit-x.credit,0),0);
 const other=cookies(await request(app,'login',{login:'isolatedowner',key:accounts.isolatedowner.key}));assert.equal((await json(app,'state',undefined,other)).documents.length,0);
 const date=new Date(Date.now()+10800000).toISOString().slice(0,10),cmd={requestId:'pg-race-invoice',kind:'Sales Invoice',date,party:'DEMO-C1',lines:[{item:'DEMO-SVC',quantity:'2',unitPrice:'100'}],included:false,discount:'0'};
 const t=Date.now();const replies=await Promise.all(Array.from({length:100},(_,i)=>request(i%2?second:app,'invoice',cmd,i%2?cookie2:cookie)));console.log('100 simultaneous requests ms',Date.now()-t);
 for(const v of replies)assert.equal(v.status,200,await v.clone().text());
 const results=await Promise.all(replies.map(x=>x.json()));assert.equal(new Set(results.map(x=>x.result.id)).size,1);
 const after=await json(app,'state',undefined,cookie);assert.equal(after.documents.length,before.documents.length+1);assert.equal(after.ledger.reduce((n,x)=>n+x.debit-x.credit,0),0);
 const uniqueStarted=Date.now(),uniqueReplies=await Promise.all(Array.from({length:100},(_,i)=>request(i%2?second:app,'invoice',{...cmd,requestId:'pg-unique-invoice-'+i},i%2?cookie2:cookie)));
 for(const r of uniqueReplies)assert.equal(r.status,200,await r.clone().text());
 const unique=await Promise.all(uniqueReplies.map(r=>r.json()));assert.equal(new Set(unique.map(x=>x.result.id)).size,100);
 const afterUnique=await json(second,'state',undefined,cookie2);assert.equal(afterUnique.documents.length,after.documents.length+100);assert.equal(afterUnique.ledger.reduce((n,x)=>n+x.debit-x.credit,0),0);
 console.log('100 simultaneous distinct invoices ms',Date.now()-uniqueStarted);
 // Fail an actual PostgreSQL page write after local engine execution.
 await pool.query("CREATE OR REPLACE FUNCTION next_test_reject_page() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.space LIKE 'bizmind_test_%' AND current_setting('application_name',true) IS DISTINCT FROM 'allow-test' THEN RAISE EXCEPTION 'synthetic test write failure'; END IF; RETURN NEW; END $$");
 await pool.query("CREATE TRIGGER next_test_reject_page BEFORE INSERT OR UPDATE ON next_runtime_page FOR EACH ROW EXECUTE FUNCTION next_test_reject_page()");
 const failed=await request(app,'party',{code:'PG-FAIL',kind:'Customer',name:'Synthetic fail',vat:'',city:''},cookie);assert.equal(failed.status,503);
 await pool.query('DROP TRIGGER next_test_reject_page ON next_runtime_page');await pool.query('DROP FUNCTION next_test_reject_page()');
 assert.ok(!(await json(second,'state',undefined,cookie2)).parties.some(x=>x.code==='PG-FAIL'));
 const good=await json(app,'party',{code:'PG-RETRY',kind:'Customer',name:'Synthetic retry',vat:'',city:''},cookie);assert.equal(good.result.code,'PG-RETRY');
 const committed=await json(app,'state',undefined,cookie);
 await app.close();app=null;await second.close();second=null;
 app=await startDemoServer(cfg(18081));
 const recovered=await json(app,'state',undefined,cookie);
 assert.deepEqual(recovered.documents,committed.documents);assert.deepEqual(recovered.ledger,committed.ledger);assert.ok(recovered.parties.some(p=>p.code==='PG-RETRY'));assert.equal(recovered.user.tenant,committed.user.tenant);
 if(process.env.NEXT_BROWSER_PROOF==='1'){
  const args={env:{...process.env,NEXT_LOCAL_FIXTURES:JSON.stringify(Object.fromEntries(Object.entries(accounts).map(([k,v])=>[k,v.key]))),NEXT_LAB_TEST_KEY:key},timeout:420000,maxBuffer:4*1024*1024};
  const browser=await promisify(execFile)('python3',[fileURLToPath(new URL('../test/workerd/workspace-browser.py',import.meta.url)),app.origin],args);console.log(browser.stdout);
  const brand=await promisify(execFile)('python3',[fileURLToPath(new URL('./brand-browser.py',import.meta.url)),app.origin],args);console.log(brand.stdout);
 }
 console.log('POSTGRES PASS: actual PostgreSQL, isolated owners, developer-only lab, 100 repeated concurrent issuance requests, 1 invoice; 100 distinct concurrent invoices; balanced ledger, rejected PG write never acknowledged, restart parity.');
}finally{
 await app?.close();await second?.close();
 await pool.query('DROP TRIGGER IF EXISTS next_test_reject_page ON next_runtime_page').catch(()=>{});
 await pool.query('DROP FUNCTION IF EXISTS next_test_reject_page()').catch(()=>{});
 await pool.end();
}
