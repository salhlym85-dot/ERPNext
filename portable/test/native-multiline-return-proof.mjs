// Differential proof from the three actual, submitted ERPNext linked notes.
// The four originals were posted on the same isolated MariaDB site and are
// also included in the native multi-line invoice fixture.
import {initializePosting,postReferenceInvoice,postReferenceReturn,invoiceOutstanding,referenceReturnBalance} from '../src/reference-posting.mjs';
import {multilineAuth,nativeMultilineCommand,minor} from './native-multiline-proof.mjs';
const sorted=rows=>[...rows].sort((a,b)=>a.account.localeCompare(b.account));
const equal=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(label+' '+JSON.stringify(a)+' != '+JSON.stringify(b));};
const rate=f=>{
 const n=BigInt(f.valuationDenominator?f.valuationNumerator:f.retainedValuationNumerator);
 const d=BigInt(f.valuationDenominator||f.retainedValuationDenominator);
 return Number((2n*n*10000000n+d)/(2n*d))/1e9;
};
export const nativeNoteCommand=n=>({id:n.id,date:'2026-12-31',original:n.original,lines:n.adjustments.map(([originalLineIndex,q])=>({originalLineIndex,quantity:String(q)}))});
export function nativeMultilineReturnProof(db,originals,fixture,a={...multilineAuth,tenant:'synthetic-native-multiline-return'}){
 initializePosting(db);
 const seq=new Map();let gl=0,stock=0,links=0;
 for(const id of fixture.originals){
  const c=originals.cases.find(c=>c.id===id);if(!c)throw Error('Missing native invoice fixture');
  const p=postReferenceInvoice(db,a,nativeMultilineCommand(c));gl+=p.gl.length;stock+=(p.stocks??[]).length;
  for(const s of p.stocks??[]){const k=s.item+'\0'+s.warehouse;seq.set(k,s.seq);}
 }
 for(const n of fixture.notes){
  const cmd=nativeNoteCommand(n),p=postReferenceReturn(db,a,cmd);
  equal([p.calculation.netMinor,p.calculation.taxMinor,p.calculation.totalMinor,p.calculation.discountMinor],[minor(n.net),minor(n.tax),minor(n.total),minor(n.discount)],n.label+' totals');
  equal(p.calculation.lines,n.items.map(i=>({amountMinor:minor(i.amount),netMinor:minor(i.net_amount),netRateMinor:minor(i.net_rate),unitMinor:minor(i.rate)})),n.label+' line totals');
  equal(sorted(p.gl),sorted(n.gl.map(g=>({account:g.account,debit:minor(g.debit),credit:minor(g.credit)}))),n.label+' exact posted GL');
  equal([p.ple.invoice,p.ple.account,p.ple.amountMinor],[n.ple[0].against_voucher_no,n.ple[0].account,minor(n.ple[0].amount)],n.label+' PLE');
  equal([invoiceOutstanding(db,a,n.original),referenceReturnBalance(db,a,n.id)],[minor(n.originalOutstanding),minor(n.noteOutstanding)],n.label+' separate outstanding');
  const cap=db.rows('SELECT line_idx,qty_micros FROM p_return_line WHERE tenant=? AND id=? ORDER BY line_idx',a.tenant,n.id);
  equal(cap,n.adjustments.map(([line_idx,q])=>({line_idx,qty_micros:Math.round(q*1000000)})),n.label+' immutable quantity caps');
  const ss=p.stocks??[];equal(ss.length,n.stock.length,n.label+' SLE count');
  for(const [i,s] of ss.entries()){
   const expected=n.stock[i],wh=expected.warehouse.replace(' - NSR','').replaceAll(' ','-'),k=s.item+'\0'+s.warehouse,next=(seq.get(k)??0)+1;seq.set(k,next);
   equal([s.lineIndex,s.item,s.warehouse,s.seq,s.quantity,s.balanceQty,s.balanceValueMinor,s.valueDiffMinor],[expected.originalLineIndex,expected.item_code,wh,next,expected.actual_qty,expected.qty_after_transaction,minor(expected.stock_value),minor(expected.stock_value_difference)],n.label+' stock movement');
   const vr=rate(s.fifo);equal(vr,expected.valuation_rate,n.label+' native valuation rate');
   equal(s.balanceQty?s.fifo.layers.map(([q,m])=>[q,m/100]):[[0,vr]],expected.stock_queue,n.label+' native stock layers');
   const saved=db.rows('SELECT line_idx,seq,quantity,balance_qty,balance_value,value_diff FROM p_stock WHERE tenant=? AND id=? AND line_idx=?',a.tenant,n.id,s.lineIndex)[0];
   equal([saved.line_idx,saved.seq,saved.quantity,saved.balance_qty,saved.balance_value,saved.value_diff],[s.lineIndex,s.seq,s.quantity,s.balanceQty,s.balanceValueMinor,s.valueDiffMinor],n.label+' persisted stock');
  }
  gl+=p.gl.length;stock+=ss.length;links+=n.adjustments.length;
  equal(postReferenceReturn(db,a,cmd).replayed,true,n.label+' replay');
 }
 const count=t=>db.rows('SELECT COUNT(*) AS n FROM '+t+' WHERE tenant=?',a.tenant)[0].n;
 equal([count('p_doc'),count('p_gl'),count('p_ple'),count('p_stock'),count('p_fifo'),count('p_return'),count('p_return_line')],[fixture.originals.length+fixture.notes.length,gl,fixture.originals.length+fixture.notes.length,stock,stock,fixture.notes.length,links],'no duplicate note or linked ledger');
 return {state:'PASS',documents:count('p_doc'),notes:count('p_return'),gl,stock,links};
}
