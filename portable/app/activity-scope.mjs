// Separation between kinds of business. The activity comes from platform
// administration with the verified entitlement, never from the browser.
import {fixedSalesActivity,tableService} from './web/business-activity.mjs';
import {salesActivityType} from './web/sales-activity.mjs';
import {salesDocumentLinks,salesRegisterSelection} from './sales-cycle.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const salesKinds=['Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return'];
const financial=a=>['owner','accountant','viewer'].includes(a.role);
// Documents recorded before the activity was chosen, or under another one,
// stay readable to those who keep the books. Nobody else meets them, and the
// developer's lab hides them completely so that separation can be tested.
export const seesOtherActivities=a=>financial(a)&&a.entitlement?.status!=='PrivateLab';
export function activityRowAllowed(a,type){const own=fixedSalesActivity(a.entitlement);return !own||type===own||seesOtherActivities(a);}
// undefined: not a commercial sales document; null: no recorded activity.
export function documentActivityType(db,tenant,id){
 const trade=db.rows("SELECT kind,json_extract(request_json,'$.activity.type') type FROM w_trade WHERE tenant=? AND id=?",tenant,id)[0];
 if(trade)return trade.kind==='Purchase Order'?undefined:salesActivityType({type:trade.type});
 const doc=db.rows("SELECT kind,json_extract(result,'$.original') original FROM p_doc WHERE tenant=? AND id=? AND sealed=1",tenant,id)[0];
 if(!doc||!salesKinds.includes(doc.kind)||db.rows('SELECT 1 FROM ps_sale WHERE tenant=? AND invoice=? UNION ALL SELECT 1 FROM ps_refund WHERE tenant=? AND credit=? LIMIT 1',tenant,id,tenant,id).length)return undefined;
 const links=salesDocumentLinks(db,tenant,doc.original?[id,doc.original]:[id]);return (links.get(id)??links.get(doc.original))?.activityType??null;
}
export function activityPermits(db,a,id){
 if(!fixedSalesActivity(a.entitlement)||seesOtherActivities(a)||typeof id!=='string')return true;
 const type=documentActivityType(db,a.tenant,id);return type===undefined||activityRowAllowed(a,type);
}
// Lists always follow the workspace activity. 'Other' asks for what lies
// outside it and is answered only where such documents may be read.
export function scopeSalesInput(a,v,purchase=false){
 const own=fixedSalesActivity(a.entitlement);if(purchase||!own||!v||typeof v!=='object')return v;
 return {...v,activity:v.activity==='Other'&&seesOtherActivities(a)?'Not'+own:own};
}
// Tells the bookkeeper that something lies outside, without listing it.
export function noteOtherActivities(db,a,page,purchase=false){
 const own=fixedSalesActivity(a.entitlement);if(purchase||!own||!seesOtherActivities(a))return page;
 const trade=db.rows("SELECT 1 FROM w_trade_active WHERE tenant=? AND kind IN('Quotation','Sales Order') AND COALESCE(json_extract(request_json,'$.activity.type'),'')<>? LIMIT 1",a.tenant,own).length;
 const found=trade||db.rows("SELECT 1 FROM w_commercial_read WHERE tenant=? AND channel='Commercial' AND kind IN('Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Delivery Note','Delivery Return') AND id NOT IN(SELECT value FROM json_each(?)) LIMIT 1",a.tenant,JSON.stringify(salesRegisterSelection(db,a.tenant,{query:'',activity:own}).activity.ids)).length;
 return found?{...page,otherActivityDocuments:true}:page;
}
// New commercial documents follow the one workflow of the activity.
export function enforceActivity(db,a,path,v){
 if(['pos-table','pos-kitchen'].includes(path)||['pos-cart','pos-cart-revise'].includes(path)&&v?.table)ok(tableService(a.entitlement),'Permission denied');
 const own=fixedSalesActivity(a.entitlement);if(!own)return;
 if(path==='rental-book')throw Error('Order is required before renting equipment');
 if(path==='invoice'&&v?.kind==='Sales Invoice')throw Error('Order is required before invoicing');
 if(path==='trade'&&['Quotation','Sales Order'].includes(v?.kind)){
  const existing=v.order??v.id??v.revisionOf??v.original;if(typeof existing==='string')ok(activityPermits(db,a,existing),'Permission denied');
  if(v.lifecycle||v.serviceEvent||v.customerPO)return;
  const before=v.revisionOf??v.original,type=salesActivityType(v.activity);
  ok(own!=='EquipmentRental'||v.kind!=='Sales Order'||before,'Order must start from a quotation');
  ok(type===own||before&&documentActivityType(db,a.tenant,before)===type,'Order activity differs from the workspace activity');return;
 }
 for(const id of [v?.order,v?.original])if(typeof id==='string')ok(activityPermits(db,a,id),'Permission denied');
}
