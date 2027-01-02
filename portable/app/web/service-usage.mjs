// Client-issued work-hours evidence is the source of actual rental quantity.
// Decimal hours and the agreed monthly fee are exact integer ratios; the
// displayed hourly rate is never reused to calculate the amount.
const ok=(v,m)=>{if(!v)throw Error(m);};
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const U=1000000n;const LIMIT=1000000000000n;
const ticks=v=>{ok(typeof v==='string'&&/^\d{1,10}(?:\.\d{1,6})?$/.test(v),'Invalid actual hours');const [a,b='']=v.split('.');return BigInt(a)*U+BigInt(b.padEnd(6,'0'));};
const decimal=n=>String(n/U)+(n%U?'.'+String(n%U).padStart(6,'0').replace(/0+$/,''):'');
const rounded=(n,d)=>(2n*n+d)/(2n*d);
export const measuredServiceUnit=u=>u==='monthly-hours'||u==='actual-hours';
export const MONTHLY_RENTAL_HOURS=260;
export function calculateMeasuredService({billingUnit,orderedQuantity,orderedNetMinor},hours){
 ok(measuredServiceUnit(billingUnit)&&Number.isSafeInteger(orderedNetMinor)&&orderedNetMinor>0&&orderedNetMinor<=Number(LIMIT),'Invalid measured service contract');
 const q=ticks(orderedQuantity),h=ticks(hours),basis=billingUnit==='monthly-hours'?BigInt(MONTHLY_RENTAL_HOURS):1n;
 ok(q>0n&&h>0n&&h<=1000000n*U,'Invalid actual hours');
 const num=BigInt(orderedNetMinor),den=q*basis,net=rounded(num*h,den);
 ok(net>0n&&net<=LIMIT,'Measured service amount limit');
 // SAR per hour to 6 decimals, display only.
 const rate=rounded(num*U*U,den*100n);
 return {hours:decimal(h),hourlyRate:decimal(rate),baseHours:Number(basis),netMinor:Number(net),billingUnit};
}
export function measureServiceLine(order,idx,m,prior){
 ok(exact(m,['from','to','hours','evidenceId'])&&day(m.from)&&day(m.to)&&m.from<=m.to&&m.from.slice(0,7)===m.to.slice(0,7)&&m.from>=order.date&&m.to<=order.invoiceDate&&typeof m.evidenceId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(m.evidenceId),'Invalid customer timesheet period or evidence');
 const line=order.lines[idx],calc=order.calculation.lines[idx];
 const value=calculateMeasuredService({billingUnit:line.billingUnit,orderedQuantity:line.quantity,orderedNetMinor:calc.netMinor},m.hours);
 ok(!prior.some(p=>p.lineIndex===idx&&p.measurement&&(p.measurement.from<=m.to&&p.measurement.to>=m.from||p.measurement.evidenceId===m.evidenceId)),'Customer timesheet period already billed');
 // One equipment/service line per timesheet. Calendar elapsed days are
 // a validation ceiling, not a generated timesheet or calculated hours.
 const days=(Date.parse(m.to)-Date.parse(m.from))/86400000+1;
 ok(ticks(value.hours)<=BigInt(days*24)*U,'Actual hours exceed elapsed calendar time');
 return {lineIndex:idx,netMinor:value.netMinor,measurement:{from:m.from,to:m.to,evidenceId:m.evidenceId,hours:value.hours,hourlyRate:value.hourlyRate,baseHours:value.baseHours,billingUnit:value.billingUnit}};
}
