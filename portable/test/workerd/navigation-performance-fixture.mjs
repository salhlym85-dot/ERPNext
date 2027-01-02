import {OperationalWorkspace as Perf} from './performance-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './performance-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {issueTrade,workspaceSalesRecordPosition,workspaceSalesNavigationIds,workspaceTradeNavigationSource,workspaceSalesSource} from '../../app/workspace.mjs';
import {tradeRecordPosition,tradeNavigationIds,recordPosition,commercialSalesPage} from '../../app/sales-query.mjs';
import {WorkspaceReadCache} from '../../app/workspace-read-cache.mjs';
import {projectBranchState} from '../../app/branch-scope.mjs';
import {projectEntitledState} from '../../app/entitlement-policy.mjs';
export class OperationalWorkspace extends Perf{
 async fetch(r){
  if(!['https://fixture/navigation-seed','https://fixture/navigation-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start,count}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);
  const date='2026-12-31';
  if(r.url.endsWith('seed')){
   let last;for(let i=start;i<start+count;i++)last=issueTrade(db,a,{requestId:'quote-'+i,kind:'Quotation',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'18'}],discount:'0',included:false,original:null}).id;
   return Response.json({count,last});
  }
  const run=fn=>{let read=0,returned=0,queries=0;const meter={...db,rows(sql,...args){const cursor=storage.sql.exec(sql,...args),rs=cursor.toArray();if(typeof cursor.rowsRead!=='number')throw Error('Missing native SQLite cursor counter');read+=cursor.rowsRead;returned+=rs.length;queries++;return rs;}};const t=performance.now(),value=fn(meter);return {rowsRead:read,rowsReturned:returned,queries,ms:performance.now()-t,value};};
  const q={kind:'Sales Invoice',status:'All',query:'Customer',from:'2026-01-01',to:date,page:1},t={kind:'Quotation',query:'Customer',from:q.from,to:date,page:1};
  const oldSales=(d,v,actor,id)=>{const r=workspaceSalesRecordPosition(d,actor,v,false,id);if(r!==undefined)return r;const s=workspaceSalesSource(d,actor,false,v),authorized=projectEntitledState(d,actor,projectBranchState(d,actor,s,s.documents.length<=64));return recordPosition(commercialSalesPage(authorized,v,false,25,true).salesPage.rows.map(x=>x.id),id);};
  const newSales=(d,v,actor)=>{const r=workspaceSalesNavigationIds(d,actor,v);if(r!==undefined)return r;const s=workspaceSalesSource(d,actor,false,v),authorized=projectEntitledState(d,actor,projectBranchState(d,actor,s,s.documents.length<=64));return commercialSalesPage(authorized,v,false,25,true).salesPage.rows.map(x=>x.id);};
  const trade=(d,v,actor)=>{const s=workspaceTradeNavigationSource(d,actor,v),authorized=projectEntitledState(d,actor,projectBranchState(d,actor,s,s.commercial.length<=64));return authorized.commercial;};
  const nextTrade=(d,v,actor)=>tradeNavigationIds(trade(d,v,actor),v);
  const invoiceIds=workspaceSalesNavigationIds(db,a,q),tradeIds=nextTrade(db,t,a);
  const summaries={};
  const compare=(name,v,actor,ids,old,produce)=>{const cache=new WorkspaceReadCache();const before=run(d=>ids.map(id=>old(d,v,actor,id)));const after=run(d=>ids.map(id=>recordPosition(cache.get(d,actor,name,{...v,page:1},()=>produce(d,v,actor)),id)));summaries[name]={before,after,hits:cache.hits,misses:cache.misses};};
  const selected=ids=>[ids[0],ids[1],ids[500],ids[501],ids.at(-1)];
  compare('invoices',q,a,selected(invoiceIds),oldSales,newSales);
  compare('quotes',t,a,selected(tradeIds),(d,v,actor,id)=>tradeRecordPosition(trade(d,v,actor),v,id),nextTrade);
  const scoped={...a,role:'accountant',roleProfile:{viewModules:['sales'],operations:['state'],branchCodes:['MAIN'],costs:true,profits:true}};
  // Scope fallback and uncommon filters must preserve exactly the same rank.
  compare('branchInvoices',q,scoped,selected(invoiceIds),oldSales,newSales);
  compare('branchQuotes',t,scoped,selected(tradeIds),(d,v,actor,id)=>tradeRecordPosition(trade(d,v,actor),v,id),nextTrade);
  const other={...a,role:'accountant',roleProfile:{viewModules:['sales'],operations:['state'],branchCodes:['NO-SUCH-BRANCH'],costs:true,profits:true}};
  compare('excludedBranch',q,other,[invoiceIds[0]],oldSales,newSales);
  compare('filtered', {...q,status:'Open',party:'C',query:'customer'},a,selected(invoiceIds),oldSales,newSales);
  return Response.json({summaries,invoiceIds:invoiceIds.slice(0,3),tradeIds:tradeIds.slice(0,3),invoiceCount:invoiceIds.length,tradeCount:tradeIds.length});
 }
}
