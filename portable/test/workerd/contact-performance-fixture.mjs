import {OperationalWorkspace as Scale} from './scale-api-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './scale-api-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {saveParty,workspaceContactSource,workspaceContactsPagedSource,workspaceContactPagedDetail,workspaceContactHistory,workspacePartyStatement} from '../../app/workspace.mjs';
import {contactDirectory,contactDetail} from '../../app/contact-query.mjs';
export class OperationalWorkspace extends Scale{
 async fetch(r){
  if(!['https://fixture/contact-seed','https://fixture/contact-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);
  if(r.url.endsWith('contact-seed')){for(let i=start;i<start+count;i++)saveParty(db,a,{code:'SYN-'+String(i).padStart(5,'0'),kind:i%2?'Customer':'Supplier',name:i%2?'عميل '+i:'Supplier '+i,vat:'',city:'Khobar'});return Response.json({count});}
  const run=fn=>{let returned=0,read=0,calls=0,known=true;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();calls++;returned+=rs.length;if(typeof c.rowsRead==='number')read+=c.rowsRead;else known=false;return rs;}};const t=performance.now(),value=fn(meter);return {durationMs:performance.now()-t,rowsReturned:returned,rowsRead:known?read:null,queries:calls,value};};
  const pairs={},measure=(name,old,next)=>pairs[name]={before:run(old),after:run(next)};
  for(const [name,v] of [['contactsFirst',{kind:'All',query:'',page:1}],['contactsLast',{kind:'All',query:'',page:99999}],['contactSearch',{kind:'All',query:'عميل ٤٩٩٩',page:1}]])measure(name,d=>contactDirectory(workspaceContactSource(d,a),v,25),d=>workspaceContactsPagedSource(d,a,v,25));
  for(const [name,v] of [['historyFirst',{code:'C',kind:'Customer',category:'All',query:'',page:1}],['historyLast',{code:'C',kind:'Customer',category:'All',query:'',page:99999}],['historySearch',{code:'C',kind:'Customer',category:'Invoices',query:'SI-2026-004999',page:1}]])measure(name,d=>contactDetail(workspaceContactSource(d,a,v),v,workspaceContactHistory(d,a,v),a),d=>workspaceContactPagedDetail(d,a,v));
  const statement={code:'C',kind:'Customer',from:'2026-01-01',to:'2026-12-31'};measure('statement',d=>workspacePartyStatement(d,a,statement,null,{legacy:true}),d=>workspacePartyStatement(d,a,statement));
  return Response.json(pairs);
 }
}
