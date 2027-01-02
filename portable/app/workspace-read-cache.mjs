// Short-lived in-memory cache for already-authorized, small view projections.
// Every unknown/mutating route clears it. The audit revision, actor visibility
// and Saudi date are also part of the key; no cached value can cross tenants,
// roles, subscription revisions, or a financial date boundary.
export class WorkspaceReadCache{
 constructor({limit=20,ttl=30000,maxBytes=128*1024}={}){this.limit=limit;this.ttl=ttl;this.maxBytes=maxBytes;this.entries=new Map();this.hits=0;this.misses=0;}
 clear(){this.entries.clear();}
 get(db,a,route,input,produce,now=Date.now()){
  const seq=db.rows('SELECT seq FROM w_audit WHERE tenant=? ORDER BY seq DESC LIMIT 1',a.tenant)[0]?.seq??0;
  const day=new Date(now+10800000).toISOString().slice(0,10),key=JSON.stringify([a.tenant,a.login,a.role,a.entitlement??null,a.roleProfile??null,day,seq,route,input]);
  const cached=this.entries.get(key);
  if(cached&&cached.expires>now){this.hits++;this.entries.delete(key);this.entries.set(key,cached);return JSON.parse(cached.json);}
  this.misses++;const value=produce(),json=JSON.stringify(value);
  if(typeof json==='string'&&new TextEncoder().encode(json).length<=this.maxBytes){this.entries.delete(key);this.entries.set(key,{json,expires:now+this.ttl});while(this.entries.size>this.limit)this.entries.delete(this.entries.keys().next().value);}
  return value;
 }
}
// Unknown routes default to invalidating the cache. These are strictly view
// reads with no fiscal mutation. Notification refresh remains excluded.
const READ_ONLY=new Set(['/order-profit','/order-cost-lookup','/home','/hr-view','/hr-attendance-view','/hr-detail','/hr-attendance-history','/hr-org-view','/expense-view','/expense-detail','/payroll-view','/payroll-roster','/payroll-detail','/asset-view','/asset-detail','/project-view','/project-detail','/rental-view','/rental-detail','/manufacturing-view','/manufacturing-detail','/pos-screen','/pos-products','/pos-master-lookup','/payment-view','/payment-party-search','/payment-detail','/payment-export','/payment-print','/payment-terms','/accounting-view','/accounting-detail','/accounting-journal-print','/accounting-journal-preview','/accounting-export','/accounting-print','/sales-list','/purchase-list','/sales-detail','/purchase-detail','/commercial-preview','/print','/sales-form','/purchase-form','/sales-lookup','/purchase-lookup','/sales-delivery','/purchase-delivery','/sales-trade-list','/purchase-trade-list','/sales-trade-detail','/purchase-trade-detail','/reports-view','/reports-preview','/reports-print','/reports-document','/reports-document-preview','/reports-export','/documents-view','/documents-print','/documents-export','/settings-source','/settings-read','/state','/notifications','/capacity','/backup-plan','/contacts','/inventory','/inventory-form','/inventory-detail','/stock-ledger','/sales-export','/purchase-export','/sales-trade-export','/purchase-trade-export']);
export const preservesWorkspaceReadCache=path=>READ_ONLY.has(path);
