import test from 'node:test';
import assert from 'node:assert/strict';
import {planKitchenDelta} from '../app/pos-kitchen-calculation.mjs';
test('kitchen delta uses exact six-decimal arithmetic, additions and cancellations without duplicate full tickets',()=>{
 const prior=[{item:'A',quantity:'0.3'},{item:'B',quantity:'2'}],next=[{item:'A',quantity:'0.1'},{item:'C',quantity:'1.123456'}];
 const p=planKitchenDelta(prior,next);assert.deepEqual(p.changes,[{item:'A',direction:'Remove',quantity:'0.2'},{item:'B',direction:'Remove',quantity:'2'},{item:'C',direction:'Add',quantity:'1.123456'}]);
 assert.deepEqual(planKitchenDelta(p.snapshot,next).changes,[]);assert.equal(planKitchenDelta(p.snapshot,[]).changes.length,2);
 assert.throws(()=>planKitchenDelta([], [{item:'A',quantity:'0.0000001'}]),/Invalid/);assert.throws(()=>planKitchenDelta([], [{item:'A',quantity:'1'},{item:'A',quantity:'1'}]),/Duplicate/);
});
