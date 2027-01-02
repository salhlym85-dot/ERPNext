import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
const db=process.env.NEXT_TEST_DATABASE_URL;assert.ok(db&&['localhost','127.0.0.1'].includes(new URL(db).hostname),'Disposable loopback PG only');
const space='bizmind_crash_'+randomBytes(6).toString('hex'),key=randomBytes(32).toString('hex'),application='crash_'+randomBytes(8).toString('hex'),u=new URL(db);u.searchParams.set('application_name',application);const pool=new pg.Pool({connectionString:db,max:2});
const origin='http://127.0.0.1:18081',sleep=ms=>new Promise(r=>setTimeout(r,ms));let child,proxy;
async function start(){child=spawn(process.execPath,[fileURLToPath(new URL('./server.mjs',import.meta.url))],{env:{...process.env,NEXT_RENDER_DEMO_ONLY:'1',NEXT_DEVELOPER_KEY:key,PORT:'18081',NEXT_PUBLIC_ORIGIN:origin,DATABASE_URL:u.href,NEXT_DB_NAMESPACE:space},stdio:['ignore','pipe','pipe']});let log='';child.stdout.on('data',x=>log+=x);child.stderr.on('data',x=>log+=x);for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Worker failed: '+log);try{if((await fetch(origin+'/api/version')).ok)return;}catch{}await sleep(100);}throw Error('Worker did not start');}
async function kill(){if(!child)return;const p=child;child=null;const end=once(p,'exit');p.kill('SIGKILL');await end;}
const req=(p,v,c='')=>fetch(origin+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});
const data=async(p,v,c)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};
try{
 await start();const r=await req('login',{login:'platform-developer',key});assert.equal(r.status,200);const c=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),before=await data('state',undefined,c),day=new Date(Date.now()+10800000).toISOString().slice(0,10);
 const command={requestId:'crash-before-commit',kind:'Sales Invoice',date:day,party:'DEMO-C1',lines:[{item:'DEMO-SVC',quantity:'2',unitPrice:'100'}],included:false,discount:'0'};
 // Pause an actual PostgreSQL page UPDATE after the engine ran, before COMMIT.
 await pool.query(`CREATE FUNCTION next_crash_pause_page() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.space='${space}' AND NEW.kind='workspace' THEN PERFORM pg_sleep(5); END IF; RETURN NEW; END $$`);
 await pool.query('CREATE TRIGGER next_crash_pause_page BEFORE INSERT OR UPDATE ON next_runtime_page FOR EACH ROW EXECUTE FUNCTION next_crash_pause_page()');
 const pending=req('invoice',command,c).then(x=>({status:x.status}),()=>({disconnected:true}));let pid;for(let i=0;i<100&&!pid;i++){const q=await pool.query("SELECT pid FROM pg_stat_activity WHERE application_name=$1 AND wait_event='PgSleep'",[application]);pid=q.rows[0]?.pid;if(!pid)await sleep(50);}assert.ok(pid,'Actual PostgreSQL paused write not observed');await kill();assert.deepEqual(await pending,{disconnected:true});
 // Killing the process closes its socket; cancel the test sleep explicitly so
 // the isolated server rolls back promptly, not a production operation.
 await pool.query('SELECT pg_terminate_backend($1)',[pid]);await pool.query('DROP TRIGGER next_crash_pause_page ON next_runtime_page');await pool.query('DROP FUNCTION next_crash_pause_page()');
 await start();const afterCrash=await data('state',undefined,c);assert.deepEqual(afterCrash.documents,before.documents);assert.deepEqual(afterCrash.ledger,before.ledger);const first=(await data('invoice',command,c)).result;assert.ok(first.id);console.log('SIGKILL while real PG page write active: rollback, retry recorded exactly once');
 // A transport loss after COMMIT: proxy obtains real successful response but
 // the client socket closes without receiving it. Do not invent success.
 const cmd={...command,requestId:'lost-response-after-commit'};let observed;
 proxy=createServer(async(q,s)=>{try{const parts=[];for await(const x of q)parts.push(x);const response=await fetch(origin+'/api/invoice',{method:'POST',headers:{Origin:origin,Cookie:c,'Content-Type':'application/json'},body:Buffer.concat(parts)});observed={status:response.status,body:await response.json()};s.destroy();}catch{ s.destroy(); }});await new Promise(r=>proxy.listen(18082,'127.0.0.1',r));await assert.rejects(fetch('http://127.0.0.1:18082/',{method:'POST',body:JSON.stringify(cmd)}));assert.equal(observed.status,200);await new Promise(r=>proxy.close(r));proxy=null;await kill();await start();const replay=(await data('invoice',cmd,c)).result;assert.equal(replay.id,observed.body.result.id);assert.notEqual(replay.id,first.id);const after=await data('state',undefined,c);assert.equal(after.documents.length,before.documents.length+2);assert.equal(after.ledger.reduce((n,l)=>n+l.debit-l.credit,0),0);console.log('Lost committed response + SIGKILL + restart: same invoice ID, exactly two distinct documents and balanced ledger');
}finally{if(proxy)await new Promise(r=>proxy.close(r));await kill();await pool.query('DROP TRIGGER IF EXISTS next_crash_pause_page ON next_runtime_page').catch(()=>{});await pool.query('DROP FUNCTION IF EXISTS next_crash_pause_page()').catch(()=>{});await pool.end();}
