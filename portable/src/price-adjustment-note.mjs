// Pure accounting-only price correction planner. Unlike a goods return this
// never changes quantity, FIFO, delivery, fulfillment or inventory. Amounts
// are integer halalas; tax follows the original invoice's immutable policy.
// Not a ZATCA clearance/issuance implementation.
const ok=(v,m)=>{if(!v)throw Error(m);};
const LIMIT=1_000_000_000_000;
const integer=(n,min=0,max=LIMIT)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const add=(a,b)=>{const n=a+b;ok(integer(n,-LIMIT,LIMIT),'Adjustment amount out of range');return n;};
const sum=a=>a.reduce(add,0);
const tax=(net,bps)=>Number((BigInt(net)*BigInt(bps)+5000n)/10000n);
function normalizeLines(lines,count){
 ok(Array.isArray(lines)&&lines.length>=1&&lines.length<=100,'Invalid adjustment lines');
 const seen=new Set();
 return lines.map(r=>{
  ok(r&&typeof r==='object'&&Object.keys(r).length===2&&integer(r.originalLineIndex,0,count-1)&&integer(r.netMinor,1)&&!seen.has(r.originalLineIndex),'Invalid or duplicate price adjustment line');
  seen.add(r.originalLineIndex);return {originalLineIndex:r.originalLineIndex,netMinor:r.netMinor};
 }).sort((a,b)=>a.originalLineIndex-b.originalLineIndex);
}
export function planPriceAdjustment({original,previous=[],direction,lines,reason,date}){
 ok(original&&['Sales Invoice','Purchase Invoice'].includes(original.kind)&&original.sealed===1&&typeof original.id==='string'&&typeof date==='string'&&date>=original.date,'Invalid original invoice');
 ok(['Credit','Debit'].includes(direction)&&typeof reason==='string'&&reason.trim()===reason&&reason.length>=1&&reason.length<=256&&!/[\u0000-\u001f\u007f]/.test(reason),'Invalid adjustment direction or reason');
 const sales=original.kind==='Sales Invoice',calc=original.calculation,policy=original.policy;
 ok(calc&&policy&&integer(policy.taxRate,0,10000)&&policy.currency==='SAR'&&Array.isArray(calc.lines)&&calc.lines.length>0&&Array.isArray(policy.items)&&policy.items.length===calc.lines.length,'Original calculation unavailable');
 const base=calc.lines.map(r=>{ok(integer(r.netMinor),'Invalid original line value');return r.netMinor;});
 ok(integer(calc.netMinor)&&integer(calc.taxMinor)&&calc.netMinor===sum(base)&&calc.netMinor+calc.taxMinor===calc.totalMinor,'Invalid original totals');
 const input=normalizeLines(lines,base.length);
 // A stocked purchase price correction requires valuation/revaluation
 // rather than posting the whole adjustment to a generic expense.
 ok(sales||input.every(r=>policy.items[r.originalLineIndex]?.stock===false),'Stocked purchase price correction needs inventory valuation');
 const effective=[...base];let effectiveTax=calc.taxMinor;
 for(const p of previous){
  ok(p&&p.original===original.id&&typeof p.date==='string'&&p.date>=original.date&&p.date<=date&&Array.isArray(p.lines)&&p.lines.length>0&&integer(p.taxMinor,-LIMIT,LIMIT),'Invalid prior adjustment history');
  const seen=new Set();
  for(const l of p.lines){
   ok(integer(l.originalLineIndex,0,base.length-1)&&integer(l.netMinor,-LIMIT,LIMIT)&&!seen.has(l.originalLineIndex),'Invalid prior adjustment line');
   seen.add(l.originalLineIndex);effective[l.originalLineIndex]=add(effective[l.originalLineIndex],l.netMinor);
  }
  effectiveTax=add(effectiveTax,p.taxMinor);
 }
 ok(effective.every(v=>v>=0)&&effectiveTax>=0,'Prior adjustments exceed original values');
 const before=sum(effective),sign=direction==='Credit'?-1:1;
 for(const l of input){
  const idx=l.originalLineIndex;ok(direction!=='Debit'||effective[idx]>0,'Cannot increase a fully cancelled line');
  effective[idx]=add(effective[idx],sign*l.netMinor);
  ok(effective[idx]>=0,'Credit exceeds remaining line consideration');
 }
 const after=sum(effective),netMinor=after-before,taxMinor=sign*tax(Math.abs(netMinor),policy.taxRate);
 // VAT is calculated on this note, not an invented effective tax rate.
 // A partial-note rounding remainder must be reconciled explicitly; never
 // issue a document that overcredits the tax or cancels net but leaves VAT.
 const remainingTax=add(effectiveTax,taxMinor);
 ok(remainingTax>=0&&(after!==0||remainingTax===0),'Historical tax rounding needs reconciliation');
 const totalMinor=add(netMinor,taxMinor);
 ok(sign*totalMinor>0&&after>=0,'Invalid adjustment total');
 const accounts=policy.accounts??{},party=accounts[sales?'receivable':'payable'],counter=accounts[sales?'revenue':'expense'],vat=accounts[sales?'outputTax':'inputTax'];
 ok([party,counter,vat].every(x=>typeof x==='string'&&x.length>0)&&new Set([party,counter,vat]).size===3,'Invalid original accounting policy');
 const gl=[];
 const leg=(account,dr)=>{if(dr!==0)gl.push({account,debit:Math.max(dr,0),credit:Math.max(-dr,0)});};
 leg(party,sales?totalMinor:-totalMinor);leg(counter,sales?-netMinor:netMinor);leg(vat,sales?-taxMinor:taxMinor);
 ok(sum(gl.map(x=>x.debit-x.credit))===0,'Unbalanced adjustment');
 return {kind:(sales?'Sales ':'Purchase ')+direction+' Note',original:original.id,date,reason,direction,lines:input.map(l=>({...l,netMinor:sign*l.netMinor})),netMinor,taxMinor,totalMinor,gl,partyAccount:party,stock:null};
}
