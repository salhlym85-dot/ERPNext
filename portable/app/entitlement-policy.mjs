// API access policy only. Never use this module inside the accounting,
// inventory, payment or document engines: their required side effects
// remain active when a customer has not purchased the corresponding screen.
const require=(v)=>{if(!v)throw Error('Permission denied');};
const scopes={
 accounting:['account','journal'],
 bank:['bank-state','bank-import','bank-allocate','bank-release'],
 expenses:['expense','expense-reverse','expenses','claim-submit','claim-decide','claim-pay','claim-void','claim-read'],
 hr:['hr-hire','hr-profile','hr-compensation','hr-read','attendance','attendance-batch','attendance-read'],
 payroll:['payroll-preview','payroll-post','payroll-pay','payroll-void','payroll-read'],
 assets:['assets','asset-register','asset-depreciate','asset-dispose'],
 projects:['project-create','project-status','project-assign','project-release','project-report','task-create','task-status','time-record','time-void','task-read','time-read'],
 rental:['rental-unit','rental-book','rental-event','rental-read','rental-invoice'],
 manufacturing:['manufacturing-bom','manufacturing-order','manufacturing-complete','manufacturing-cancel','manufacturing-read'],
 pos:['pos-terminal','pos-price','pos-open','pos-sale','pos-refund','pos-drawer','pos-close','pos-read','pos-table','pos-cart','pos-cart-revise','pos-cart-checkout','pos-cart-cancel','pos-kitchen','pos-carts'],
 inventory:['stock-entry','stock-count'],
 sales:['receipt','reservation'],
 purchasing:['supplier-payment']
};
const fixed=new Map(Object.entries(scopes).flatMap(([module,routes])=>routes.map(route=>[route,module])));
const common=new Set(['state','company','settings-read','settings-save','settings-history','message-send','message-mark','messages','note-create','note-revise','notes','notifications','notification-mark','restore','export']);
const reads=new Set(['state','settings-read','settings-history','messages','notes','notifications','export','print','expenses','bank-state','hr-read','attendance-read','payroll-preview','payroll-read','claim-read','assets','project-report','task-read','time-read','rental-read','manufacturing-read','pos-read','pos-carts']);
const product=['sales','purchasing','pos','inventory','rental','manufacturing'];
const allowed=(a,m)=>!a.entitlement?.managed||a.entitlement.modules.includes(m);
export function hasModule(a,m){return allowed(a,m);}
function documentKindModule(row){
 if(!row)return null;
 if(['Sales Invoice','Sales Return','Delivery Note','Delivery Return','Customer Advance'].includes(row.kind))return 'sales';
 if(['Purchase Invoice','Purchase Return','Purchase Receipt','Purchase Receipt Return','Supplier Advance'].includes(row.kind))return 'purchasing';
 if(row.kind==='Stock Entry')return 'inventory';
 if(['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund'].includes(row.kind))return row.party_kind==='Customer'?'sales':row.party_kind==='Supplier'?'purchasing':null;
 return null;
}
function docModule(db,a,id){
 if(typeof id!=='string')return null;
 const row=db.rows('SELECT d.kind,m.party_kind FROM p_doc d LEFT JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.id=? AND d.sealed=1',a.tenant,id)[0];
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
 if(id.startsWith('RCN-'))return 'rental';
 if(id.startsWith('SLIP:'))return 'payroll';
 for(const [table,module] of [['a_asset','assets'],['a_asset_event','assets'],['h_claim','expenses'],['h_claim_payment','expenses'],['h_claim_void','expenses'],['e_expense','expenses'],['e_reversal','expenses']]){
  if(db.rows('SELECT 1 FROM '+table+' WHERE tenant=? AND id=?',a.tenant,id).length)return module;
 }
 return tradeModule(db,a,id)??docModule(db,a,id);
}
export function permittedDocument(db,a,id){
 if(!a.entitlement?.managed)return true;
 const m=moduleForDocument(db,a,id);return !!m&&allowed(a,m);
}
export function enforceWorkspaceEntitlement(db,a,path,v){
 if(!a.entitlement?.managed)return;
 require(a.entitlement.canWrite||reads.has(path));
 if(common.has(path))return;
 if(fixed.has(path)){require(allowed(a,fixed.get(path)));return;}
 if(path==='print'){require(permittedDocument(db,a,v?.id));return;}
 if(path==='item'||path==='warehouse'){require(product.some(m=>allowed(a,m)));return;}
 if(path==='party'){require(v?.kind==='Customer'?['sales','pos','rental'].some(m=>allowed(a,m)):v?.kind==='Supplier'?['purchasing','inventory','manufacturing','expenses'].some(m=>allowed(a,m)):false);return;}
 let module=null;
 if(path==='invoice'||path==='trade')module=kindModule(v?.kind);
 if(path==='return'||path==='fulfillment-credit'||path==='physical-return')module=docModule(db,a,v?.original);
 if(path==='trade-invoice'||path==='fulfillment')module=tradeModule(db,a,v?.order);
 if(path==='allocated-payment'||path==='credit-allocation'||path==='advance')module=v?.direction==='Receive'?'sales':v?.direction==='Pay'?'purchasing':null;
 if(path==='credit-refund')module=v?.direction==='Pay'?'sales':v?.direction==='Receive'?'purchasing':null;
 require(module&&allowed(a,module));
}
export function projectEntitledState(db,a,state){
 if(!a.entitlement?.managed)return state;
 const m=x=>allowed(a,x),catalog=product.some(m),accounting=m('accounting'),sales=m('sales'),purchasing=m('purchasing'),stock=m('inventory');
 const visible=state.documents.filter(d=>{const module=documentKindModule({kind:d.kind,party_kind:d.party?.kind});return module&&m(module);}).map(d=>accounting?d:{...d,gl:[],stocks:[],paymentAllocations:[],stockValueMinor:null});
 const parties=state.parties.filter(p=>p.kind==='Customer'?(sales||m('pos')||m('rental')):(purchasing||stock||m('manufacturing')||m('expenses')));
 return {...state,entitlement:a.entitlement,capabilities:state.capabilities.filter(c=>{
  if(c==='sales'||c==='receipt')return sales;
  if(c==='purchasing'||c==='supplierPayment')return purchasing;
  if(['accounting','chartAdmin','journal'].includes(c))return accounting;
  if(c==='stockPost')return stock;
  if(c==='master')return catalog;
  if(c==='return')return sales||purchasing||m('pos');
  return true;
 }),items:catalog?state.items:[],warehouses:catalog?state.warehouses:[],parties,documents:visible,commercial:state.commercial.filter(d=>d.kind==='Purchase Order'?purchasing:sales),ledger:accounting?state.ledger:[],chart:accounting?state.chart:[],journals:accounting?state.journals:[],accounts:accounting?state.accounts:[],stocks:stock?state.stocks:[],reservations:sales?state.reservations:[],inventoryCounts:stock?state.inventoryCounts:[]};
}
