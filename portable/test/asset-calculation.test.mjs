import test from 'node:test';
import assert from 'node:assert/strict';
import {fixedAssetSchedule,assetDisposal} from '../app/asset-calculation.mjs';
test('full-month fixed straight-line exact residual and final rounding, leap year and low-value limits',()=>{
 const s=fixedAssetSchedule({costMinor:1200000,residualMinor:0,startMonth:'2026-01',months:72});assert.equal(s[0].depreciationMinor,16667);assert.equal(s[1].accumulatedMinor,33334);assert.equal(s.at(-1).bookMinor,0);assert.equal(s.reduce((n,r)=>n+r.depreciationMinor,0),1200000);
 const leap=fixedAssetSchedule({costMinor:60,residualMinor:1,startMonth:'2028-02',months:100});assert.equal(leap[0].date,'2028-02-29');assert.equal(leap.at(-1).bookMinor,1);assert.ok(leap.every(r=>r.depreciationMinor>=0&&r.bookMinor>=1));
});
test('asset disposal computes gain/loss from actual book amount, not original cost or proceeds alone',()=>{
 assert.deepEqual(assetDisposal({costMinor:1200000,accumulatedMinor:33334,proceedsMinor:1000000}),{bookMinor:1166666,gainMinor:0,lossMinor:166666,proceedsMinor:1000000});assert.throws(()=>assetDisposal({costMinor:100,accumulatedMinor:101,proceedsMinor:0}));
});
