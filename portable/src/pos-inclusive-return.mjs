// POS inclusive returns preserve the consideration and exact source revenue,
// VAT and round-off for the entire invoice, even when returned in parts.
// A cumulative allocation is required only for new operational POS credits;
// historical credits retain their original immutable native calculation.
import {calculateReferenceReturn} from './exact-invoice-calculation.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const micros=v=>{ok(typeof v==='string'&&/^\d{1,10}(\.\d{1,6})?$/.test(v),'Invalid return quantity');const [n,d='']=v.split('.');return BigInt(n)*1000000n+BigInt(d.padEnd(6,'0'));};
const allocate=(value,n,d)=>Number((BigInt(value)*n*2n+d)/(2n*d));
const sum=rows=>rows.reduce((n,v)=>n+v,0);
export function calculatePOSInclusiveReturn(db,a,sourceId,requested){
 const source=db.rows('SELECT payload,result FROM p_doc WHERE tenant=? AND id=? AND sealed=1 AND kind=\'Sales Invoice\'',a.tenant,sourceId)[0];ok(source,'Unknown POS invoice');
 const payload=JSON.parse(source.payload),original=JSON.parse(source.result).calculation,command=payload.command,policy=payload.policy;ok(command.included===true&&command.discount==='0'&&Array.isArray(command.lines)&&original.lines.length===command.lines.length,'Unsupported inclusive POS return');
 const history=db.rows('SELECT d.result FROM p_return h JOIN p_doc d ON d.tenant=h.tenant AND d.id=h.id AND d.sealed=1 WHERE h.tenant=? AND h.original=? ORDER BY d.id',a.tenant,sourceId).map(r=>JSON.parse(r.result));
 const prior=new Map();let priorTax=0;for(const r of history){ok(Array.isArray(r.returnLink?.lines)&&r.returnLink.lines.length===r.calculation.lines.length,'Invalid return history');priorTax-=r.calculation.taxMinor;r.returnLink.lines.forEach((l,i)=>{const old=prior.get(l.originalLineIndex)??{qty:0n,net:0,gross:0};prior.set(l.originalLineIndex,{qty:old.qty+BigInt(l.quantityMicros),net:old.net-r.calculation.lines[i].netMinor,gross:old.gross-r.calculation.lines[i].amountMinor});});}
 const requestedRows=requested.slice().sort((x,y)=>x.originalLineIndex-y.originalLineIndex),seen=new Set();
 const lines=requestedRows.map(r=>{const i=r.originalLineIndex,old=prior.get(i)??{qty:0n,net:0,gross:0},src=command.lines[i],base=original.lines[i];ok(src&&base&&!seen.has(i),'Invalid return line');seen.add(i);const q=micros(r.quantity),total=micros(src.quantity);ok(q>0n&&old.qty+q<=total,'Return exceeds original quantity');const net=allocate(base.netMinor,old.qty+q,total)-old.net,gross=allocate(base.amountMinor,old.qty+q,total)-old.gross;ok(net>=0&&gross>=0,'Prior refund requires rounding reconciliation');return {amountMinor:gross,netMinor:net,netRateMinor:allocate(net,1000000n,q),unitMinor:base.unitMinor};});
 const netMinor=sum(lines.map(l=>l.netMinor)),subtotalMinor=sum(lines.map(l=>l.amountMinor)),previousNet=sum([...prior.values()].map(x=>x.net));ok(original.netMinor>0&&previousNet+netMinor<=original.netMinor&&priorTax>=0,'Invalid remaining inclusive return');
 const taxMinor=allocate(original.taxMinor,BigInt(previousNet+netMinor),BigInt(original.netMinor))-priorTax,roundingMinor=subtotalMinor-netMinor-taxMinor;
 ok(taxMinor>=0&&Number.isSafeInteger(roundingMinor)&&Math.abs(roundingMinor)<=5,'Inclusive refund requires rounding reconciliation');
 const independent=calculateReferenceReturn({lines:requestedRows.map(r=>({quantity:r.quantity,unitPrice:command.lines[r.originalLineIndex].unitPrice,wholeUnit:policy.items[r.originalLineIndex].wholeUnit})),wholeUnit:false,taxRateBps:policy.taxRate,discount:'0',included:true,allowInclusiveRounding:true});
 // Never silently change material VAT/consideration. A one-halala residual
 // on a partial credit is allocated from the actual original tax payment.
 ok(Math.abs(taxMinor-independent.taxMinor)<=1&&Math.abs(subtotalMinor-independent.totalMinor)<=1,'Inclusive refund requires explicit rounding reconciliation');
 const result={subtotalMinor,discountMinor:0,netMinor,taxMinor,totalMinor:subtotalMinor,...(roundingMinor?{roundingMinor}:{}),lines};
 return {calculation:result,allocated:JSON.stringify(result)!==JSON.stringify(independent)};
}
