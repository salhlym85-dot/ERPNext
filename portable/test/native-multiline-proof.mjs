// Shared fixture checker for Node SQLite and actual local Worker runtime.
// Input is captured from submitted native ERPNext invoices, not derived
// from the portable engine. Synthetic company and exact bounded account map.
import {initializePosting,postReferenceInvoice,invoiceOutstanding} from '../src/reference-posting.mjs';
export const multilineAuth={tenant:'synthetic-native-multiline',capabilities:['invoice:post','invoice:read','payment:post','return:post'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,
 accounts:{receivable:'Debtors - NSR',payable:'Creditors - NSR',cash:'Cash - NSR',revenue:'Sales - NSR',expense:'Cost of Goods Sold - NSR',outputTax:'NEXT Output VAT - NSR',inputTax:'NEXT Input VAT - NSR',inventory:'Stock In Hand - NSR'},
 items:{'STOCK-A':{wholeUnit:true,stock:true,warehouse:'Stores',warehouses:['Stores','Finished-Goods'],valuationMethod:'FIFO'},'STOCK-B':{wholeUnit:true,stock:true,warehouse:'Stores',valuationMethod:'FIFO'},SERVICE:{wholeUnit:false,stock:false},'SERVICE-NOS':{wholeUnit:true,stock:false}}};
export const minor=v=>Math.round(Number(v)*100);
const warehouseId=v=>v.replace(' - NSR','').replaceAll(' ','-');
export const nativeMultilineCommand=c=>({id:c.id,kind:c.kind,date:'2026-12-31',lines:c.input.lines.map(([item,quantity,unitPrice,wh])=>({item,quantity:String(quantity),unitPrice:String(unitPrice),...(wh?{warehouse:warehouseId(wh)}:{})})),discount:String(c.input.discount),included:c.input.included});
const sorted=rows=>[...rows].sort((a,b)=>a.account.localeCompare(b.account));
const equal=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(label+' '+JSON.stringify(a)+' != '+JSON.stringify(b));};
const nativeRate=f=>{
 const n=BigInt(f.valuationDenominator?f.valuationNumerator:f.retainedValuationNumerator);
 const d=BigInt(f.valuationDenominator||f.retainedValuationDenominator);
 // SAR stock valuation precision: 9 decimals; minor currency ratio /100.
 return Number((2n*n*10000000n+d)/(2n*d))/1e9;
};
export function nativeMultilineProof(db,fixture,auth=multilineAuth){
 initializePosting(db);
 const expectedSeq=new Map();let moves=0,glRows=0;
 for(const c of fixture.cases){
  const cmd=nativeMultilineCommand(c),actual=postReferenceInvoice(db,auth,cmd);
  equal([actual.calculation.netMinor,actual.calculation.taxMinor,actual.calculation.totalMinor],[minor(c.net),minor(c.tax),minor(c.total)],c.label+' totals');
  equal(actual.calculation.lines,c.items.map(i=>({amountMinor:minor(i.amount),netMinor:minor(i.net_amount),netRateMinor:minor(i.net_rate),unitMinor:minor(i.rate)})),c.label+' line amounts');
  equal(sorted(actual.gl),sorted(c.gl.map(g=>({account:g.account,debit:minor(g.debit),credit:minor(g.credit)}))),c.label+' posted GL');
  equal([actual.ple.invoice,actual.ple.account,actual.ple.amountMinor],[c.ple[0].against_voucher_no,c.ple[0].account,minor(c.ple[0].amount)],c.label+' PLE');
  equal(invoiceOutstanding(db,auth,c.id),minor(c.outstanding),c.label+' outstanding');
  const stocks=actual.stocks??[];equal(stocks.length,c.stock.length,c.label+' SLE count');moves+=stocks.length;glRows+=actual.gl.length;
  for(const [i,n] of c.stock.entries()){
   const s=stocks[i],warehouse=warehouseId(n.warehouse);
   const key=n.item_code+'\0'+warehouse,seq=(expectedSeq.get(key)??0)+1;expectedSeq.set(key,seq);
   equal([s.lineIndex,s.item,s.warehouse,s.seq,s.quantity,s.balanceQty,s.balanceValueMinor,s.valueDiffMinor],[n.lineIndex,n.item_code,warehouse,seq,n.actual_qty,n.qty_after_transaction,minor(n.stock_value),minor(n.stock_value_difference)],c.label+' SLE');
   const rate=nativeRate(s.fifo);equal(rate,n.valuation_rate,c.label+' native exact valuation rate');
   const nativeQueue=s.balanceQty?s.fifo.layers.map(([qty,minor])=>[qty,minor/100]):[[0,rate]];
   equal(nativeQueue,n.stock_queue,c.label+' native ordered queue');
   equal(s.rateMinor,minor(n.valuation_rate),c.label+' minor display rate');
   const stored=db.rows('SELECT line_idx,seq,quantity,balance_qty,balance_value,value_diff FROM p_stock WHERE tenant=? AND id=? AND line_idx=?',auth.tenant,c.id,s.lineIndex)[0];
   equal([stored.line_idx,stored.seq,stored.quantity,stored.balance_qty,stored.balance_value,stored.value_diff],[s.lineIndex,seq,s.quantity,s.balanceQty,s.balanceValueMinor,s.valueDiffMinor],c.label+' persisted SLE');
   const persisted=db.rows('SELECT queue FROM p_fifo WHERE tenant=? AND id=? AND line_idx=?',auth.tenant,c.id,s.lineIndex)[0];equal(JSON.parse(persisted.queue),s.fifo.layers,c.label+' persisted queue');
  }
  equal(postReferenceInvoice(db,auth,cmd).replayed,true,c.label+' replay');
 }
 const count=t=>db.rows('SELECT COUNT(*) AS n FROM '+t+' WHERE tenant=?',auth.tenant)[0].n;
 equal([count('p_doc'),count('p_gl'),count('p_ple'),count('p_stock'),count('p_fifo')],[fixture.cases.length,glRows,fixture.cases.length,moves,moves],'no duplicated rows');
 return {state:'PASS',documents:fixture.cases.length,gl:glRows,ple:fixture.cases.length,stock:moves,queues:moves};
}
