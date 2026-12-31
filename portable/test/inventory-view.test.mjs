import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inventoryDirectory,inventoryCSV,inventoryView,renderInventoryPrint,inventoryPrintInput} from '../app/inventory-view.mjs';
const query={tab:'catalog',query:'',warehouse:'',status:'All',page:1};
const controls={costs:true,stockThreshold:2};
function fixture(){
 const items=Array.from({length:1001},(_,i)=>({code:'I'+i,name:i===0?'=SUM(1,1)':'صنف '+i,stock:true,wholeUnit:true,warehouse:'W'}));
 return {items,warehouses:[{code:'W',name:'Main',branch:'MAIN'}],stocks:items.map(x=>({item:x.code,warehouse:'W',qty:3,reserved:1,available:2,value:315,rate:105,seq:1})),documents:[],commercial:[],inventoryCounts:[],reservations:[]};
}
test('inventory directory keeps 1001 records available through compact server pages and full safe CSV',()=>{
 const state=fixture(),first=inventoryDirectory(state,controls,query),last=inventoryDirectory(state,controls,{...query,page:41});
 assert.equal(first.items.length,0);assert.equal(first.stocks.length,0);assert.equal(first.inventory.rows.length,25);assert.equal(first.inventory.total,1001);assert.equal(first.inventory.metrics.totalValue,315315);assert.equal(last.inventory.rows.length,1);
 const csv=inventoryCSV(inventoryDirectory(state,controls,query,true).inventory);assert.equal(csv.split('\r\n').length,1002);assert.match(csv,/"'=SUM\(1,1\)"/);
 const matches=inventoryDirectory(state,controls,{...query,query:'صنف ١٠٠٠'});assert.equal(matches.inventory.total,1);
 assert.throws(()=>inventoryDirectory(state,controls,{...query,warehouse:'FOREIGN'}),/Permission denied/);
});
test('inventory movement valuation takes actual posted line evidence, not a fabricated zero',()=>{
 const state=fixture();state.documents=[{id:'S-1',date:'2026-12-31',stockPurpose:'Material Transfer',stockMemo:'<script>',stockValueMinor:20000,lines:[{item:'I1',quantity:4},{item:'I2',quantity:1}],stocks:[{lineIndex:0,valueDiffMinor:-20000},{lineIndex:1,valueDiffMinor:20000}]}];
 const r=inventoryView(state,controls,[]).inventory.entries[0];assert.equal(r.lines[0].lineValueMinor,20000);assert.equal(r.lines[1].lineValueMinor,undefined);
 const output=renderInventoryPrint({legal_name:'شرکة'},inventoryPrintInput({type:'entry',id:'S-1'}),r,true);assert.match(output,/200\.00 SAR/);assert.doesNotMatch(output,/<script>/);
 const noCost=inventoryView({...state,documents:[{...state.documents[0],stockValueMinor:null}]},{costs:false},[]).inventory.entries[0];assert.equal(noCost.lines[0].lineValueMinor,undefined);assert.doesNotMatch(renderInventoryPrint({legal_name:'شركة'},{type:'entry',id:'S-1'},noCost,false),/200\.00 SAR/);
});
