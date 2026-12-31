// Single item, warehouse and company per stream. One quantity tick = 0.001 unit.
// Rate is halalas per unit, so values are thousandths of a halala. No GL rounding here.
const types = ['receipt','issue','saleReturn','purchaseReturn','cancel'];
const uint = n => Number.isSafeInteger(n) && n >= 0;
function check(ok,reason){ if(!ok) throw new Error(reason); }
function safe(n){check(uint(n),'numeric range');return n;}
export function canonical(e){
  const {id,kind,posted,created,qty,rate,ref} = e;
  check(typeof id==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(id),'bad id');
  check(types.includes(kind),'bad operation');
  const linked = ['cancel','saleReturn','purchaseReturn'].includes(kind);
  if(linked) check(typeof ref==='string' && ref.length>0,'reference required');
  const clean={id,kind};
  if(kind!=='cancel'){
    check(uint(posted)&&uint(created)&&uint(qty)&&qty>0,'invalid date or quantity');
    check(uint(rate) && (kind!=='issue'||rate===0),'unsupported rate');
    Object.assign(clean,{posted,created,qty,rate});
  }
  if(linked)clean.ref=ref;
  check(Object.keys(e).every(k=>Object.hasOwn(clean,k)),'unexpected field');
  return clean;
}
// Rebuild active history, retaining original commands and stable creation order.
// This projects stock. Cancellation of posted financial documents is outside this API.
export function replay(commands){
  const active=new Map(), seen=new Set();
  for(const command of commands){
    const e=canonical(command);
    check(!seen.has(e.id),'duplicate id');seen.add(e.id);
    if(e.kind==='cancel')check(active.delete(e.ref),'inactive source');
    else {
      if(e.ref)check(active.has(e.ref),'inactive source');
      active.set(e.id,e);
    }
  }
  const events=[...active.values()].sort((a,b)=>a.posted-b.posted||a.created-b.created);
  const bins=[], rows=[], sources=new Map();
  let qty=0,value=0,last;
  for(const e of events){
    check(!last||last.posted!==e.posted||last.created!==e.created,'ambiguous order');
    last=e;
    const before=value;
    if(e.ref){
      const src=sources.get(e.ref);
      check(src && src.kind===(e.kind==='saleReturn'?'issue':'receipt'),'invalid return source');
      check(e.qty<=src.left,'excess return');
      if(e.kind==='purchaseReturn')check(e.rate===src.rate,'purchase rate mismatch');
      src.left-=e.qty;
    }
    sources.set(e.id,{...e,left:e.qty});
    if(e.kind==='receipt'||e.kind==='saleReturn'){
      // For a sales return the caller supplies the verified original incoming rate.
      qty=safe(qty+e.qty); value=safe(value+safe(e.qty*e.rate));
      if(bins.at(-1)?.[1]===e.rate)bins.at(-1)[0]+=e.qty;
      else bins.push([e.qty,e.rate]);
    }else{
      check(qty>=e.qty,'insufficient stock');
      qty-=e.qty;
      let left=e.qty;
      while(left){
        let i=e.kind==='purchaseReturn'?bins.findIndex(b=>b[1]===e.rate):0;
        if(i<0)i=0;
        const b=bins[i],take=Math.min(left,b[0]);
        value-=take*b[1];left-=take;b[0]-=take;
        if(!b[0])bins.splice(i,1);
      }
    }
    rows.push({id:e.id,qty,value,delta:value-before});
  }
  return {rows,bins,qty,value};
}
