"""Generate deterministic reference vectors from the pinned ERPNext valuation.py.

Derived from next/fifo-d1-checks-20261231 at 92747f55687f145bc78cf7d098e68eff909138b6.
Only the original FIFO class runs here, not a full Frappe invoice workflow.
"""
import hashlib,sys,types,random,json,runpy
from pathlib import Path
path=Path(sys.argv[1])
digest=hashlib.sha256(path.read_bytes().replace(b'\r\n',b'\n').rstrip()+b'\n').hexdigest()
assert digest=='1ad488c3b47b7b55a5aff7f63963e1625bfbff270834503db88bd82acd0f3f9e', 'unexpected valuation.py'
# Standalone numeric shim for exact integer input units only, no Frappe site.
sys.modules['frappe']=types.ModuleType('frappe')
utils=sys.modules['frappe.utils']=types.ModuleType('frappe.utils')
def flt(x,precision=None,**kw):
    assert float(x).is_integer()
    return float(x)
utils.flt=flt
FIFO=runpy.run_path(str(path))['FIFOValuation']
rng=random.Random(310126)
cases=[]
for n in range(100):
    queue=FIFO(None)
    events=[];rows=[];sources=[]
    for i in range(20):
        q0,v0=queue.get_total_stock_and_value()
        choices=['receipt']*3+(['issue']*3 if q0 else [])
        linked=[s for s in sources if s['left'] and (s['kind']=='issue' or q0)]
        if linked: choices+=['return']*2
        k=rng.choice(choices)
        limit=12000;rate=0;link={}
        if k=='return':
            src=rng.choice(linked)
            k='saleReturn' if src['kind']=='issue' else 'purchaseReturn'
            link={'ref':src['id']};limit=src['left'];rate=src['rate']
        if k=='receipt':rate=rng.choice([0,5000,6000,7500,3333])
        if k in ('issue','purchaseReturn'):limit=min(limit,int(q0))
        qty=rng.randint(1,limit)
        if link:src['left']-=qty
        event=dict(id=str(i),kind=k,posted=i,created=i,qty=qty,rate=rate,**link)
        events.append(event)
        if k in ('receipt','saleReturn'):queue.add_stock(qty,rate)
        else:queue.remove_stock(qty,rate,is_return_purchase_entry=k=='purchaseReturn')
        q,v=queue.get_total_stock_and_value()
        if k in ('receipt','issue'):
            sources.append(dict(event,left=qty) | {'rate':rate if k=='receipt' else round((v0-v)/qty)})
        rows.append(dict(id=str(i),qty=q,value=v,delta=v-v0,layers=[list(layer) for layer in queue.state]))
    cases.append(dict(events=events,expected=dict(rows=rows,bins=queue.state,qty=q,value=v)))
print(json.dumps(cases,separators=(',',':')))
