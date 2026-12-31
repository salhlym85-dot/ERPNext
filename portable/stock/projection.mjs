// A deterministic projection for one company / warehouse / item stream.
// Integer units and halalas. The tax amount is an input from the tax engine.
// GL balances are signed (debit positive). No Cloudflare imports in this module.
const pattern=/^[a-zA-Z0-9_-]{1,80}$/;
export function requireThat(ok, message) { if(!ok) throw new Error(message); }
export function validId(v) {return typeof v==='string' && pattern.test(v);}
function checked(n) {requireThat(Number.isSafeInteger(n),'unsafe amount');return n;}
function positive(n) {return Number.isSafeInteger(n)&&n>0;}
function natural(n) {return Number.isSafeInteger(n)&&n>=0;}
// Cumulative allocation ensures that the final partial return clears every halala.
function portion(total,part,whole) {
  const n=BigInt(total)*BigInt(part),d=BigInt(whole);
  return Number((2n*n+d)/(2n*d));
}
const fields={
  purchase:['qty','rate','tax'], sale:['qty','rate','tax'],
  saleReturn:['ref','qty'], purchaseReturn:['ref','qty'],
  payment:['ref','cash','bank'], refund:['ref','cash','bank'], reverse:['ref'], close:[]
};
export function normalize(input) {
  requireThat(input && typeof input==='object' && !Array.isArray(input),'invalid command');
  const {id,kind,posted}=input;
  requireThat(validId(id)&&typeof kind==='string'&&Object.hasOwn(fields,kind)&&positive(posted),'invalid command');
  const clean={id,kind,posted};
  for(const key of fields[kind]){
    const value=input[key];
    requireThat(key==='ref'?validId(value):key==='qty'?positive(value):natural(value),'invalid '+key);
    clean[key]=value;
  }
  requireThat(Object.keys(input).every(k=>Object.hasOwn(clean,k)),'unexpected field');
  if(kind==='payment'||kind==='refund')requireThat(checked(clean.cash+clean.bank)>0,'empty payment');
  return clean;
}
function stock(){
  let qty=0,value=0;
  const layers=[];
  function put(units,amount){
    const last=layers.at(-1);
    if(last && BigInt(last.total)*BigInt(units)===BigInt(amount)*BigInt(last.units)){
      last.units=checked(last.units+units);last.total=checked(last.total+amount);
    }else layers.push({units,total:amount});
    qty=checked(qty+units);value=checked(value+amount);
  }
  function take(units,rate){
    requireThat(qty>=units,'insufficient stock');
    let cost=0,remaining=units;
    while(remaining){
      const match=rate===undefined?-1:layers.findIndex(l=>BigInt(l.total)===BigInt(l.units)*BigInt(rate));
      const i=match<0?0:match,l=layers[i],n=Math.min(remaining,l.units);
      const share=portion(l.total,n,l.units);
      cost=checked(cost+share);l.units-=n;l.total-=share;remaining-=n;
      if(!l.units)layers.splice(i,1);
    }
    qty-=units;value-=cost;
    return cost;
  }
  return {put,take,state:()=>({qty,value,layers})};
}
export function project(history){
  const active=new Map(),seen=new Set();
  let locked=0;
  for(const raw of history){
    const e=normalize(raw);
    requireThat(!seen.has(e.id),'duplicate document');seen.add(e.id);
    requireThat(e.posted>locked,'closed period');
    if(e.kind==='close'){locked=e.posted;continue;}
    if(e.kind==='reverse'){
      const prior=active.get(e.ref);
      requireThat(prior&&prior.posted>locked&&prior.posted<=e.posted,'invalid reversal or closed period');
      active.delete(e.ref);
    } else {
      if(e.ref) requireThat(active.has(e.ref),'source missing');
      active.set(e.id,e);
    }
  }
  const inventory=stock(),docs=new Map(),ledger=[],accounts=new Map();
  // Stable sort uses the persisted journal revision to break posting-time ties.
  for(const e of [...active.values()].sort((a,b)=>a.posted-b.posted)){
    const src=docs.get(e.ref);
    const d={...e};let balance=0;
    const line=(account,amount)=>{
      if(!amount)return;
      balance=checked(balance+checked(amount));
      accounts.set(account,checked((accounts.get(account)??0)+amount));
      ledger.push({id:e.id,posted:e.posted,account,amount});
    };
    if(e.kind==='sale'||e.kind==='purchase'){
      d.net=checked(e.qty*e.rate);d.due=checked(d.net+e.tax);d.returned=0;
      if(e.kind==='purchase'){
        inventory.put(e.qty,d.net);
        line('inventory',d.net);line('inputTax',e.tax);line('payable',-d.due);
      }else{
        d.cost=inventory.take(e.qty);
        line('receivable',d.due);line('sales',-d.net);line('outputTax',-e.tax);
        line('cogs',d.cost);line('inventory',-d.cost);
      }
    }else if(e.kind==='payment'||e.kind==='refund'){
      requireThat(src&&['purchase','sale'].includes(src.kind),'payment source missing');
      const amount=checked(e.cash+e.bank);
      const isRefund=e.kind==='refund',isSale=src.kind==='sale';
      const sign=(isSale?1:-1)*(isRefund?-1:1);
      if(isRefund){
        requireThat(amount<=-src.due,'refund exceeds credit');
        src.due=checked(src.due+amount);
      }else{
        requireThat(amount<=src.due,'payment exceeds outstanding');
        src.due-=amount;
      }
      line('cash',sign*e.cash);line('bank',sign*e.bank);
      line(isSale?'receivable':'payable',-sign*amount);
    }else{
      const sales=e.kind==='saleReturn';
      requireThat(src?.kind===(sales?'sale':'purchase'),'return source missing');
      const prev=src.returned,next=checked(prev+e.qty);
      requireThat(next<=src.qty,'excess return');
      const allocate=total=>portion(total,next,src.qty)-portion(total,prev,src.qty);
      d.net=allocate(src.net);d.tax=allocate(src.tax);
      const credit=checked(d.net+d.tax);
      // Excess credit remains on the source until a separate authorized refund.
      src.returned=next;src.due=checked(src.due-credit);
      if(sales){
        d.cost=allocate(src.cost);inventory.put(e.qty,d.cost);
        line('sales',d.net);line('outputTax',d.tax);line('receivable',-credit);
        line('inventory',d.cost);line('cogs',-d.cost);
      }else{
        d.cost=inventory.take(e.qty,src.rate);
        line('payable',credit);line('inputTax',-d.tax);line('inventory',-d.cost);
        line('purchaseVariance',d.cost-d.net);
      }
    }
    requireThat(balance===0,'unbalanced document');
    docs.set(e.id,d);
  }
  const snapshot=inventory.state();
  requireThat(snapshot.value===(accounts.get('inventory')??0),'inventory mismatch');
  return {locked,stock:snapshot,documents:[...docs.values()],ledger,accounts:Object.fromEntries(accounts)};
}
