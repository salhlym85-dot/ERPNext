import {OperationalWorkspace as Scale} from './scale-api-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './scale-api-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {postWorkspaceJournal} from '../../app/workspace.mjs';
import {WorkspaceReadCache} from '../../app/workspace-read-cache.mjs';
import {accountingPage} from '../../app/accounting-view.mjs';
export class OperationalWorkspace extends Scale{
 async fetch(r){
  if(!['https://fixture/accounting-seed','https://fixture/accounting-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);
  if(r.url.endsWith('accounting-seed')){for(let i=start;i<start+count;i++)postWorkspaceJournal(db,a,{requestId:'synthetic-journal-'+i,kind:'Manual Journal',date:'2026-12-31',memo:'Synthetic '+i,lines:[{account:'1105',debit:100,credit:0},{account:'3100',debit:0,credit:100}],original:null});return Response.json({count});}
  const c=db.rows('SELECT * FROM w_company WHERE tenant=?',a.tenant)[0];
  const run=fn=>{let returned=0,read=0,calls=0,known=true;const meter={...db,rows(sql,...args){const cursor=storage.sql.exec(sql,...args),rs=cursor.toArray();calls++;returned+=rs.length;if(typeof cursor.rowsRead==='number')read+=cursor.rowsRead;else known=false;return rs;}};const t=performance.now(),value=fn(meter);return {durationMs:performance.now()-t,rowsReturned:returned,rowsRead:known?read:null,queries:calls,value};};
  const pairs={},q={from:'2026-01-01',to:'2026-12-31',page:1};
  for(const [name,v] of [['overview',{...q,tab:'overview'}],['first',{...q,tab:'journals'}],['last',{...q,tab:'journals',page:99999}],['search',{...q,tab:'journals',query:'SI-2026-004999'}],['manualSearch',{...q,tab:'journals',query:'Synthetic 24'}],['trial',{...q,tab:'reports',report:'trial'}],['vat',{...q,tab:'reports',report:'vat'}],['ledger',{...q,tab:'ledger',account:'1105'}]])pairs[name]={before:run(d=>accountingPage(d,a,c,v,false,{legacy:true})),after:run(d=>accountingPage(d,a,c,v))};
  const cache=new WorkspaceReadCache(),first={...q,tab:'journals'},search={...first,query:'SI-2026-004999'};accountingPage(db,a,c,first,false,{readCache:cache});
  pairs.cachedFilter={before:run(d=>accountingPage(d,a,c,search)),after:run(d=>accountingPage(d,a,c,search,false,{readCache:cache}))};
  const mutation={requestId:'cache-proof-post',kind:'Manual Journal',date:'2026-12-31',memo:'Cache proof',lines:[{account:'1105',debit:1,credit:0},{account:'3100',debit:0,credit:1}],original:null};postWorkspaceJournal(db,a,mutation);
  pairs.invalidatedCache={before:run(d=>accountingPage(d,a,c,first)),after:run(d=>accountingPage(d,a,c,first,false,{readCache:cache}))};
  return Response.json(pairs);
 }
}
