// Bounded single-output, whole-unit BOM. Actual FIFO consumption cost,
// not BOM estimates or a browser-supplied value, determines receipt cost.
// Reference: ERPNext Stock Entry.get_basic_rate_for_manufactured_item.
// More advanced multi-output/scrap/overhead/fractional valuation cases
// require additional native differential tests before enablement.
const ok=(v,m)=>{if(!v)throw Error(m);};
const code=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const qty=v=>Number.isSafeInteger(v)&&v>0&&v<=100000000;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(x=>Object.hasOwn(v,x));
export function planManufacturingMaterials(bom,orderUnits,sourceWarehouse){
 ok(exact(bom,['output','batchSize','materials'])&&code(bom.output)&&qty(bom.batchSize)&&Array.isArray(bom.materials)&&bom.materials.length>0&&bom.materials.length<=100&&qty(orderUnits)&&orderUnits%bom.batchSize===0&&code(sourceWarehouse),'Invalid whole-batch manufacturing input');
 const batches=orderUnits/bom.batchSize,seen=new Set();
 const lines=bom.materials.map(m=>{
  ok(exact(m,['item','quantity'])&&code(m.item)&&m.item!==bom.output&&!seen.has(m.item)&&qty(m.quantity),'Invalid or duplicate BOM input');
  seen.add(m.item);const n=m.quantity*batches;ok(qty(n),'Manufacturing quantity limit');
  return {item:m.item,warehouse:sourceWarehouse,quantity:String(n)};
 });
 return {output:bom.output,quantity:orderUnits,lines};
}
export function planManufacturingReceipt(plan,issue,targetWarehouse){
 ok(plan&&code(plan.output)&&qty(plan.quantity)&&Array.isArray(plan.lines)&&code(targetWarehouse)&&issue?.purpose==='Material Issue'&&Array.isArray(issue.stocks)&&issue.stocks.length===plan.lines.length,'Invalid manufacture consumption evidence');
 let value=0;
 for(const [idx,line] of plan.lines.entries()){
  const s=issue.stocks.find(r=>r.lineIndex===idx);
  ok(s&&s.item===line.item&&s.warehouse===line.warehouse&&s.quantity===-Number(line.quantity)&&Number.isSafeInteger(s.valueDiffMinor)&&s.valueDiffMinor<0,'Manufacturing consumption mismatch');
  value-=s.valueDiffMinor;ok(Number.isSafeInteger(value)&&value<=1e12,'Manufacturing value limit');
 }
 // Current FIFO representation stores whole cents per unit. Do not
 // approximate a fractional rate or silently alter future FIFO COGS.
 ok(value===issue.valueMinor&&value>0&&value%plan.quantity===0,'Fractional manufacturing valuation requires native parity');
 return {valueMinor:value,lines:[{item:plan.output,warehouse:targetWarehouse,quantity:String(plan.quantity),rateMinor:value/plan.quantity}]};
}
