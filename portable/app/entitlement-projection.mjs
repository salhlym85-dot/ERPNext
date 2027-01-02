import {modulesLimited} from './web/business-activity.mjs';
// Explicit response allow-lists at the trusted API boundary. The underlying
// posting result and immutable audit are never modified. Unknown fields do
// not become visible just because a later accounting engine adds them.
const pick=(v,keys)=>Object.fromEntries(keys.filter(k=>v&&Object.hasOwn(v,k)).map(k=>[k,v[k]]));
const moneyKeys=['subtotalMinor','discountMinor','netMinor','taxMinor','roundingMinor','totalMinor'];
const lineMoney=['amountMinor','netMinor','netRateMinor','unitMinor'];
const stockKeys=['item','warehouse','seq','quantity','balanceQty','lineIndex','date'];
const allocationKeys=['invoice','amountMinor','credit'];
const docKeys=['id','kind','nativeType','date','original','order','billingOrder','creditMode','creditOrder','reason','priceAdjustment','allocatedConsideration','purpose','direction','party','credit','amountMinor','paymentType','replayed'];
export const DOCUMENT_MUTATIONS=Object.freeze(['invoice','trade','trade-invoice','service-progress','purchase-progress','receipt','supplier-payment','return','price-note','fulfillment','fulfillment-credit','physical-return','allocated-payment','credit-allocation','credit-refund','payment-reverse','advance','stock-entry']);
function calculation(c){return c?{...pick(c,moneyKeys),...(Array.isArray(c.lines)?{lines:c.lines.map(x=>pick(x,lineMoney))}:{})}:c;}
function allocation(v){return {...pick(v,['lineIndex','orderLineIndex','originalLineIndex','quantity','quantityMicros','amountMinor']),...(Array.isArray(v.links)?{links:v.links.map(x=>pick(x,['doc','quantity','lineIndex','amountMinor']))}:{})};}
export function projectDocumentMutation(a,path,result,hasModule){
 if(path==='stock-count'&&a.roleProfile?.costs===false)return projectQuantityCount(result);
 if(!DOCUMENT_MUTATIONS.includes(path))return result;
 const financial=['owner','accountant','viewer'].includes(a.role);
 if(financial&&!modulesLimited(a.entitlement)&&!a.roleProfile)return result;
 const costs=financial&&a.roleProfile?.costs!==false,accounting=hasModule(a,'accounting')&&costs&&a.roleProfile?.profits!==false;
 if(accounting)return result;
 const stockValues=costs&&hasModule(a,'inventory');
 const output=pick(result,docKeys);
 if(Object.hasOwn(result,'calculation'))output.calculation=calculation(result.calculation);
 if(result.returnLink)output.returnLink={...pick(result.returnLink,['original','quantity','absoluteTotalMinor']),...(Array.isArray(result.returnLink.lines)?{lines:result.returnLink.lines.map(allocation)}:{})};
 for(const k of ['allocations','billingAllocations','creditAllocations','returnLines'])if(Array.isArray(result[k]))output[k]=result[k].map(allocation);
 if(Array.isArray(result.adjustmentLines))output.adjustmentLines=result.adjustmentLines.map(l=>pick(l,['originalLineIndex','netMinor']));
 if(result.ple)output.ple=pick(result.ple,allocationKeys);
 if(Array.isArray(result.pleRows))output.pleRows=result.pleRows.map(x=>pick(x,allocationKeys));
 if(Object.hasOwn(result,'stock'))output.stock=result.stock?(stockValues?result.stock:pick(result.stock,stockKeys)):null;
 if(Array.isArray(result.stocks))output.stocks=result.stocks.map(x=>stockValues?x:pick(x,stockKeys));
 if(stockValues&&Object.hasOwn(result,'valueMinor'))output.valueMinor=result.valueMinor;
 return output;
}
export function projectCostlessStockDocument(d){
 return {...pick(d,['id','kind','date','original','commercialReference','fulfillmentLinked','stockPurpose','stockMemo','returnReason']),lines:d.lines.map(l=>pick(l,['item','name','quantity','warehouse','fromWarehouse','toWarehouse'])),calculation:null,gl:[],stocks:[],paymentAllocations:[],stockValueMinor:null,outstanding:null,amountMinor:null};
}

export function projectCommercialFulfillment(events){return events.map(e=>({...pick(e,['doc','date','event','reason','original']),...(Array.isArray(e.lines)?{lines:e.lines.map(l=>pick(l,['lineIndex','item','warehouse','quantity','fulfilled','returned','billed']))}:{}),...(Array.isArray(e.allocations)?{allocations:e.allocations.map(allocation)}:{})}));}

export function projectQuantityCount(result){return {...pick(result,['id','date','memo','receiptDoc','issueDoc','replayed']),lines:(result.lines??[]).map(l=>pick(l,['item','warehouse','expectedSeq','expectedQuantity','countedQuantity','difference','afterSeq','adjustmentDoc']))};}
