import {OperationalWorkspace as Scale} from './scale-api-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './scale-api-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {issueTrade,workspaceSalesTradeSource} from '../../app/workspace.mjs';
import {commercialTradePage} from '../../app/sales-query.mjs';
import {tradeRegisterSource,createTradeRegisterCache} from '../../app/trade-register-cache.mjs';
import {projectBranchState} from '../../app/branch-scope.mjs';
import {projectEntitledState} from '../../app/entitlement-policy.mjs';
export class OperationalWorkspace extends Scale{
 async fetch(r){
  if(r.url==='https://fixture/trade-register-cache')return Response.json({hits:this.tradeRegisterCache?.hits??0,misses:this.tradeRegisterCache?.misses??0,size:this.tradeRegisterCache?.entries.size??0});
  if(!['https://fixture/trade-register-seed','https://fixture/trade-register-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start,count}=await r.json(),storage=this.ctx.storage,db=durableStore(storage),date='2026-12-31';
  if(r.url.endsWith('seed')){
   let last={};for(let i=start;i<start+count;i++){
    const input={requestId:'quote-register-'+i,kind:'Quotation',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'18'}],discount:'0',included:false,original:null};
    const quote=issueTrade(db,a,input).id;last.quote=quote;
    last.sales=issueTrade(db,a,{...input,requestId:'sales-register-'+i,kind:'Sales Order',original:i%7===0?quote:null}).id;
    last.purchase=issueTrade(db,a,{...input,requestId:'purchase-register-'+i,kind:'Purchase Order',party:'V'}).id;
   }
   return Response.json({count,last});
  }
  const run=fn=>{let rowsRead=0,rowsReturned=0,queries=0;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();if(typeof c.rowsRead!=='number')throw Error('Native cursor read counter unavailable');rowsRead+=c.rowsRead;rowsReturned+=rs.length;queries++;return rs;}};const t=performance.now(),value=fn(meter);return {rowsRead,rowsReturned,queries,ms:performance.now()-t,value};};
  const summary={};
  for(const [kind,purchase,match] of [['Quotation',false,'Customer'],['Sales Order',false,'Customer'],['Purchase Order',true,'Vendor']]){
   const base={kind,from:'2026-01-01',to:date,query:'',page:1};
   for(const [tag,actor] of [['owner',a],['branch',{...a,role:'accountant',roleProfile:{viewModules:['sales','purchasing'],operations:['state','export'],branchCodes:['MAIN'],costs:true,profits:true}}]]){
    const queries=[base,{...base,page:2},{...base,query:match,page:40},{...base,query:'NO MATCH'},{...base,page:9999}],cache=createTradeRegisterCache();
    const before=run(d=>queries.map(v=>{const s=workspaceSalesTradeSource(d,actor,v.kind,purchase,v);return commercialTradePage(projectEntitledState(d,actor,projectBranchState(d,actor,s,s.commercial.length<=64)),v,purchase,25);}));
    const after=run(d=>queries.map(v=>commercialTradePage(tradeRegisterSource(d,actor,v,purchase,cache),v,purchase,25)));
    summary[kind+'-'+tag]={before,after,hits:cache.hits,misses:cache.misses};
   }
  }
  return Response.json(summary);
 }
}
