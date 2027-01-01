import {OperationalWorkspace as Scale} from './scale-api-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './scale-api-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {issueAllocatedPayment,issuePaymentReversal,workspacePaymentView} from '../../app/workspace.mjs';
import {WorkspaceReadCache} from '../../app/workspace-read-cache.mjs';
const date='2026-12-31';
export class OperationalWorkspace extends Scale{
 async fetch(r){
  if(!['https://fixture/payment-seed','https://fixture/payment-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0,mode='both',name='history'}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);
  if(r.url.endsWith('payment-seed')){for(let i=start;i<start+count;i++){const invoice='SI-2026-'+String(i+1).padStart(6,'0'),p=issueAllocatedPayment(db,a,{requestId:'synthetic-payment-'+i,date,direction:'Receive',party:'C',account:'1105',amountMinor:100,allocations:[{invoice,amountMinor:100}]});if(i%10===0)issuePaymentReversal(db,a,{requestId:'synthetic-reversal-'+i,original:p.id,date,reason:'Synthetic correction'});}return Response.json({count});}
  const run=fn=>{let returned=0,read=0,calls=0;const meter={...db,rows(sql,...args){const cursor=storage.sql.exec(sql,...args),rs=cursor.toArray();calls++;returned+=rs.length;read+=cursor.rowsRead;return rs;}};const t=performance.now(),value=fn(meter);return {durationMs:performance.now()-t,rowsReturned:returned,rowsRead:read,queries:calls,value};};
  const q={from:'2026-01-01',to:date,asOf:date,tab:'history',side:'All',query:'',party:'',page:1,status:'All'},cases=[['history',q],['last',{...q,page:99999}],['search',{...q,query:'قبض'}],['aging',{...q,tab:'aging'}],['compose',{...q,tab:'compose',side:'Customer',party:'C'}]],pairs={};
  const selected=cases.find(([key])=>key===name);if(!selected)throw Error('Invalid payment proof case');
  if(mode==='repeat'){const cache=new WorkspaceReadCache();cache.get(db,a,'/payment-view',q,()=>workspacePaymentView(db,a,q));return Response.json({before:run(d=>workspacePaymentView(d,a,q)),after:run(d=>cache.get(d,a,'/payment-view',q,()=>workspacePaymentView(d,a,q)))});}
  return Response.json(run(d=>workspacePaymentView(d,a,selected[1],false,{legacy:mode==='before'})));

 }
}
