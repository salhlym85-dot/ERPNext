import {OperationalWorkspace as Base} from './commercial-lookup-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './commercial-lookup-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {issueTrade,workspaceSalesSource,workspaceSalesTradeSource} from '../../app/workspace.mjs';
import {projectBranchState} from '../../app/branch-scope.mjs';
import {projectEntitledState} from '../../app/entitlement-policy.mjs';
import {commercialSalesPage,commercialTradePage} from '../../app/sales-query.mjs';
export class OperationalWorkspace extends Base{
 async fetch(r){if(r.url==='https://fixture/commercial-cache-counters')return Response.json({hits:this.workspaceReadCache?.hits??0,misses:this.workspaceReadCache?.misses??0});if(!['https://fixture/commercial-cache-seed','https://fixture/commercial-cache-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);
  if(r.url.endsWith('seed')){for(let i=start;i<start+count;i++)issueTrade(db,a,{requestId:'cache-quote-'+i,kind:'Quotation',date:i%2?'2026-06-01':'2026-12-31',party:'C',lines:[{item:'S',quantity:'1',unitPrice:'25'}],discount:'0',included:false,original:null});return Response.json({count});}
  const scoped={...a,role:'accountant',roleProfile:{viewModules:['sales'],operations:['state','print'],branchCodes:['MAIN'],costs:false,profits:false}},run=fn=>{let returned=0,read=0,calls=0,known=true;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();calls++;returned+=rs.length;if(typeof c.rowsRead==='number')read+=c.rowsRead;else known=false;return rs;}};const t=performance.now(),value=fn(meter);return {durationMs:performance.now()-t,rowsReturned:returned,rowsRead:known?read:null,queries:calls,value};};
  const pairs={},project=(d,s,exact=false)=>projectEntitledState(d,scoped,projectBranchState(d,scoped,s,exact));
  for(const [tag,from,to] of [['wide','',''],['narrow','2026-12-30','2026-12-30']]){const v={kind:'All',status:'All',query:'',from,to,page:1},q={kind:'Quotation',query:'',from,to,page:1};pairs['sales-'+tag]={before:run(d=>commercialSalesPage(project(d,workspaceSalesSource(d,scoped,false,v,{legacy:true})),v)),after:run(d=>{const s=workspaceSalesSource(d,scoped,false,v);return commercialSalesPage(project(d,s,s.documents.length<=64),v);})};pairs['trade-'+tag]={before:run(d=>commercialTradePage(project(d,workspaceSalesTradeSource(d,scoped,q.kind)),q)),after:run(d=>{const s=workspaceSalesTradeSource(d,scoped,q.kind,false,q);return commercialTradePage(project(d,s,s.commercial.length<=64),q);})};}
  return Response.json(pairs);
 }
}
