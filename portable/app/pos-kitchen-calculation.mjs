// Kitchen quantities preserve six decimal places. No accounting amount or
// inventory movement is inferred from dispatching an operational ticket.
const ok=(v,m)=>{if(!v)throw Error(m);};
function micros(v){ok(typeof v==='string'&&/^\d{1,10}(\.\d{1,6})?$/.test(v),'Invalid kitchen quantity');const [n,f='']=v.split('.');const q=BigInt(n)*1000000n+BigInt(f.padEnd(6,'0'));ok(q>0n,'Invalid kitchen quantity');return q;}
function decimal(n){const whole=n/1000000n,frac=(n%1000000n).toString().padStart(6,'0').replace(/0+$/,'');return whole.toString()+(frac?'.'+frac:'');}
function map(lines){ok(Array.isArray(lines)&&lines.length<=100,'Invalid kitchen lines');const out=new Map();for(const l of lines){ok(l&&typeof l.item==='string'&&!out.has(l.item),'Duplicate kitchen line');out.set(l.item,micros(l.quantity));}return out;}
export function planKitchenDelta(previous,current){
 const old=map(previous),next=map(current),keys=[...new Set([...old.keys(),...next.keys()])].sort();
 const changes=[];for(const item of keys){const diff=(next.get(item)??0n)-(old.get(item)??0n);if(diff!==0n)changes.push({item,direction:diff>0n?'Add':'Remove',quantity:decimal(diff>0n?diff:-diff)});}
 return {snapshot:[...next.keys()].sort().map(item=>({item,quantity:decimal(next.get(item))})),changes};
}
