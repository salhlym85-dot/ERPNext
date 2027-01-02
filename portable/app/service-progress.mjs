import {measuredServiceUnit,measureServiceLine} from './web/service-usage.mjs';
// Contract/service progress invoices are expressed as exact net consideration
// per original order line, not invented delivered stock quantities.
const ok=(v,m)=>{if(!v)throw Error(m);};
const minor=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const toPrice=n=>String(Math.floor(n/100))+'.'+String(n%100).padStart(2,'0');
export function planServiceProgress(order,requested,history,getItem){
 ok(['Sales Order','Purchase Order'].includes(order?.kind)&&Array.isArray(order.lines)&&order.lines.length>0&&Array.isArray(order.calculation?.lines)&&order.calculation.lines.length===order.lines.length,'Invalid service order');
 const service=order.lines.map(l=>{const item=getItem(l.item);ok(item&&typeof item.stock==='boolean','Unknown original item policy');return !item.stock;});
 ok(service.some(Boolean),'No service lines eligible for milestone billing');
 const limit=order.calculation.lines.map((l,i)=>{ok(minor(l.netMinor),'Invalid original consideration');return service[i]?l.netMinor:0;});
 const measured=order.lines.map((l,i)=>order.kind==='Sales Order'&&service[i]&&measuredServiceUnit(l.billingUnit));
 const used=limit.map(()=>0),prior=[];
 for(const event of history)for(const l of event.lines){
  ok(Number.isInteger(l.lineIndex)&&l.lineIndex>=0&&l.lineIndex<used.length&&minor(l.netMinor)&&l.netMinor>0,'Invalid prior progress billing');
  used[l.lineIndex]+=l.netMinor;ok(minor(used[l.lineIndex])&&(measured[l.lineIndex]?!!l.measurement:used[l.lineIndex]<=limit[l.lineIndex]),'Prior billing exceeds order');prior.push(l);
 }
 const seen=new Set();
 ok(Array.isArray(requested)&&requested.length>0&&requested.length<=100,'Invalid progress billing lines');
 const lines=requested.map(l=>{
  ok(l&&Object.keys(l).length===2&&Number.isInteger(l.lineIndex)&&l.lineIndex>=0&&l.lineIndex<limit.length&&service[l.lineIndex]&&!seen.has(l.lineIndex),'Invalid or duplicate progress line');
  seen.add(l.lineIndex);if(measured[l.lineIndex])return measureServiceLine(order,l.lineIndex,l.measurement,prior);ok(minor(l.netMinor)&&l.netMinor>0&&l.netMinor<=limit[l.lineIndex]-used[l.lineIndex],'Progress billing exceeds remaining order consideration');
  return {lineIndex:l.lineIndex,netMinor:l.netMinor};
 }).sort((a,b)=>a.lineIndex-b.lineIndex);
 const invoiceLines=lines.map(l=>({item:order.lines[l.lineIndex].item,quantity:'1',unitPrice:toPrice(l.netMinor)}));
 const totalMinor=lines.reduce((n,l)=>n+l.netMinor,0);ok(minor(totalMinor)&&totalMinor>0,'Progress billing amount limit');
 const after=[...used];for(const l of lines)after[l.lineIndex]+=l.netMinor;
 return {lines,invoiceLines,netMinor:totalMinor,remaining:limit.map((n,i)=>measured[i]?Math.max(0,n-after[i]):n-after[i])};
}
