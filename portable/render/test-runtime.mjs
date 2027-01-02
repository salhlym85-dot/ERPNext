import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import {createPostgresRuntime} from './postgres-runtime.mjs';
const url=process.env.NEXT_TEST_DATABASE_URL;
assert.ok(url&&['localhost','127.0.0.1'].includes(new URL(url).hostname),'Use a disposable loopback PostgreSQL test cluster only');
const space='bizmind_runtime_'+randomBytes(6).toString('hex'),pool=new pg.Pool({connectionString:url,max:2});
class Fixture {
 constructor(ctx){this.s=ctx.storage;this.db=this.s.db;this.db.exec('CREATE TABLE IF NOT EXISTS runs(n INTEGER PRIMARY KEY); CREATE TABLE IF NOT EXISTS payload(id INTEGER PRIMARY KEY, data BLOB)');}
 async fetch(r){const p=new URL(r.url).pathname;if(p==='/plan'){await this.s.setAlarm(Number(await r.text()));return Response.json({ok:true});}if(p==='/seed'){this.s.transactionSync(()=>{for(let i=0;i<80;i++)this.db.prepare('INSERT INTO payload VALUES(?,?)').run(i,Buffer.alloc(8192,i));});}if(p==='/change')this.db.prepare('UPDATE payload SET data=? WHERE id=2').run(Buffer.alloc(8192,99));return Response.json({runs:this.db.prepare('SELECT COUNT(*) n FROM runs').get().n});}
 async alarm(){this.db.exec('INSERT INTO runs DEFAULT VALUES');}
}
const make=()=>createPostgresRuntime({connectionString:url,space,classes:{workspace:Fixture},env:{}});
const obj=r=>r.namespace('workspace').getByName('synthetic');
const read=async r=>(await (await obj(r).fetch('https://fixture/read')).json()).runs;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let a,b;try{
 // Simultaneous fresh schema creation on isolated empty cluster.
 const result=await Promise.allSettled(Array.from({length:8},()=>make()));
 a=result[0].value;b=result[1].value;
 await Promise.allSettled(result.slice(2).filter(x=>x.status==='fulfilled').map(x=>x.value.close()));
 assert.ok(result.every(x=>x.status==='fulfilled'),'All eight replica startups must succeed: '+result.map(x=>x.status));
 console.log('Eight concurrent replica startups succeeded');
 await obj(a).fetch('https://fixture/seed');const rows=(await pool.query('SELECT page_no,xmin::text FROM next_runtime_page WHERE space=$1 ORDER BY page_no',[space])).rows;
 await obj(a).fetch('https://fixture/change');const after=(await pool.query('SELECT page_no,xmin::text FROM next_runtime_page WHERE space=$1 ORDER BY page_no',[space])).rows;
 const changed=after.filter(x=>rows[x.page_no]?.xmin!==x.xmin).length;assert.ok(changed<rows.length/4);console.log('changed page delta',changed,'of',rows.length);
 await obj(a).fetch('https://fixture/plan',{method:'POST',body:String(Date.now()+300)});await a.close();a=null;await b.close();b=null;await sleep(400);
 a=await make();b=await make();
 const deadline=Date.now()+5000;let due;
 do{due=(await pool.query('SELECT alarm_due FROM next_runtime_object WHERE space=$1',[space])).rows[0].alarm_due;if(due!==null)await sleep(25);}while(due!==null&&Date.now()<deadline);
 assert.equal(due,null,'Alarm must execute without a new workspace request');
 assert.equal(await read(a),1);assert.equal(await read(b),1);console.log('alarm persisted through downtime; exactly one execution across replicas');
 const head=()=>pool.query('SELECT generation,image_hash FROM next_runtime_object WHERE space=$1',[space]).then(r=>r.rows[0]);
 const preRead=await head();await read(a);await read(b);assert.deepEqual(await head(),preRead,'Read-only requests do not rewrite persisted pages');
 await a.close();a=null;await b.close();b=null;
 await pool.query('UPDATE next_runtime_page SET data=set_byte(data,100,get_byte(data,100)#1) WHERE space=$1 AND page_no=0',[space]);
 a=await make();await assert.rejects(read(a),/integrity mismatch/);console.log('cold image corruption rejected');
}finally{await a?.close();await b?.close();await pool.end();}
