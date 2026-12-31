import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {replay} from './fifo.mjs';
import {init,append,read} from './journal.mjs';
const vectors=JSON.parse(await readFile(new URL('./vectors.json',import.meta.url),'utf8'));
const receive=(id,posted,qty,rate)=>({id,kind:'receipt',posted,created:posted,qty:qty*1000,rate:rate*100});
const issue=(id,t,q)=>({...receive(id,t,q,0),kind:'issue'});
const cancel=(id,ref)=>({id,ref,kind:'cancel'});
const ret=(id,ref,t,q,r,kind='purchaseReturn')=>({...receive(id,t,q,r),kind,ref});
const a=receive('a',1,7,50),b=receive('b',3,5,60),s=issue('s',4,8);
test('100 deterministic streams / 2000 movements vs pinned valuation class',()=>{
  assert.equal(vectors.length,100);
  for(const {events,expected} of vectors){
    assert.equal(events.length,20);
    assert.deepEqual(replay(events),expected);
  }
});
test('reconstructed example: 410 SAR issued, 4 units worth 240',()=>{
  const x=replay([a,b,s]);
  assert.deepEqual([x.rows[2].delta,x.qty,x.value],[-41000000,4000,24000000]);
});
test('backdated receipt reprices downstream issue and cancellation restores baseline',()=>{
  const list=[a,b,s,receive('late',2,1,30)];
  assert.equal(replay(list).rows.at(-1).delta,-38000000);
  assert.deepEqual(replay([...list,cancel('undo','late')]),replay([a,b,s]));
});
test('purchase return matches later layer, including zero price',()=>{
  for(const r of [0,60]){
    const x=replay([a,receive('z',2,1,r),ret('r','z',3,1,r)]);
    assert.deepEqual(x.bins,[[7000,5000]]);
  }
});
test('exhausted source rate falls back to FIFO',()=>{
  assert.equal(replay([a,b,s,ret('r','a',5,1,50)]).value,18000000);
});
test('linked partial sale returns and reversal of dependencies',()=>{
  const r=ret('r','s',5,1,51.25,'saleReturn');
  const base=[a,b,s,r];
  assert.equal(replay(base).value,29125000);
  assert.throws(()=>replay([...base,cancel('x','s')]),/invalid return source/);
  assert.deepEqual(replay([...base,cancel('x','r'),cancel('y','s')]),replay([a,b]));
});
test('over-return, bad source, duplicate and unknown fields rejected',()=>{
  const cases=[[a,b,ret('x','a',5,8,50)],[a,ret('x','a',5,1,55)],[a,a],[a,{...b,tax:1}],[a,ret('x','a',2,1,50,'saleReturn')]];
  for(const c of cases)assert.throws(()=>replay(c));
});
test('no negative inventory, unsafe arithmetic or uncertain time order',()=>{
  for(const c of [[s],[a,{...b,posted:1,created:1}],[{...a,qty:Number.MAX_SAFE_INTEGER}],[{...a,qty:0.2}],[a,b,s,cancel('x','a')]])assert.throws(()=>replay(c));
});
test('posting tie resolved by creation time, not import order',()=>{
  const x={...b,posted:1};
  assert.deepEqual(replay([x,a,s]),replay([a,x,s]));
});
test('local D1 integration',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'next-d1-'));
  let mf,A,B;
  async function start(){
    mf=new Miniflare({...convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',cf:false,d1Databases:['A','B']}),resourcePersistencePath:dir});
    A=await mf.getD1Database('A');B=await mf.getD1Database('B');
    await init(A);await init(B);
  }
  try{
    await start();
    await t.test('100 concurrent submissions: one stored event and one projection',async()=>{
      const answers=await Promise.all(Array.from({length:100},()=>append(A,'item',a)));
      assert.ok(answers.every(x=>x.revision===1));
      assert.equal((await read(A,'item')).qty,7000);
      assert.equal(await A.prepare('SELECT count(*) as n FROM fifo_events').first('n'),1);
    });
    await t.test('same key different payload cannot overwrite receipt',async()=>{
      await assert.rejects(append(A,'item',{...a,qty:5000}),/id conflict/);
    });
    await t.test('separate D1 bindings and warehouses can reuse IDs',async()=>{
      await append(B,'item',{...a,qty:2000});await append(A,'other',{...a,qty:4000});
      assert.equal((await read(B,'item')).qty,2000);
      assert.equal((await read(A,'other')).qty,4000);
      assert.equal((await read(A,'item')).qty,7000);
    });
    await t.test('competing withdrawals: only one can sell last stock',async()=>{
      const x=await Promise.allSettled(['x','y'].map((k,i)=>append(A,'other',issue(k,2+i,4))));
      assert.equal(x.filter(o=>o.status==='fulfilled').length,1);
      assert.match(x.find(o=>o.status==='rejected').reason.message,/insufficient stock/);
      assert.equal((await read(A,'other')).qty,0);
    });
    await t.test('injected failure in second statement rolls back event, same ID retry succeeds',async()=>{
      await A.exec("CREATE TRIGGER fail_write BEFORE UPDATE ON fifo_views BEGIN SELECT RAISE(ABORT,'forced'); END;");
      await assert.rejects(append(A,'item',b),/forced/);
      await A.exec('DROP TRIGGER fail_write');
      assert.equal((await read(A,'item')).revision,1);
      assert.equal(await A.prepare("SELECT count(*) AS n FROM fifo_events WHERE stream='item'").first('n'),1);
      assert.equal((await append(A,'item',b)).revision,2);
      assert.equal((await read(A,'item')).qty,12000);
    });
    await t.test('backdate, cancel, restart, replay and check persisted results',async()=>{
      await append(A,'item',s);
      await append(A,'item',receive('late',2,1,30));
      assert.equal((await read(A,'item')).rows.at(-1).delta,-38000000);
      await append(A,'item',cancel('rev','late'));
      await mf.dispose();await start();
      assert.deepEqual(await read(A,'item'),{revision:5,...replay([a,b,s])});
      assert.equal((await append(A,'item',s)).revision,3);
      assert.equal((await read(B,'item')).qty,2000);
    });
  }finally{await mf?.dispose();await rm(dir,{recursive:true,force:true})}
});
