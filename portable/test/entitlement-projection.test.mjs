import test from 'node:test';
import assert from 'node:assert/strict';
import {projectDocumentMutation,projectCostlessStockDocument,projectCommercialFulfillment} from '../app/entitlement-projection.mjs';
test('restricted response allow-lists do not reveal newly added nested cost fields',()=>{
 const a={role:'accountant',roleProfile:{costs:false,profits:false}},m=()=>true;
 const result={id:'SI-1',kind:'Sales Invoice',date:'2026-12-31',calculation:{netMinor:10000,totalMinor:11500,costMinor:4321,lines:[{unitMinor:10000,amountMinor:10000,newCost:4321}]},gl:[{account:'Inventory',credit:4321}],stocks:[{item:'A',warehouse:'MAIN',quantity:-1,balanceQty:3,rateMinor:4321,fifo:{layers:[{amount:4321}]},futureCost:4321}],ple:{invoice:'SI-1',account:'1101',amountMinor:11500},futureCost:{amount:4321}};
 const visible=projectDocumentMutation(a,'invoice',result,m);
 assert.deepEqual(visible,{id:'SI-1',kind:'Sales Invoice',date:'2026-12-31',calculation:{netMinor:10000,totalMinor:11500,lines:[{amountMinor:10000,unitMinor:10000}]},ple:{invoice:'SI-1',amountMinor:11500},stocks:[{item:'A',warehouse:'MAIN',quantity:-1,balanceQty:3}]});
 const base=projectDocumentMutation({role:'sales'},'invoice',result,m);assert.deepEqual(base,visible);
 assert.equal(projectDocumentMutation({role:'owner'},'invoice',result,m),result);
 assert.equal(result.stocks[0].fifo.layers[0].amount,4321);
 const stock=projectCostlessStockDocument({id:'SE-1',kind:'Stock Entry',date:'2026-12-31',lines:[{item:'A',quantity:'1',unitPrice:'43.21',costMinor:4321}],calculation:{value:4321},stockValueMinor:4321,gl:result.gl});
 assert.deepEqual(stock.lines,[{item:'A',quantity:'1'}]);assert.equal(stock.stockValueMinor,null);assert.equal(stock.calculation,null);
 assert.deepEqual(projectCommercialFulfillment([{doc:'DL-1',event:'Deliver',lines:[{item:'A',quantity:1,valueMinor:4321,rateMinor:4321}],futureCost:4321}]),[{doc:'DL-1',event:'Deliver',lines:[{item:'A',quantity:1}]}]);
});
