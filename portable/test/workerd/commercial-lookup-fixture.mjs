import {OperationalWorkspace as Contact} from './contact-performance-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './contact-performance-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {saveItem,workspaceSalesDetailSource,workspaceSalesTradeDetailSource,issueInvoice,issueTrade,issueReceipt,issueSupplierPayment} from '../../app/workspace.mjs';
import {projectBranchState} from '../../app/branch-scope.mjs';
import {commercialWorkflow} from '../../app/commercial-workflow.mjs';
export class OperationalWorkspace extends Contact{
 async fetch(r){if(r.url==='https://fixture/commercial-write-proof'){
  const {actor:a}=await r.json(),storage=this.ctx.storage,db=durableStore(storage),date='2026-12-31',pairs={};
  const invoice={requestId:'write-sale',kind:'Sales Invoice',date,party:'C',lines:[{item:'G',warehouse:'MAIN',quantity:'2',unitPrice:'12.34'},{item:'ITEM-04999',quantity:'1.25',unitPrice:'89.10'},{item:'G',warehouse:'MAIN',quantity:'1',unitPrice:'15'}],discount:'2.50',included:false};
  const trade={...invoice,requestId:'write-quotation',kind:'Quotation',original:null},receipt={requestId:'write-receipt',invoice:'SI-2026-000001',date,amountMinor:100},pay={requestId:'write-pay',invoice:'PI-2026-000001',date,amountMinor:500};
  const run=fn=>{let returned=0,read=0,calls=0,known=true,value;const meter={...db,transaction:f=>f(),rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();calls++;returned+=rs.length;if(typeof c.rowsRead==='number')read+=c.rowsRead;else known=false;return rs;}};const t=performance.now(),rollback=new Error('fixture rollback');try{db.transaction(()=>{const result=fn(meter),fiscal=db.rows('SELECT id,kind,date,payload,result,sealed FROM p_doc WHERE tenant=? AND id=?',a.tenant,result.id)[0]??null,gl=db.rows('SELECT * FROM p_gl WHERE tenant=? AND id=?',a.tenant,result.id),ple=db.rows('SELECT * FROM p_ple WHERE tenant=? AND id=?',a.tenant,result.id),stock=db.rows('SELECT * FROM p_stock WHERE tenant=? AND id=?',a.tenant,result.id);value={result,fiscal,gl,ple,stock};throw rollback;});}catch(e){if(e!==rollback)throw e;}return {durationMs:performance.now()-t,rowsReturned:returned,rowsRead:known?read:null,queries:calls,value};};
  for(const [name,fn] of [['invoice',(d,legacy)=>issueInvoice(d,a,invoice,null,false,false,{legacy})],['quotation',(d,legacy)=>issueTrade(d,a,trade,{legacy})],['receipt',(d,legacy)=>issueReceipt(d,a,receipt,{legacy})],['payment',(d,legacy)=>issueSupplierPayment(d,a,pay,{legacy})]])pairs[name]={before:run(d=>fn(d,true)),after:run(d=>fn(d,false))};
  return Response.json({pairs,invoice,trade,receipt,pay});
 }if(r.url==='https://fixture/commercial-detail-proof'){
  const {actor:a,quote,po}=await r.json(),storage=this.ctx.storage,db=durableStore(storage),scoped={...a,role:'accountant',roleProfile:{viewModules:['sales','purchasing','inventory'],operations:['credit-allocation','allocated-payment','credit-refund'],branchCodes:['MAIN'],costs:true,profits:true}};
  const run=fn=>{let returned=0,read=0,calls=0,known=true;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();calls++;returned+=rs.length;if(typeof c.rowsRead==='number')read+=c.rowsRead;else known=false;return rs;}};const t=performance.now(),value=fn(meter);return {durationMs:performance.now()-t,rowsReturned:returned,rowsRead:known?read:null,queries:calls,value};};
  const pairs={},measure=(name,old,next)=>pairs[name]={before:run(old),after:run(next)};
  for(const [actor,tag] of [[a,'owner'],[scoped,'branch']]){
   for(const [id,name] of [['SI-2026-000001','open'],['SI-2026-000002','credited'],['SI-2026-000003','other']]){const v={id};measure(tag+'-'+name,d=>projectBranchState(d,actor,workspaceSalesDetailSource(d,actor,v,false,{legacy:true})),d=>projectBranchState(d,actor,workspaceSalesDetailSource(d,actor,v),true));}
   const v={id:quote,kind:'Quotation'};measure(tag+'-quotation',d=>projectBranchState(d,actor,workspaceSalesTradeDetailSource(d,actor,v,false,{legacy:true})),d=>projectBranchState(d,actor,workspaceSalesTradeDetailSource(d,actor,v),true));
   const pv={id:po,kind:'Purchase Order'};measure(tag+'-purchase-order',d=>projectBranchState(d,actor,workspaceSalesTradeDetailSource(d,actor,pv,true,{legacy:true})),d=>projectBranchState(d,actor,workspaceSalesTradeDetailSource(d,actor,pv,true),true));
   measure(tag+'-workflow',d=>commercialWorkflow(d,actor,'SI-2026-000001',false,{legacy:true}),d=>commercialWorkflow(d,actor,'SI-2026-000001'));
  }
  return Response.json(pairs);
 }if(r.url!=='https://fixture/master-item-seed')return super.fetch(r);const {actor:a,start,count}=await r.json(),db=durableStore(this.ctx.storage);for(let i=start;i<start+count;i++)saveItem(db,a,{code:'ITEM-'+String(i).padStart(5,'0'),name:'صنف '+i,stock:i%2===0,wholeUnit:i%2===0,warehouse:i%2===0?'MAIN':''});return Response.json({count});}
}
