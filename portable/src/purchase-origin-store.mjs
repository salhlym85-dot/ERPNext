// Read only sealed, tenant-scoped stock evidence. Reconstruct receipt billing
// positions and provenance on demand; the final price adjustment is atomic
// with the supplier note and does not rewrite preceding stock or GL entries.
import {billedReceiptRanges,traceInventoryOrigin,planOriginAdjustment} from './inventory-origin.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const getDoc=(db,t,id)=>{
 const r=db.rows('SELECT id,date,kind,payload,result FROM p_doc WHERE tenant=? AND id=? AND sealed=1',t,id)[0];
 ok(r,'Missing inventory source document');return {...r,payload:JSON.parse(r.payload),result:JSON.parse(r.result)};
};
const getStock=(db,t,id,index)=>{
 const s=db.rows('SELECT item,warehouse,quantity,value_diff FROM p_stock WHERE tenant=? AND id=? AND line_idx=?',t,id,index)[0];ok(s,'Missing inventory source row');return s;
};
const table=(db,name)=>!!db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name).length;
function receiptSeeds(db,t,source,index){
 const cmd=source.payload.command;
 if(!cmd.billingOrder){const s=getStock(db,t,source.id,index);ok(s.quantity>0,'Original purchase did not receive inventory');return [{doc:source.id,lineIndex:index,item:s.item,ranges:[{offset:0,quantity:s.quantity}]}];}
 const a=cmd.allocations?.[index];ok(a&&Array.isArray(a.links),'Unknown original billed receipt');
 const events=db.rows("SELECT id,kind,payload,result FROM p_doc WHERE tenant=? AND sealed=1 AND (json_extract(payload,'$.command.billingOrder')=? OR json_extract(payload,'$.creditOrder')=? OR (kind='Purchase Receipt Return' AND json_extract(payload,'$.command.order')=?)) ORDER BY rowid",t,cmd.billingOrder,cmd.billingOrder,cmd.billingOrder);
 return a.links.map(link=>{
  const receipt=getDoc(db,t,link.doc),pos=receipt.payload.command.lines.findIndex(l=>l.lineIndex===a.lineIndex),s=getStock(db,t,receipt.id,pos),history=[];
  ok(receipt.kind==='Purchase Receipt'&&receipt.payload.command.order===cmd.billingOrder&&s.quantity>0,'Invalid original billed source');
  for(const row of events){const p=JSON.parse(row.payload),r=JSON.parse(row.result);
   if(row.kind==='Purchase Invoice')for(const [i,l] of p.command.allocations.entries())if(l.lineIndex===a.lineIndex)for(const x of l.links.filter(x=>x.doc===link.doc))history.push({kind:'Bill',key:row.id+':'+i,quantity:x.quantity});
   if(row.kind==='Purchase Return')for(const l of p.creditAllocations.filter(l=>l.orderLineIndex===a.lineIndex))for(const x of l.links.filter(x=>x.doc===link.doc))history.push({kind:'Credit',key:p.original+':'+l.originalLineIndex,quantity:x.quantity});
   if(row.kind==='Purchase Receipt Return'&&p.command.returnAgainst===link.doc)for(const l of r.returnLines.filter(l=>l.lineIndex===a.lineIndex))history.push({kind:'Return',quantity:l.quantity});
  }
  const ranges=billedReceiptRanges(s.quantity,history,source.id+':'+index);return {doc:receipt.id,lineIndex:pos,item:s.item,ranges};
 });
}
function traceEvents(db,t,seeds,source,overlay){
 const items=new Set(seeds.map(s=>s.item));
 const linked=table(db,'m_completion')?db.rows('SELECT issue_doc issue,receipt_doc receipt FROM m_completion WHERE tenant=?',t):[];
 // Archive replay restores immutable stock commands before rebuilding the
 // completion table. Reserved MFG source pairs can be reconstructed now,
 // with the exact sealed equal-value opposite-entry evidence checked.
 const requests=table(db,'w_request')?db.rows("SELECT a.doc issue,b.doc receipt FROM w_request a JOIN w_request b ON b.tenant=a.tenant AND b.request=substr(a.request,1,length(a.request)-4)||'-IN' JOIN p_doc x ON x.tenant=a.tenant AND x.id=a.doc AND x.sealed=1 JOIN p_doc y ON y.tenant=b.tenant AND y.id=b.doc AND y.sealed=1 WHERE a.tenant=? AND a.request LIKE 'MFG-%-OUT'",t):[];
 for(const m of requests){const x=getDoc(db,t,m.issue),y=getDoc(db,t,m.receipt);ok(x.kind==='Stock Entry'&&y.kind==='Stock Entry'&&x.date===y.date&&x.result.purpose==='Material Issue'&&y.result.purpose==='Material Receipt'&&x.result.valueMinor===y.result.valueMinor&&x.result.gl.length===y.result.gl.length&&x.result.gl.every(g=>y.result.gl.some(r=>r.account===g.account&&r.debit===g.credit&&r.credit===g.debit)),'Invalid manufacturing cost provenance');}
 const manufacturing=requests.length?requests:linked;
 ok(linked.every(m=>manufacturing.some(k=>k.issue===m.issue&&k.receipt===m.receipt)),'Manufacturing link differs from reserved sources');
 // Restrict replay to connected inventory items, including manufactured
 // outputs descended from the purchase; unrelated ledgers are not read.
 const manufacturingSources=manufacturing.map(m=>({...m,inputs:db.rows('SELECT DISTINCT item FROM p_stock WHERE tenant=? AND id=?',t,m.issue).map(s=>s.item),outputs:db.rows('SELECT DISTINCT item FROM p_stock WHERE tenant=? AND id=?',t,m.receipt).map(s=>s.item)}));
 let changed=true;while(changed){changed=false;for(const m of manufacturingSources)if(m.inputs.some(i=>items.has(i)))for(const i of m.outputs)if(!items.has(i)){items.add(i);changed=true;}}
 const relevant=[...items];ok(relevant.length<=500,'Source valuation crosses too many manufactured items; split the operation');
 const sql=`SELECT s.*,f.queue,d.kind,d.payload,d.result FROM p_stock s JOIN p_doc d ON d.tenant=s.tenant AND d.id=s.id LEFT JOIN p_fifo f ON f.tenant=s.tenant AND f.id=s.id AND f.line_idx=s.line_idx WHERE s.tenant=? AND d.sealed=1 AND s.item IN (${relevant.map(()=>'?').join(',')}) ORDER BY d.rowid,s.line_idx`;
 const rows=db.rows(sql,t,...relevant),events=[],saleReturns=[],supplierReturns=[],originals=new Map();
 function original(id,index){const k=id+'|'+index;if(!originals.has(k))originals.set(k,getStock(db,t,id,index));return originals.get(k);}
 for(const s of rows){
  ok(s.queue,'Source valuation requires authoritative FIFO evidence');const p=JSON.parse(s.payload),r=JSON.parse(s.result);
  const e={doc:s.id,lineIndex:s.line_idx,item:s.item,warehouse:s.warehouse,seq:s.seq,date:s.date,quantity:s.quantity,balanceQty:s.balance_qty,balanceValueMinor:s.balance_value,layers:JSON.parse(s.queue)};
  if(s.kind==='Stock Entry'&&r.purpose==='Material Transfer')e.transferKey=s.id+':'+Math.floor(s.line_idx/2);
  else if(s.quantity<0){
   if(s.kind==='Sales Invoice')e.expenseAccount=p.policy.accounts.expense;
   else if(s.kind==='Delivery Note')e.expenseAccount=p.policy.counterAccount;
   else if(s.kind==='Stock Entry'&&r.purpose==='Material Issue')e.expenseAccount=p.policy.difference;
   else if(s.kind==='Purchase Return'||s.kind==='Purchase Receipt Return'){
    const originalId=r.original,originalIdx=s.kind==='Purchase Return'?s.line_idx:r.returnLines[s.line_idx]?.sourceIndex;
    ok(Number.isInteger(originalIdx),'Missing purchase return origin');
    const o=original(originalId,originalIdx);e.returnRate={numerator:Math.abs(o.value_diff),denominator:Math.abs(o.quantity)};
    e.expenseAccount=s.kind==='Purchase Return'?p.policy.accounts.expense:p.policy.varianceAccount;
    supplierReturns.push({doc:s.id,lineIndex:s.line_idx,excluded:!source.payload.command.billingOrder&&originalId===source.id&&seeds.some(seed=>seed.lineIndex===originalIdx&&seed.doc===originalId)});
   }else throw Error('Unsupported source stock withdrawal '+s.kind);
  }else if(s.quantity>0&&['Sales Return','Delivery Return'].includes(s.kind)){
   const originalIdx=s.kind==='Sales Return'?s.line_idx:r.returnLines[s.line_idx].sourceIndex;
   saleReturns.push({doc:s.id,lineIndex:s.line_idx,original:r.original,sourceIndex:originalIdx});
  }else if(s.quantity===0){ok(r.stockCostAdjustment===true,'Unknown zero-quantity stock valuation');e.valuation=true;}
  events.push(e);
 }
 for(const o of overlay.filter(s=>items.has(s.item)))events.push({doc:o.doc,lineIndex:o.lineIndex,item:o.item,warehouse:o.warehouse,seq:o.seq,date:o.date,quantity:0,balanceQty:o.balanceQty,balanceValueMinor:o.balanceValueMinor,layers:o.fifo.layers,valuation:true});
 return {events,saleReturns,supplierReturns,manufacturing};
}
export function planPurchaseStockCost(db,a,source,index,delta,date,overlay=[]){
 const t=a.tenant,sourceDoc=getDoc(db,t,source.id),seeds=receiptSeeds(db,t,sourceDoc,index);
 ok(seeds.some(s=>s.ranges.length),'No remaining billed receipt position for adjustment');
 const replay=traceEvents(db,t,seeds,sourceDoc,overlay),trace=traceInventoryOrigin(replay.events,seeds,replay);
 const plan=planOriginAdjustment(trace,delta);
 // Do not modify a previous closed period or silently post backdated cost.
 ok(replay.events.every(e=>e.date<=date),'Backdated stock cost adjustment not supported');
 return {stock:plan.stock.map(s=>({...s,date})),expenses:plan.expenses,inventoryMinor:plan.inventoryMinor};
}
