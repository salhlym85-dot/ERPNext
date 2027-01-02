// Pricing unit describes an actual service quantity; it must never silently
// change a stock unit or FIFO quantity. Stock conversions require a separate
// inventory UOM conversion contract.
const labels=Object.freeze({unit:'Unit',hour:'Hr',day:'Day',week:'Week',month:'Month','monthly-hours':'Month (260 h)','actual-hours':'Hr (actual)',year:'Year',shift:'Shift',job:'Job',trip:'Trip',meter:'m',area:'m²',volume:'m³',weight:'kg',tonne:'t',distance:'km'});
export const COMMERCIAL_BILLING_UNITS=Object.freeze(Object.keys(labels));
export function billingUnitLabel(line,item){
 if(!Object.hasOwn(line,'billingUnit'))return (item.whole||item.wholeUnit)?'Nos':'Unit';
 if(item.stock||!Object.hasOwn(labels,line.billingUnit))throw Error('Invalid billing unit for item');
 return labels[line.billingUnit];
}
export function stripBillingUnit(line){const {billingUnit,...financial}=line;return financial;}
export function displayCommercialLine(line,item){return {...line,name:item.name,uom:billingUnitLabel(line,item)};}
