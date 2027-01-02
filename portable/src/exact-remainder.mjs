// One document is often settled by several smaller ones: bills of an order,
// returns or cancellations of an invoice. Rounding each on its own leaves a
// halala over. Here every share is cumulative minus what was already shared,
// so the parts never exceed the whole and the last part closes it exactly.
const ok=(v,m)=>{if(!v)throw Error(m);};
const LIMIT=1e12;
const minor=n=>Number.isSafeInteger(n)&&n>=0&&n<=LIMIT;
const round=(value,part,whole)=>Number((2n*BigInt(value)*BigInt(part)+BigInt(whole))/(2n*BigInt(whole)));
const clamp=(n,max)=>Math.max(0,Math.min(n,max));
export function taxShare({baseNetMinor,baseTaxMinor,priorNetMinor,priorTaxMinor},netMinor){
 ok([baseNetMinor,baseTaxMinor,priorNetMinor,priorTaxMinor,netMinor].every(minor)&&baseNetMinor>0&&priorNetMinor+netMinor<=baseNetMinor,'Invalid tax share');
 const left=Math.max(0,baseTaxMinor-priorTaxMinor),after=priorNetMinor+netMinor;
 return after===baseNetMinor?left:clamp(round(baseTaxMinor,after,baseNetMinor)-priorTaxMinor,left);
}
// Replaces a document's own tax by its share and returns the evidence, or
// returns the calculation unchanged when both are already equal.
export function withTaxShare(calc,base){
 if(!base||base.baseNetMinor<=0||base.priorNetMinor+calc.netMinor>base.baseNetMinor)return {calc};
 const taxMinor=taxShare(base,calc.netMinor);if(taxMinor===calc.taxMinor)return {calc};
 return {calc:{...calc,taxMinor,totalMinor:calc.netMinor+taxMinor},share:{...base}};
}
// The most net an open row may give now. While part of its price is left, one
// halala of net stays too: a document cannot be posted for tax alone.
export const openNet=(l,amountMinor)=>Math.max(0,l.netMinor-l.priorNetMinor-(l.amountMinor-l.priorAmountMinor>amountMinor?1:0));
// A return by quantity. `lines` holds every original row with what was
// already returned; `rows` the quantities returned now, in millionths.
export function returnShare({lines,rows,baseTaxMinor,priorTaxMinor,included}){
 const take=new Map(rows.map(r=>[r.originalLineIndex,r.quantityMicros])),complete=lines.every((l,i)=>l.returnedMicros+(take.get(i)??0)===l.quantityMicros);
 const out=rows.map(r=>{
  const l=lines[r.originalLineIndex],after=l.returnedMicros+r.quantityMicros;ok(after<=l.quantityMicros,'Return exceeds original line quantity');
  const part=(value,prior)=>after===l.quantityMicros?Math.max(0,value-prior):clamp(round(value,after,l.quantityMicros)-prior,Math.max(0,value-prior));
  const amountMinor=part(l.amountMinor,l.priorAmountMinor),netMinor=part(l.netMinor,l.priorNetMinor);
  // A positive price never becomes a zero net value while some net is left.
  return {amountMinor,netMinor:after===l.quantityMicros?netMinor:Math.min(amountMinor,netMinor||1,openNet(l,amountMinor))};
 });
 const sum=(a,k)=>a.reduce((n,l)=>n+l[k],0),netMinor=sum(out,'netMinor'),amountMinor=sum(out,'amountMinor'),left=Math.max(0,baseTaxMinor-priorTaxMinor),baseNetMinor=sum(lines,'netMinor');
 if(included){
  // The price paid is fixed, so tax is what the net leaves. Each row rounds its
  // own net; move single halalas between net and tax of rows that stay open
  // until the document carries its share of the invoice tax.
  const baseAmount=sum(lines,'amountMinor'),priorAmount=sum(lines,'priorAmountMinor');
  let gap=complete||!baseAmount?0:amountMinor-netMinor-taxShare({baseNetMinor:baseAmount,baseTaxMinor,priorNetMinor:priorAmount,priorTaxMinor},amountMinor);
  for(let moved=true;gap&&moved;){moved=false;for(const [i,r] of rows.entries()){const l=lines[r.originalLineIndex],o=out[i],step=Math.sign(gap);
   if(!gap||l.returnedMicros+r.quantityMicros===l.quantityMicros)continue;
   if(step>0?o.netMinor<Math.min(o.amountMinor,openNet(l,o.amountMinor)):o.netMinor>1){o.netMinor+=step;gap-=step;moved=true;}}}
  const net=sum(out,'netMinor'),taxMinor=complete?left:clamp(amountMinor-net,left);
  return {subtotalMinor:amountMinor,netMinor:net,taxMinor,totalMinor:net+taxMinor,lines:out};
 }
 const taxMinor=complete?left:baseNetMinor>0?taxShare({baseNetMinor,baseTaxMinor,priorNetMinor:sum(lines,'priorNetMinor'),priorTaxMinor},netMinor):0;
 return {subtotalMinor:amountMinor,netMinor,taxMinor,totalMinor:netMinor+taxMinor,lines:out};
}
// A price reduction takes its proportion of the tax still on the invoice.
export const creditTax=(remainingNetMinor,remainingTaxMinor,netMinor)=>round(remainingTaxMinor,netMinor,remainingNetMinor);
