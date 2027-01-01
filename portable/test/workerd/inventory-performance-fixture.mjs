import {OperationalWorkspace as Workspace} from './fixture-worker.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './fixture-worker.mjs';
import {durableStore} from '../../src/do-store.mjs';import {initializeWorkspace,saveCompany,saveItem,issueStockEntry,workspaceInventorySource,workspaceInventoryControls,workspaceInventoryPagedSource} from '../../app/workspace.mjs';import {inventoryDirectory} from '../../app/inventory-view.mjs';
const date='2026-12-31';
export class OperationalWorkspace extends Workspace{
 async fetch(r){
  if(!['https://fixture/inventory-init','https://fixture/inventory-items','https://fixture/inventory-moves','https://fixture/inventory-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);initializeWorkspace(db);
  if(r.url.endsWith('inventory-init')){saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});return Response.json({ok:true});}
  if(r.url.endsWith('inventory-items')){for(let i=start;i<start+count;i++)saveItem(db,a,{code:'ITEM-'+String(i).padStart(5,'0'),name:'صنف '+i,stock:true,wholeUnit:true,warehouse:'MAIN'});return Response.json({count});}
  if(r.url.endsWith('inventory-moves')){for(let i=start;i<start+count;i++)issueStockEntry(db,a,{requestId:'MOVE-'+i,date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Synthetic stock receipt',lines:[{item:'ITEM-'+String(i%1000).padStart(5,'0'),warehouse:'MAIN',quantity:'1',rateMinor:i%2?100:200}]});return Response.json({count});}
  const run=fn=>{let returned=0,read=0,calls=0,known=true;const details=[];const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();calls++;returned+=rs.length;if(typeof c.rowsRead==='number'){read+=c.rowsRead;details.push({sql:sql.slice(0,70),read:c.rowsRead,returned:rs.length});}else known=false;return rs;}};const t=performance.now(),value=fn(meter);return {durationMs:performance.now()-t,rowsReturned:returned,rowsRead:known?read:null,queries:calls,details,value};};
  const pairs={},base={tab:'catalog',query:'',warehouse:'',status:'All',page:1},controls=workspaceInventoryControls(db,a);for(const [name,v] of [['catalogFirst',base],['catalogLast',{...base,page:99999}],['catalogSearch',{...base,query:'صنف ٤٩٩٩'}],['balance',{...base,tab:'balances'}],['warehouse',{...base,warehouse:'MAIN'}],['entriesFirst',{...base,tab:'entries'}],['entriesLast',{...base,tab:'entries',page:99999}],['entriesFilter',{...base,tab:'entries',query:'ITEM-00999',warehouse:'MAIN'}]])pairs[name]={before:run(d=>inventoryDirectory(workspaceInventorySource(d,a,{tab:v.tab},{legacy:true}),controls,v,false,25)),after:run(d=>workspaceInventoryPagedSource(d,a,v,controls,25))};
  return Response.json(pairs);
 }
}
