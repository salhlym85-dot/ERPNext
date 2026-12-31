// Run only against an already started local wrangler server.
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8796';
async function read(path) {
  const r=await fetch(base+path);
  const text=await r.text();
  assert.equal(r.status,200,text);
  return JSON.parse(text);
}
const proof=await read('/proof');
assert.deepEqual(proof,{state:'PASS',nativeCases:2,tenantIsolation:true,immutable:true,atomicRollback:true,idempotent:true});
if(process.argv.includes('--after-restart')) {
  const summary=await read('/parallel-summary');
  assert.deepEqual(summary,{journals:1,lines:2,balance:0});
  assert.equal((await read('/parallel')).replayed,true);
  assert.deepEqual(await read('/parallel-summary'),summary);
  console.log(JSON.stringify({state:'PASS',restartPersistence:true,summary}));
} else {
  if((await read('/parallel-summary')).journals!==0)throw new Error('Use a fresh unique local persist directory for initial proof');
  const responses=await Promise.all(Array.from({length:100},()=>read('/parallel')));
  assert.equal(responses.filter(x=>!x.replayed).length,1);
  const summary=await read('/parallel-summary');
  assert.deepEqual(summary,{journals:1,lines:2,balance:0});
  console.log(JSON.stringify({state:'PASS',concurrentRequests:100,fresh:1,replays:99,summary}));
}