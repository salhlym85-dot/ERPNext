// Test-only extension of the isolated large-workspace fixture. No deployed route.
import {OperationalWorkspace as Scale} from './scale-api-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './scale-api-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {workspaceHomeSource,workspaceSalesSource,workspaceSalesPagedSource} from '../../app/workspace.mjs';
import {homeProjection} from '../../app/home-state.mjs';
import {commercialSalesPage} from '../../app/sales-query.mjs';
export class OperationalWorkspace extends Scale{
 async fetch(r){
  if(r.url==='https://fixture/performance-cache')return Response.json({hits:this.workspaceReadCache?.hits??0,misses:this.workspaceReadCache?.misses??0,size:this.workspaceReadCache?.entries.size??0});
  if(r.url!=='https://fixture/performance-proof')return super.fetch(r);
  const {actor:a}=await r.json(),storage=this.ctx.storage,db=durableStore(storage),now=Date.parse('2026-12-31T16:00:00+03:00');
  const run=fn=>{let returned=0,read=0,calls=0,known=true;const meter={...db,rows(sql,...args){const cursor=storage.sql.exec(sql,...args),rs=cursor.toArray();calls++;returned+=rs.length;if(typeof cursor.rowsRead==='number')read+=cursor.rowsRead;else known=false;return rs;}};const start=performance.now(),value=fn(meter);return {durationMs:performance.now()-start,rowsReturned:returned,rowsRead:known?read:null,queries:calls,value};};
  const pairs={};const home={scope:'period'},search={query:'SI-2026-004999'},q={kind:'All',status:'All',query:'',from:'2026-01-01',to:'2026-12-31',page:1};
  const measure=(name,old,next)=>{pairs[name]={before:run(old),after:run(next)};};
  measure('home',d=>homeProjection(workspaceHomeSource(d,a,home,now,{legacy:true}),home,now),d=>homeProjection(workspaceHomeSource(d,a,home,now),home,now));
  measure('globalSearch',d=>homeProjection(workspaceHomeSource(d,a,search,now,{legacy:true}),search,now),d=>homeProjection(workspaceHomeSource(d,a,search,now),search,now));
  for(const [name,input] of [['firstPage',q],['lastPage',{...q,page:99999}],['openFilter',{...q,status:'Open'}],['textFilter',{...q,query:'SI-2026-004999'}]])measure(name,d=>commercialSalesPage(workspaceSalesSource(d,a,false,input,{legacy:true}),input,false,25),d=>workspaceSalesPagedSource(d,a,input,false,25));
  measure('fullRegister',d=>commercialSalesPage(workspaceSalesSource(d,a,false,q,{legacy:true}),q,false,25,true),d=>commercialSalesPage(workspaceSalesSource(d,a,false,q),q,false,25,true));
  return Response.json(pairs);
 }
}
