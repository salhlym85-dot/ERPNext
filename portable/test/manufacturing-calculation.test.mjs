import test from 'node:test';
import assert from 'node:assert/strict';
import {planManufacturingMaterials,planManufacturingReceipt} from '../app/manufacturing-calculation.mjs';
const bom={output:'FG',batchSize:2,materials:[{item:'RAW',quantity:3},{item:'PART',quantity:1}]};
test('manufacturing planner derives complete batches and actual FIFO value only',()=>{
 const plan=planManufacturingMaterials(bom,4,'RAW-WH');
 assert.deepEqual(plan.lines,[{item:'RAW',warehouse:'RAW-WH',quantity:'6'},{item:'PART',warehouse:'RAW-WH',quantity:'2'}]);
 const issue={purpose:'Material Issue',valueMinor:41000,stocks:[{item:'RAW',warehouse:'RAW-WH',quantity:-6,valueDiffMinor:-30000,lineIndex:0},{item:'PART',warehouse:'RAW-WH',quantity:-2,valueDiffMinor:-11000,lineIndex:1}]};
 assert.deepEqual(planManufacturingReceipt(plan,issue,'FG-WH'),{valueMinor:41000,lines:[{item:'FG',warehouse:'FG-WH',quantity:'4',rateMinor:10250}]});
 assert.throws(()=>planManufacturingReceipt(plan,{...issue,valueMinor:41001},'FG-WH'),/valuation/);
 assert.throws(()=>planManufacturingReceipt(plan,{...issue,valueMinor:41001,stocks:[issue.stocks[0],{...issue.stocks[1],valueDiffMinor:-11001}]},'FG-WH'),/Fractional/);
 assert.throws(()=>planManufacturingReceipt(plan,{...issue,stocks:[issue.stocks[0],{...issue.stocks[1],quantity:-1}]},'FG-WH'),/mismatch/);
});
test('unsupported circular/duplicate/partial BOM behavior fails closed',()=>{
 for(const b of [{...bom,materials:[{item:'FG',quantity:1}]},{...bom,materials:[bom.materials[0],bom.materials[0]]}])assert.throws(()=>planManufacturingMaterials(b,4,'MAIN'),/BOM/);
 assert.throws(()=>planManufacturingMaterials(bom,3,'MAIN'),/whole-batch/);
 assert.throws(()=>planManufacturingMaterials({...bom,materials:[{item:'RAW',quantity:100000000}]},4,'MAIN'),/limit/);
});

import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('2,000 bounded divisible manufacturing rates match the preserved native ERPNext source function',()=>{
 const fixture=JSON.parse(execFileSync('python3',[fileURLToPath(new URL('../tools/verify-native-manufacturing-rate.py',import.meta.url))],{encoding:'utf8',maxBuffer:2*1024*1024}));
 assert.equal(fixture.length,2000);
 for(const [i,c] of fixture.entries()){
  const lines=c.sourceValues.map((v,j)=>({item:'RAW-'+j,warehouse:'MAIN',quantity:'1'})),plan={output:'FG',quantity:c.quantity,lines};
  const issue={purpose:'Material Issue',valueMinor:c.valueMinor,stocks:lines.map((l,j)=>({...l,quantity:-1,lineIndex:j,valueDiffMinor:-c.sourceValues[j]}))};
  const got=planManufacturingReceipt(plan,issue,'MAIN');assert.equal(got.lines[0].rateMinor,c.nativeRateMinor,'case '+i);assert.equal(got.valueMinor,c.valueMinor);
 }
});
