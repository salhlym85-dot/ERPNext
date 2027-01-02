// Input must already be projected by the server's authoritative branch and
// subscription/role policies. Output never exposes underlying catalogs/GL.
import {modulesLimited} from './web/business-activity.mjs';
const kinds=Object.freeze({'Sales Invoice':'sales','Sales Return':'sales','Sales Credit Note':'sales','Sales Debit Note':'sales','Purchase Invoice':'purchases','Purchase Return':'purchases','Purchase Credit Note':'purchases','Purchase Debit Note':'purchases',Quotation:'quotes','Sales Order':'salesOrders','Purchase Order':'purchaseOrders'});
const normalize=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const allowedScopes=['period','today','month','all'];
const day=now=>new Date(now+10800000).toISOString().slice(0,10);
const safeSum=rows=>{let n=0;for(const r of rows){if(!Number.isSafeInteger(r.totalMinor)||!Number.isSafeInteger(n+r.totalMinor))return null;n+=r.totalMinor;}return n;};
export function homeProjection(state,input={},now=Date.now()){
 if(input?.launcher===true&&Object.keys(input).length===1){const {ok,user,company,capabilities,entitlement,roleProfile}=state;return {ok,user,company,capabilities,entitlement,roleProfile,home:{launcher:true},items:[],parties:[],warehouses:[],documents:[],commercial:[],ledger:[],stocks:[],chart:[],journals:[],reservations:[],inventoryCounts:[],accounts:[]};}
 if(!input||Object.keys(input).some(k=>!['scope','query'].includes(k))||input.scope!==undefined&&!allowedScopes.includes(input.scope)||input.query!==undefined&&(typeof input.query!=='string'||input.query.trim().length<2||input.query.length>80))throw Error('Invalid home query');
 const scope=input.scope??'period',today=day(now),c=state.company;let from=null,to=null;
 if(scope==='period'&&c){from=c.open_from;to=c.open_to;}else if(scope==='today')from=to=today;else if(scope==='month'){from=today.slice(0,7)+'-01';to=today;}
 const visibleModules=modulesLimited(state.entitlement)?state.entitlement.modules:null,profile=state.roleProfile,permit=m=>(!visibleModules||visibleModules.includes(m))&&(!profile||profile.viewModules.includes(m)&&(profile.costs||['sales','pos','inventory','projects'].includes(m)));
 const financial=['owner','accountant','viewer'].includes(state.user.role),sales=permit('sales')&&(financial||state.user.role==='sales'),purchases=permit('purchasing')&&(financial||state.user.role==='purchasing'),inventory=permit('inventory'),contacts=['sales','purchasing','pos','inventory','rental','manufacturing','expenses'].some(permit),accounting=financial&&!Array.isArray(profile?.branchCodes)&&permit('accounting')&&profile?.profits!==false&&profile?.costs!==false;
 const docs=[...state.documents,...state.commercial].filter(d=>{const v=kinds[d.kind];return d.channel!=='POS'&&v&&(v==='purchases'||v==='purchaseOrders'?purchases:sales);});
 const list=rows=>rows.sort((a,b)=>String(b.created).localeCompare(String(a.created))||b.id.localeCompare(a.id)).map(r=>({id:r.id,kind:r.kind,date:r.date,party:r.party.name??'',totalMinor:r.totalMinor,view:kinds[r.kind]}));
 if(input.query!==undefined){const q=normalize(input.query);if(q.length<2)throw Error('Invalid home query');const results=list(docs.filter(r=>normalize([r.id,r.party.name,r.kind,r.date].join(' ')).includes(q))),projects=[...(state.manufacturingSearch??[]),...(state.rentalSearch??[]),...(state.assetSearch??[]),...(state.projectSearch??[])].filter(r=>normalize([r.id,r.party.name,r.date].join(' ')).includes(q)).map(r=>({...r,party:r.party.name}));return {results:[...projects,...results].slice(0,12)};}
 const compact=state.homeCompact?.scope===scope?state.homeCompact:null;
 const filtered=docs.filter(r=>(!from||r.date>=from)&&(!to||r.date<=to)),salesInvoices=filtered.filter(r=>r.kind==='Sales Invoice'),purchaseInvoices=filtered.filter(r=>r.kind==='Purchase Invoice');
 const cards=[];const pos=permit('pos')&&(['owner','accountant','sales'].includes(state.user.role)),posTotals=(state.posHome??[]).filter(d=>(!from||d.date>=from)&&(!to||d.date<=to));if(pos)cards.push({view:'pos',label:'مبيعات نقطة البيع',count:posTotals.reduce((n,r)=>n+r.count,0),amountMinor:safeSum(posTotals.map(x=>({totalMinor:x.amountMinor})))});
 if(sales){cards.push({view:'sales',label:'فواتير المبيعات',count:compact?compact.sales:salesInvoices.length,amountMinor:compact?compact.salesAmount:safeSum(salesInvoices)});cards.push({view:'quotes',label:'عروض غير محوّلة',count:compact?compact.quotes:filtered.filter(r=>r.kind==='Quotation'&&!r.linkedOrder&&r.quoteState!=='Cancelled').length});}
 if(purchases)cards.push({view:'purchases',label:'فواتير المشتريات',count:compact?compact.purchases:purchaseInvoices.length,amountMinor:compact?compact.purchasesAmount:safeSum(purchaseInvoices)});
 if(inventory)cards.push({view:'inventory',label:'الأصناف',count:compact?compact.items:state.items.length,catalog:true});
 if(contacts)cards.push({view:'contacts',label:'الجهات',count:compact?compact.parties:state.parties.length,catalog:true});
 if(permit('hr')&&!Array.isArray(profile?.branchCodes)&&state.hrHome)cards.push({view:'hr',label:'الموظفون على رأس العمل',count:state.hrHome.active,catalog:true});
 if(financial&&permit('payroll')&&!Array.isArray(profile?.branchCodes)&&state.payrollHome?.scope===scope)cards.push({view:'payroll',label:'صافي مسيرات الرواتب',count:state.payrollHome.count,amountMinor:state.payrollHome.amountMinor});
 if(financial&&permit('expenses')&&!Array.isArray(profile?.branchCodes)&&state.expenseHome?.scope===scope)cards.push({view:'expenses',label:state.expenseHome.claimsVisible?'صافي المصروفات':'صافي المصروفات المباشرة',amountMinor:state.expenseHome.amountMinor});
 if(financial&&permit('projects')&&!Array.isArray(profile?.branchCodes)&&state.projectHome)cards.push({view:'projects',label:'المشاريع المفتوحة',count:state.projectHome.open,catalog:true});
 if(financial&&permit('assets')&&!Array.isArray(profile?.branchCodes)&&profile?.profits!==false&&state.assetHome)cards.push({view:'assets',label:'الأصول الثابتة النشطة',count:state.assetHome.active,catalog:true});
 if(financial&&permit('rental')&&!Array.isArray(profile?.branchCodes)&&state.rentalHome)cards.push({view:'rental',label:'عقود التأجير النشطة',count:state.rentalHome.active,catalog:true});
 if(financial&&permit('manufacturing')&&!Array.isArray(profile?.branchCodes)&&state.manufacturingHome)cards.push({view:'manufacturing',label:'أوامر الإنتاج النشطة',count:state.manufacturingHome.active,catalog:true});
 if(state.approvalsHome)cards.push({view:'approvals',label:'بانتظار الموافقة',count:state.approvalsHome.count,catalog:true});
 if(accounting)cards.push({view:'accounting',label:'حسابات بحركة',count:state.ledger.length,catalog:true});
 const {items,parties,warehouses,documents,commercial,ledger,stocks,chart,journals,reservations,inventoryCounts,accounts,posHome,expenseHome,hrHome,payrollHome,projectHome,assetHome,rentalHome,manufacturingHome,approvalsHome,homeCompact,...base}=state;
 return {...base,home:{scope,from,to,cards,recent:list(filtered).slice(0,6)},items:[],parties:[],warehouses:[],documents:[],commercial:[],ledger:[],stocks:[],chart:[],journals:[],reservations:[],inventoryCounts:[],accounts:[]};
}
