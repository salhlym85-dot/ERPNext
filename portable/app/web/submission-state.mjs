// One outstanding idempotent fiscal command per browser session and actor.
// The request is persisted BEFORE sending. A response proving posting is
// distinct from a refreshed view. A retry always uses the identical bytes.
// No account credentials, backup phrases or keys enter this store.
export const FISCAL_PATHS=new Set(['claim-batch-decide','payment-terms-save','leave-decide','manufacturing-bom','manufacturing-order','manufacturing-complete','manufacturing-cancel','rental-unit','rental-identity','rental-book','rental-event','rental-invoice','asset-register','asset-profile','asset-depreciate','asset-depreciation-batch','asset-dispose','project-create','project-revise','project-status','project-assign','order-cost-assign','order-cost-release','project-release','task-create','task-revise','task-status','task-dependency','project-milestone','time-record','time-void','journal','account-group','account-assign','account-reporting','bank-import','bank-import-batch','bank-balance','bank-allocate','bank-release','invoice','trade','trade-invoice','service-progress','purchase-progress','invoice-draft','receipt','supplier-payment','return','price-note','allocated-payment','credit-allocation','credit-refund','payment-reverse','expense','expense-reverse','expense-lifecycle','claim-submit','claim-decide','claim-pay','claim-pay-reverse','claim-void','advance','fulfillment','reservation','fulfillment-credit','physical-return','fiscal-activate','fiscal-close','confirmation-create','confirmation-response','stock-entry','stock-count','branch-warehouse','pos-terminal','pos-price','pos-open','pos-drawer','pos-settlement','pos-close','pos-sale','pos-refund','pos-table','pos-cart','pos-cart-revise','pos-cart-checkout','pos-cart-cancel','pos-kitchen','pos-supervised']);
export function submissionCoordinator({storage,login,tenant,post,refresh}){
 if(typeof tenant!=='string'||!tenant||typeof login!=='string'||!login)throw Error('Missing workspace identity');
 const storageKey='next.fiscal.pending.v2.'+tenant+'.'+login;let pending=null,running=false;
 const read=()=>{try{const s=storage.getItem(storageKey);if(!s)return null;const p=JSON.parse(s);if(!FISCAL_PATHS.has(p.path)||typeof p.input?.requestId!=='string'||!['uncertain','confirmed'].includes(p.phase))throw Error('Invalid pending command');return p;}catch(e){throw Error('تعذر قراءة سجل العملية المعلقة في هذا المتصفح.');}};
 const write=p=>{storage.setItem(storageKey,JSON.stringify(p));pending=p;};
 const clear=()=>{storage.removeItem(storageKey);pending=null;};
 pending=read();
 async function resolve({initial=false}={}){
  if(running||!pending)return {status:'busy'};running=true;
  try{
   if(pending.phase==='uncertain'){
    try{const result=await post(pending.path,pending.input);if(result?.ok!==true)throw Error('Unconfirmed response');const p={...pending,phase:'confirmed'};pending=p;try{write(p);}catch{/* persisted uncertain request still safely replays */}}
    catch(error){if(initial&&error.definitive===true){try{clear();}catch{}return {status:'rejected',error};}return {status:'uncertain',error};}
   }
   try{await refresh();}catch(error){return {status:'confirmed-refresh-pending',error};}
   try{clear();}catch(error){return {status:'confirmed-refresh-pending',error};}
   return {status:'complete'};
  }finally{running=false;}
 }
 return {get pending(){return pending;},async submit(path,input){if(running||pending)return {status:'blocked'};if(!FISCAL_PATHS.has(path)||typeof input?.requestId!=='string')return {status:'rejected',error:Error('Invalid fiscal command')};try{write({path,input:JSON.parse(JSON.stringify(input)),phase:'uncertain'});}catch(error){return {status:'rejected',error:Error('تعذر حفظ معرف العملية بأمان. لم يتم إرسالها.')}}return resolve({initial:true});},retry:()=>resolve()};
}
