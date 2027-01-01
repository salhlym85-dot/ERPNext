import {OperationalWorkspace as Base} from './commercial-lookup-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './commercial-lookup-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {issueStockEntry,issueStockCount} from '../../app/workspace.mjs';
export class OperationalWorkspace extends Base{
 async fetch(r){if(r.url!=='https://fixture/inventory-write-proof')return super.fetch(r);
  const {actor:a}=await r.json(),storage=this.ctx.storage,db=durableStore(storage),date='2026-12-31',base={date,memo:'Scale test',differenceAccount:'5101'};
  const commands={receipt:{...base,requestId:'stock-receipt',purpose:'Material Receipt',lines:[{item:'ITEM-00000',warehouse:'MAIN',quantity:'3',rateMinor:777}]},issue:{...base,requestId:'stock-issue',purpose:'Material Issue',lines:[{item:'G',warehouse:'MAIN',quantity:'1'}]},transfer:{...base,requestId:'stock-transfer',purpose:'Material Transfer',differenceAccount:null,lines:[{item:'G',fromWarehouse:'MAIN',toWarehouse:'AUX',quantity:'2'}]},count:{...base,requestId:'stock-count',lines:[{item:'ITEM-00002',warehouse:'MAIN',expectedSeq:0,expectedQuantity:0,countedQuantity:5,receiptRateMinor:1000}]}};
  const run=fn=>{let returned=0,read=0,calls=0,known=true,value;const meter={...db,transaction:f=>f(),rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();calls++;returned+=rs.length;if(typeof c.rowsRead==='number')read+=c.rowsRead;else known=false;return rs;}};const t=performance.now(),rollback=new Error('fixture rollback');try{db.transaction(()=>{const result=fn(meter),ids=[result.id,result.receiptDoc,result.issueDoc].filter(Boolean);value={result,docs:ids.map(id=>({id,fiscal:db.rows('SELECT id,kind,date,payload,result,sealed FROM p_doc WHERE tenant=? AND id=?',a.tenant,id)[0]??null,gl:db.rows('SELECT * FROM p_gl WHERE tenant=? AND id=?',a.tenant,id),stock:db.rows('SELECT * FROM p_stock WHERE tenant=? AND id=?',a.tenant,id)}))};throw rollback;});}catch(e){if(e!==rollback)throw e;}return {durationMs:performance.now()-t,rowsReturned:returned,rowsRead:known?read:null,queries:calls,value};};
  const pairs={};for(const [name,cmd] of Object.entries(commands)){const post=(d,legacy)=>name==='count'?issueStockCount(d,a,cmd,{legacy}):issueStockEntry(d,a,cmd,false,{legacy});pairs[name]={before:run(d=>post(d,true)),after:run(d=>post(d,false))};}
  return Response.json({pairs,commands});
 }
}
