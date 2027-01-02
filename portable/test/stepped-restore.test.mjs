import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueStockEntry,issueTrade,issueReservation,issueFulfillment,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,postWorkspacePOSSale,workspaceExport,workspaceStreamExport,workspaceArchiveSchema,restoreWorkspace,restoreWorkspaceSteps} from '../app/workspace.mjs';
import {streamSnapshotRange} from '../app/archive-stream-snapshot.mjs';
import {beginStreamRestore,putStreamRestoreChunk,validateStreamRestore,commitStreamRestore,stepStreamRestore,guardReplay,pendingReplay,cancelStreamRestore} from '../app/archive-stream-stage.mjs';
import {restoreArchiveFile,decodeArchiveFrames} from '../app/web/archive-stream-file.mjs';import {encryptArchiveChunks,restoreArchiveChunks,STREAM_CHUNK_BYTES} from '../app/web/archive-stream-crypto.mjs';import {replayStreamArchive} from '../app/web/archive-stream-client.mjs';
const a={tenant:'WS-00000000-0000-4000-8000-000000000001',login:'owner',role:'owner'},b={...a,tenant:'WS-00000000-0000-4000-8000-000000000002'},date='2026-12-31';
const company={name:'Test',legalName:'شركة الاختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500};
function source(sales=12){
 const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,company);saveParty(db,a,{code:'C',name:'Customer',kind:'Customer',vat:'',city:''});saveItem(db,a,{code:'G',name:'صنف',stock:true,wholeUnit:true,warehouse:'MAIN'});
 issueStockEntry(db,a,{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'m',lines:[{item:'G',warehouse:'MAIN',quantity:'500',rateMinor:100}]});
 const t=createWorkspacePOSTerminal(db,a,{requestId:'t',number:'T1',name:'Till',warehouse:'MAIN',customer:'C',taxInclusive:true,operators:['owner'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});setWorkspacePOSPrice(db,a,{requestId:'p',terminal:t.id,item:'G',date,priceMinor:1150});
 const shift=openWorkspacePOSShift(db,a,{requestId:'o',terminal:t.id,date,openingCashMinor:0}).id;
 for(let i=0;i<sales;i++)postWorkspacePOSSale(db,a,{requestId:'q'+i,shift,customer:null,lines:[{item:'G',quantity:'2'}],payments:[{method:'CASH',amountMinor:2300,tenderedMinor:2300}]});
 issueInvoice(db,a,{requestId:'s',kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:'G',warehouse:'MAIN',quantity:'3',unitPrice:'18'}]});return db;
}
async function staged(src,mutate=null){
 const s=workspaceStreamExport(src,a,{replace:true}),db=nodeStore();initializeWorkspace(db);const schema=workspaceArchiveSchema(db,s.manifest.schemaVersion),job=crypto.randomUUID();beginStreamRestore(db,b,{job,manifest:s.manifest},schema);
 for(let at=0,part=0;at!==null;part++){const r=streamSnapshotRange(src,a,s.id,at),raw=Buffer.from(r.bytes);mutate?.(raw);putStreamRestoreChunk(db,b,{job,part,data:raw.toString('base64')});at=r.next;}
 await validateStreamRestore(db,b,job,schema);return {db,schema,job};
}
const step=(x,session,options)=>stepStreamRestore(x.db,b,x.job,x.schema,restoreWorkspaceSteps,initializeWorkspace,session,{tableMemoryBytes:0,work:8,...options});
const books=db=>{const {data}=workspaceExport(db,b);data.w_audit=data.w_audit.filter(r=>r.action!=='backup.restore');return data;};
const empty=db=>{assert.equal(pendingReplay(db),null);assert.equal(db.rows('SELECT (SELECT COUNT(*) FROM w_company)+(SELECT COUNT(*) FROM p_doc)+(SELECT COUNT(*) FROM p_gl)+(SELECT COUNT(*) FROM w_audit)+(SELECT COUNT(*) FROM w_commercial_read) n')[0].n,0);};
test('stepped replay reading every table from the stage rebuilds exactly the same books as the single transaction',async()=>{
 const src=source(),one=await staged(src),many=await staged(src),atomic=await commitStreamRestore(one.db,b,one.job,one.schema,restoreWorkspace),session={};let r,steps=0;
 do{r=await step(many,session);steps++;if(!r.done){assert.equal(pendingReplay(many.db).job,many.job);assert.ok(r.work>0&&r.total>0);}}while(!r.done);
 assert.ok(steps>5);assert.deepEqual(r.result,atomic.result);assert.deepEqual(books(many.db),books(one.db));assert.equal(pendingReplay(many.db),null);assert.equal(many.db.rows('SELECT COUNT(*) n FROM w_stream_restore_row')[0].n,0);
 assert.deepEqual(await step(many,{}),{done:true,result:atomic.result,replayed:true});assert.equal(guardReplay(many.db,initializeWorkspace,session),false);assert.deepEqual(books(many.db),books(one.db));
});
test('interrupted replay blocks other use, heals to an empty workspace and restarts from the same upload',async()=>{
 const x=await staged(source()),live={};for(let i=0;i<4;i++)assert.equal((await step(x,live)).done,false);
 assert.equal(x.db.rows('SELECT COUNT(*) n FROM w_company')[0].n,1);assert.equal(guardReplay(x.db,initializeWorkspace,live),true);await assert.rejects(commitStreamRestore(x.db,b,x.job,x.schema,restoreWorkspace),/stage changed/);
 // The object was evicted: its memory, and so the live session, is gone.
 const next={};assert.equal(guardReplay(x.db,initializeWorkspace,next),false);empty(x.db);let r;do r=await step(x,next);while(!r.done);assert.equal(r.replayed,false);assert.throws(()=>x.db.run('DELETE FROM p_doc'),/Immutable/);
 const y=await staged(source()),idle={};await step(y,idle);assert.equal(guardReplay(y.db,initializeWorkspace,idle,{now:Date.now()+121000}),false);empty(y.db);assert.equal(cancelStreamRestore(y.db,b,y.job).canceled,true);
});
test('tampered ledger is refused in the middle of a stepped replay and leaves nothing behind',async()=>{
 let changed=false;const x=await staged(source(),raw=>{const mark='"credit":5400',p=raw.indexOf(mark);if(!changed&&p>=0){Buffer.from('"credit":5401').copy(raw,p);changed=true;}});assert.equal(changed,true);
 const session={};let steps=0;await assert.rejects(async()=>{while(!(await step(x,session)).done)steps++;},/Invalid/);assert.ok(steps>1);assert.equal(session.active,null);empty(x.db);saveCompany(x.db,b,company);
});
test('snapshot pages keep exact primary key order and bytes across page boundaries',()=>{
 const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,company);for(let i=0;i<1050;i++)saveParty(db,a,{code:'C'+String(i*7919%1050).padStart(4,'0'),name:'عميل '+i,kind:i%3?'Customer':'Supplier',vat:'',city:''});
 const s=workspaceStreamExport(db,a),parts=[];for(let at=0;at!==null;){const r=streamSnapshotRange(db,a,s.id,at);parts.push(Buffer.from(r.bytes));at=r.next;}
 const rows=Buffer.concat(parts).toString('utf8').trimEnd().split('\n').map(x=>JSON.parse(x)).filter(x=>x.table==='w_party').map(x=>x.row),key=db.rows('PRAGMA table_info(w_party)').filter(r=>r.pk).sort((x,y)=>x.pk-y.pk).map(r=>r.name).join(',');
 assert.equal(s.manifest.counts.w_party,1050);assert.deepEqual(rows,db.rows('SELECT * FROM w_party ORDER BY '+key));
});
test('a new document is looked up by key in the party statement index, also in workspaces created earlier',()=>{
 const db=source(1),text=()=>db.rows("SELECT sql FROM sqlite_master WHERE name='next_party_ledger_meta'")[0].sql,fixed=text();
 db.run('DROP TRIGGER next_party_ledger_meta');db.run(fixed.replaceAll('+original.party_kind','original.party_kind'));initializeWorkspace(db);assert.equal(text(),fixed);
 const first=fixed.slice(fixed.indexOf('BEGIN')+5,fixed.indexOf('; INSERT')).replaceAll(/NEW\.\w+/g,"'x'"),plan=db.rows('EXPLAIN QUERY PLAN '+first).map(r=>r.detail);
 assert.ok(plan.some(d=>/SEARCH original .*tenant=\? AND id=\?/.test(d)),plan.join('\n'));
});
test('lookups of earlier bills, reversals and reservations use keys; the running reservation total equals its events',()=>{
 const db=source(1),plan=(q,...v)=>db.rows('EXPLAIN QUERY PLAN '+q,...v).map(r=>r.detail).join('\n');
 for(const [name,q] of [['next_doc_billing_order',"SELECT payload FROM p_doc WHERE tenant=? AND kind='Purchase Invoice' AND sealed=1 AND json_extract(payload,'$.command.billingOrder')=?"],['next_doc_credit_order',"SELECT payload FROM p_doc WHERE tenant=? AND kind='Purchase Return' AND sealed=1 AND json_extract(payload,'$.creditOrder')=?"],['next_doc_return_against',"SELECT result FROM p_doc WHERE tenant=? AND sealed=1 AND json_extract(payload,'$.command.returnAgainst')=?"],['next_doc_original',"SELECT 1 FROM p_doc WHERE tenant=? AND sealed=1 AND kind IN ('Sales Credit Note','Sales Debit Note') AND json_extract(result,'$.original')=? LIMIT 1"],['next_reservation_order','SELECT MAX(date) d FROM w_reservation WHERE tenant=? AND order_id=?'],['next_reservation_year','SELECT COUNT(*) n FROM w_reservation WHERE tenant=? AND substr(date,1,4)=?']])assert.match(plan(q,a.tenant,'x'),new RegExp(name),name);
 const orders=[];for(let i=0;i<4;i++){const o=issueTrade(db,a,{requestId:'so'+i,kind:'Sales Order',date,party:'C',discount:'0',included:false,original:null,lines:[{item:'G',warehouse:'MAIN',quantity:'3',unitPrice:'10'}]});orders.push(o.id);issueReservation(db,a,{requestId:'r'+i,order:o.id,event:'Reserve',date,lines:[{lineIndex:0,quantity:3}]});}
 issueReservation(db,a,{requestId:'rel',order:orders[0],event:'Release',date,lines:[{lineIndex:0,quantity:1}]});issueFulfillment(db,a,{requestId:'d',order:orders[1],event:'Deliver',date,lines:[{lineIndex:0,quantity:2}]});
 const events=()=>db.rows("SELECT SUM(CAST(json_extract(l.value,'$.change') AS INTEGER)) n FROM w_reservation r,json_each(r.result,'$.lines') l")[0].n,total=()=>db.rows('SELECT qty FROM w_inventory_reserved')[0].qty;assert.equal(events(),9);assert.equal(total(),9);
 const free=db.rows('SELECT balance_qty n FROM p_stock ORDER BY seq DESC LIMIT 1')[0].n-9,take=(requestId,n)=>issueStockEntry(db,a,{requestId,date,purpose:'Material Issue',differenceAccount:'5101',memo:'m',lines:[{item:'G',warehouse:'MAIN',quantity:String(n)}]});
 // Same decision from the running total and, before the index is complete, from the events.
 assert.throws(()=>take('x',free+1),/reserv/i);db.run('UPDATE w_inventory_reserved_sync SET complete=0');assert.throws(()=>take('x',free+1),/reserv/i);db.run('UPDATE w_inventory_reserved_sync SET complete=1');take('x',free);
});
test('two simultaneous replay requests continue one replay instead of failing',async()=>{
 const x=await staged(source(4)),session={},both=await Promise.all([step(x,session),step(x,session)]);assert.ok(both.every(r=>!r.done)&&both[1].work>both[0].work);let r;do r=await step(x,session);while(!r.done);assert.equal(r.replayed,false);assert.equal(books(x.db).p_doc.length,x.db.rows('SELECT COUNT(*) n FROM p_doc')[0].n);
});
// Written by the release that did not compress chunks.
const v2=[
 '{"kind":"header","meta":{"format":"NEXT-chunked-workspace-v2","archiveId":"c644506e-270e-4f99-8155-f742a774525f","kdf":"PBKDF2-SHA256","iterations":600000,"salt":"Ai6DJIQVv3RY8VY+RwivSA==","noncePrefix":"oU7dubPGH2Y=","chunkBytes":196608}}',
 '{"kind":"data","index":0,"data":"hOqOIrinBOPEU5ETDRYcMUNCex++VgrFZz9puCuRp9loKdgMFTY7Rp2ry+YF5PKhYu+RwwqlLmiwuPcIQpOXOEf4W6Qk+fal4issZx4G4yYbx3CfR1dOZthThCuV1q3SOHi9yALGzL8kqzti0HgZ2j5jwk+uNkvuC8Job9or7+GYISQTg5vpldAz6EDfiJGsPKFOfMco5c0ZcNS2TUG3+dOEumzHGymYo6zGO5xeFd6QYNPDEKMoUik/RGn0QbqipEY="}',
 '{"kind":"data","index":1,"data":"qZZkrbiCphV4LUYJ7vmVAQTV1ee2bguWs1yzT80GuOkUsT7eunpszYfg/oSZ6fk0vfsWc4yyC2IfD0zz2UkYTs4Xht4="}',
 '{"kind":"final","index":2,"data":"cqGw2aSXs6T3SkyymBPUjETCqArfZV9JJdKIal66o18qT618F0yvYg=="}'
];
test('files made before compression still open; compressed chunks are smaller, bounded and accept incompressible data',async()=>{
 const rows=[],text=await restoreArchiveFile(decodeArchiveFrames(v2.map(x=>Buffer.from(x+'\n'))),{pass:'synthetic-file-passphrase-2027'},{begin:async()=>{},stage:async v=>rows.push(v.bytes),complete:async()=>Buffer.concat(rows).toString('utf8'),abort:async()=>{}});assert.match(text,/سجل قديم/);
 const pass='synthetic-test-passphrase-2027',random=new Uint8Array(STREAM_CHUNK_BYTES);for(let i=0;i<random.length;i+=65536)crypto.getRandomValues(random.subarray(i,i+65536));
 for(const [part,max] of [[random,STREAM_CHUNK_BYTES+1100],[new Uint8Array(STREAM_CHUNK_BYTES).fill(65),2000]]){
  const frames=[];for await(const f of encryptArchiveChunks((async function*(){yield part;})(),pass))frames.push(f);assert.ok(frames[1].data.length*3/4<=max);
  let got;await restoreArchiveChunks(frames,pass,{stage:async v=>{got=v.bytes;},complete:async v=>v,abort:async()=>{}});assert.deepEqual(got,part);
 }
});
test('client continues a stepped replay, survives a lost answer and stops when the server keeps losing its place',async()=>{
 const sleep=async()=>{},seen=[];let n=0;const r=await replayStreamArchive(async(path,v)=>{assert.equal(path,'stream-restore-replay');assert.equal(v.job,'j');n++;if(n===2)throw Error('connection lost');return n<5?{done:false,work:n*10,total:60}:{done:true,result:{restored:1}};},'j',(...v)=>seen.push(v),{sleep});
 assert.equal(r.result.restored,1);assert.deepEqual(seen,[[10,60],[30,60],[40,60]]);
 let calls=0;await assert.rejects(replayStreamArchive(async()=>{calls++;return {done:false,work:5,total:60};},'j',()=>{},{sleep}));assert.equal(calls,5);
});
