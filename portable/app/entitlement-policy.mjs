import {modulesLimited} from './web/business-activity.mjs';
import {activityPermits,enforceActivity} from './activity-scope.mjs';
import {DOCUMENT_MUTATIONS,projectCostlessStockDocument,projectCommercialFulfillment,projectQuantityCount} from './entitlement-projection.mjs';
// API access policy only. Never use this module inside the accounting,
// inventory, payment or document engines: their required side effects
// remain active when a customer has not purchased the corresponding screen.
const require=(v)=>{if(!v)throw Error('Permission denied');};
const scopes={
 accounting:['account','journal'],
 bank:['bank-state','bank-import','bank-allocate','bank-release'],
 expenses:['expense','expense-reverse','expenses','claim-submit','claim-decide','claim-pay','claim-pay-reverse','claim-void','claim-read','expense-attach','claim-attach','expense-attachment'],
 hr:['hr-hire','hr-profile','hr-profile-correct','hr-compensation','hr-compensation-correct','hr-compensation-read','hr-record-read','hr-record-save','hr-file-read','hr-file-save','leave-read','leave-policy-read','leave-policy-save','leave-quota-save','leave-submit','leave-decide','leave-revoke','hr-read','attendance','attendance-batch','attendance-read'],
 payroll:['payroll-preview','payroll-post','payroll-pay','payroll-pay-reverse','payroll-void','payroll-read'],
 assets:['assets','asset-register','asset-depreciate','asset-dispose'],
 projects:['project-view','project-create','project-revise','project-status','project-assign','project-release','project-report','task-create','task-revise','task-status','time-record','time-void','task-read','time-read'],
 rental:['rental-unit','rental-book','rental-event','rental-read','rental-invoice'],
 manufacturing:['manufacturing-bom','manufacturing-order','manufacturing-complete','manufacturing-cancel','manufacturing-read'],
 pos:['pos-terminal','pos-price','pos-open','pos-sale','pos-refund','pos-drawer','pos-settlement','pos-close','pos-read','pos-table','pos-cart','pos-cart-revise','pos-cart-checkout','pos-cart-cancel','pos-kitchen','pos-carts'],
 inventory:['stock-entry','stock-count','branch-stock'],
 sales:['receipt','reservation','service-progress'],
 purchasing:['supplier-payment','purchase-progress']
};
const fixed=new Map(Object.entries(scopes).flatMap(([module,routes])=>routes.map(route=>[route,module])));
const common=new Set(['state','company','settings-read','settings-save','settings-history','message-send','message-mark','messages','note-create','note-revise','notes','notifications','notification-mark','confirmation-list','confirmation-create','confirmation-response','restore','export','branches','branch-create','branch-revise','branch-warehouse']);
const reads=new Set(['project-view','state','settings-read','settings-history','messages','notes','notifications','confirmation-list','export','print','expenses','bank-state','hr-read','hr-compensation-read','hr-record-read','hr-file-read','leave-read','leave-policy-read','attendance-read','payroll-preview','payroll-read','claim-read','expense-attachment','assets','project-report','task-read','time-read','rental-read','manufacturing-read','pos-read','pos-carts','branches','branch-stock']);
const product=['sales','purchasing','pos','inventory','rental','manufacturing'];
const allowed=(a,m)=>(!modulesLimited(a.entitlement)||a.entitlement.modules.includes(m))&&(!a.roleProfile||a.roleProfile.viewModules.includes(m)&&(a.roleProfile.costs||['sales','pos','inventory','projects'].includes(m)));
export function hasModule(a,m){return allowed(a,m);}
function documentKindModule(row){
 if(!row)return null;
 if(row.channel==='POS')return 'pos';
 if(['Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return','Customer Advance'].includes(row.kind))return 'sales';
 if(['Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note','Purchase Receipt','Purchase Receipt Return','Supplier Advance'].includes(row.kind))return 'purchasing';
 if(row.kind==='Stock Entry')return 'inventory';
 if(['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal'].includes(row.kind))return row.party_kind==='Customer'?'sales':row.party_kind==='Supplier'?'purchasing':null;
 return null;
}
function docModule(db,a,id){
 if(typeof id!=='string')return null;
 const row=db.rows("SELECT d.kind,m.party_kind,CASE WHEN EXISTS(SELECT 1 FROM ps_sale x WHERE x.tenant=d.tenant AND x.invoice=d.id) OR EXISTS(SELECT 1 FROM ps_refund x WHERE x.tenant=d.tenant AND x.credit=d.id) OR EXISTS(SELECT 1 FROM ps_payment x WHERE x.tenant=d.tenant AND x.id=d.id) OR EXISTS(SELECT 1 FROM ps_settlement x WHERE x.tenant=d.tenant AND x.document=d.id) OR EXISTS(SELECT 1 FROM ps_refund x,json_each(x.result,'$.payments') p WHERE x.tenant=d.tenant AND json_extract(p.value,'$.kind')='Credit' AND json_extract(p.value,'$.id')=d.id) THEN 'POS' ELSE 'Commercial' END channel FROM p_doc d LEFT JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.id=? AND d.sealed=1",a.tenant,id)[0];
 return documentKindModule(row);
}
function tradeModule(db,a,id){const row=db.rows('SELECT kind FROM w_trade WHERE tenant=? AND id=?',a.tenant,id)[0];return row?row.kind==='Purchase Order'?'purchasing':'sales':null;}
function kindModule(kind){return ['Sales Invoice','Sales Order','Quotation'].includes(kind)?'sales':['Purchase Invoice','Purchase Order'].includes(kind)?'purchasing':null;}
export function moduleForDocument(db,a,id){
 if(typeof id!=='string')return null;
 // Prefixes are only classifications of dedicated routes. Existing print
 // authorization still checks the actual record and ownership.
 if(id.startsWith('POS-'))return 'pos';
 if(id.startsWith('BOM-')||id.startsWith('WO-'))return 'manufacturing';
 if(id.startsWith('RCN-')||id.startsWith('RE-'))return 'rental';
 if(id.startsWith('SLIP:'))return 'payroll';
 for(const [table,module] of [['a_asset','assets'],['a_asset_event','assets'],['h_claim','expenses'],['h_claim_payment','expenses'],['h_claim_payment_reversal','expenses'],['h_claim_void','expenses'],['e_expense','expenses'],['e_reversal','expenses'],['e_expense_event','expenses']]){
  if(db.rows('SELECT 1 FROM '+table+' WHERE tenant=? AND id=?',a.tenant,id).length)return module;
 }
 return tradeModule(db,a,id)??docModule(db,a,id);
}
export function permittedDocument(db,a,id){
 if(typeof id==='string'&&id.startsWith('QT-')&&db.rows("SELECT 1 FROM w_quote_event WHERE tenant=? AND id=? AND event='Delete'",a.tenant,id).length)return false;
 if(!activityPermits(db,a,id))return false;
 if(!modulesLimited(a.entitlement)&&!a.roleProfile)return true;
 const m=moduleForDocument(db,a,id);return !!m&&allowed(a,m)&&(m!=='pos'||String(id).startsWith('POS-')||allowed(a,'sales')||allowed(a,'accounting'));
}
export function enforceWorkspaceEntitlement(db,a,path,v){
 enforceActivity(db,a,path,v);
 if(!modulesLimited(a.entitlement)&&!a.roleProfile)return;
 if(a.entitlement?.managed)require(a.entitlement.canWrite||reads.has(path));
 if(a.roleProfile){
  require(a.roleProfile.operations.includes(path));
  if(!a.roleProfile.discounts&&(path==='invoice'||path==='trade'&&!v?.lifecycle&&!v?.serviceEvent&&!v?.customerPO))require(typeof v?.discount==='string'&&/^0+(?:\.0+)?$/.test(v.discount));
  // Cost-free roles can operate sales/POS and stock quantities. Inventory
  // receipts/count valuations require cost access; the selected sales and
  // stock posting responses are projected by an explicit allow-list.
  if(!a.roleProfile.costs){
   require(['state','project-view','task-read','task-create','task-revise','task-status','project-status','settings-read','settings-history','settings-save','messages','message-send','message-mark','message-recipients','notes','note-create','note-revise','notifications','notification-mark','print','party','item','warehouse','reservation','branches','branch-stock','stock-count',...DOCUMENT_MUTATIONS,...scopes.pos].includes(path));
   if(path==='stock-entry')require(['Material Issue','Material Transfer'].includes(v?.purpose));
   if(path==='stock-count')require(Array.isArray(v?.lines)&&v.lines.length>0&&v.lines.every(l=>l.receiptRateMinor===null&&Number.isSafeInteger(l.countedQuantity)&&Number.isSafeInteger(l.expectedQuantity)&&l.countedQuantity<=l.expectedQuantity));
  }
  if(!a.roleProfile.profits)require(!['project-report','project-assign','project-release'].includes(path));
 }
 if(common.has(path))return;
 if(fixed.has(path)){require(allowed(a,fixed.get(path)));return;}
 if(path==='print'){require(permittedDocument(db,a,v?.id));return;}
 if(path==='item'||path==='warehouse'){require(product.some(m=>allowed(a,m)));return;}
 if(path==='party'){require(v?.kind==='Customer'?['sales','pos','rental'].some(m=>allowed(a,m)):v?.kind==='Supplier'?['purchasing','inventory','manufacturing','expenses'].some(m=>allowed(a,m)):false);return;}
 let module=null;
 if(path==='invoice'||path==='trade')module=kindModule(v?.kind);
 if(path==='return'||path==='price-note'||path==='fulfillment-credit'||path==='physical-return')module=docModule(db,a,v?.original);
 if(path==='trade-invoice'||path==='fulfillment')module=tradeModule(db,a,v?.order);
 if(path==='allocated-payment'||path==='credit-allocation'||path==='advance')module=v?.direction==='Receive'?'sales':v?.direction==='Pay'?'purchasing':null;
 if(path==='payment-reverse')module=docModule(db,a,v?.original);
 if(path==='credit-refund')module=v?.direction==='Pay'?'sales':v?.direction==='Receive'?'purchasing':null;
 require(module&&allowed(a,module));
}
export function projectEntitledState(db,a,state){
 if(!modulesLimited(a.entitlement)&&!a.roleProfile)return a.entitlement?.status==='PrivateLab'?{...state,entitlement:a.entitlement,roleProfile:null}:state;
 const m=x=>allowed(a,x),catalog=product.some(m),costs=a.roleProfile?.costs!==false,accounting=m('accounting')&&costs&&a.roleProfile?.profits!==false,sales=m('sales'),purchasing=m('purchasing'),stock=m('inventory');
 const operation=(...paths)=>!a.roleProfile||paths.some(p=>a.roleProfile.operations.includes(p));
 const visible=state.documents.filter(d=>{const module=documentKindModule({kind:d.kind,party_kind:d.party?.kind,channel:d.channel});return module&&m(module)&&(module!=='pos'||sales||accounting);}).map(d=>!costs&&d.kind==='Stock Entry'?projectCostlessStockDocument(d):accounting?d:{...d,gl:[],costAllocation:[],stocks:d.kind==='Stock Entry'&&stock&&costs?d.stocks:[],paymentAllocations:[],stockValueMinor:d.kind==='Stock Entry'&&stock&&costs?d.stockValueMinor:null});
 const parties=state.parties.filter(p=>p.kind==='Customer'?(sales||m('pos')||m('rental')):(purchasing||stock||m('manufacturing')||m('expenses')));
 return {...state,entitlement:a.entitlement,roleProfile:a.roleProfile??null,capabilities:state.capabilities.filter(c=>{
  if(c==='sales')return sales&&operation('invoice','trade','fulfillment','trade-invoice');
  if(c==='receipt')return sales&&operation('receipt','allocated-payment','advance');
  if(c==='purchasing')return purchasing&&operation('invoice','trade','fulfillment','trade-invoice');
  if(c==='supplierPayment')return purchasing&&operation('supplier-payment','allocated-payment','advance');
  if(c==='accounting')return accounting;
  if(c==='chartAdmin')return accounting&&operation('account');
  if(c==='journal')return accounting&&operation('journal');
  if(c==='stockPost')return stock&&operation('stock-entry','stock-count');
  if(c==='master')return catalog&&operation('item','warehouse','party');
  if(c==='return')return (sales||purchasing||m('pos'))&&operation('return','price-note','fulfillment-credit','physical-return','credit-refund','pos-refund','pos-cart-cancel');
  return true;
 }),items:catalog?state.items:[],warehouses:catalog?state.warehouses:[],parties,documents:visible,commercial:state.commercial.filter(d=>d.kind==='Purchase Order'?purchasing:sales).map(d=>costs?d:{...d,fulfillment:projectCommercialFulfillment(d.fulfillment)}),ledger:accounting?state.ledger:[],chart:accounting?state.chart:[],journals:accounting?state.journals:[],accounts:accounting?state.accounts:[],stocks:stock?state.stocks.map(r=>costs?r:{...r,value:null,rate:null}):[],reservations:sales?state.reservations:[],inventoryCounts:stock?(costs?state.inventoryCounts:state.inventoryCounts.map(projectQuantityCount)):[]};
}
export const WORKSPACE_ROUTES=Object.freeze([...new Set([...fixed.keys(),...common,'print','item','warehouse','party','invoice','trade','return','price-note','fulfillment-credit','physical-return','trade-invoice','fulfillment','allocated-payment','credit-allocation','advance','credit-refund','payment-reverse','message-recipients'])].sort());
