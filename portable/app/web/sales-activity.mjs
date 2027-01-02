// Explicit contract activity is the source of the form and workflow. A
// historical commercial record without it keeps its historical semantics;
// never infer the activity from product names, price or an invoice.
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const plain=(x,max,required=false)=>typeof x==='string'&&x.length<=max&&x===x.trim()&&(!required||!!x)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x);
const day=x=>x===''||typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export const SALES_ACTIVITIES=Object.freeze({
 MaterialSupply:{ar:'توريد المواد',en:'Material supply',description:'توريد أصناف من المخزون وتسليمها قبل الفوترة',stock:true,service:false,equipment:false},
 EquipmentRental:{ar:'تأجير المعدات',en:'Equipment rental',description:'اختيار المعدات والتسليم والساعات الفعلية والفوترة والإرجاع',stock:false,service:true,equipment:true},
 Services:{ar:'الخدمات',en:'Services',description:'نطاق الخدمة وإثبات الإنجاز ثم الفوترة',stock:false,service:true,equipment:false},
 Projects:{ar:'المشاريع والمقاولات',en:'Projects and contracting',description:'نطاق العقد ومراحل التنفيذ والمستخلصات والتسليم',stock:true,service:true,equipment:false}
});
export const salesActivityType=a=>a?.type&&Object.hasOwn(SALES_ACTIVITIES,a.type)?a.type:null;
export const salesActivityLabel=(a,language='ar')=>SALES_ACTIVITIES[salesActivityType(a)]?.[language==='en'?'en':'ar']??null;
export function blankSalesActivity(type){
 ok(Object.hasOwn(SALES_ACTIVITIES,type),'Invalid sales activity');
 if(type==='EquipmentRental')return {type,plannedFrom:'',plannedTo:''};
 if(type==='Services')return {type,scope:'',acceptance:'',billing:'completion'};
 if(type==='Projects')return {type,projectName:'',contractReference:'',scope:'',billing:'progress'};
 return {type};
}
export const activityFields=Object.freeze({
 EquipmentRental:[['plannedFrom','بداية التأجير المتوقعة','Expected rental start','date'],['plannedTo','نهاية التأجير المتوقعة','Expected rental end','date']],
 Services:[['scope','نطاق الخدمة','Service scope','text'],['acceptance','معيار قبول الخدمة','Service acceptance criteria','text'],['billing','أسلوب فوترة الخدمة','Service billing method','select']],
 Projects:[['projectName','اسم المشروع','Project name','text'],['contractReference','مرجع العقد','Contract reference','text'],['scope','نطاق الأعمال','Scope of work','text'],['billing','أسلوب مستخلصات المشروع','Project billing method','select']]
});
export function validateSalesActivity(activity,kind,lines,layout,items){
 if(activity===undefined)return; // backward-compatible historical request
 const type=salesActivityType(activity);ok(type&&['Quotation','Sales Order'].includes(kind),'Invalid sales activity');
 const def=blankSalesActivity(type);ok(exact(activity,Object.keys(def)),'Invalid sales activity fields');
 if(type==='EquipmentRental'){ok(day(activity.plannedFrom)&&day(activity.plannedTo)&&(!activity.plannedFrom||!activity.plannedTo||activity.plannedFrom<=activity.plannedTo),'Invalid planned rental period');}
 if(type==='Services')ok(plain(activity.scope,1500)&&plain(activity.acceptance,1500)&&['completion','progress'].includes(activity.billing),'Invalid service activity details');
 if(type==='Projects')ok(plain(activity.projectName,160,true)&&plain(activity.contractReference,120)&&plain(activity.scope,1500)&&['progress','milestone'].includes(activity.billing),'Invalid project activity details');
 const profile=SALES_ACTIVITIES[type],equipment=(layout??[]).filter(r=>r?.kind==='line'&&r.equipment),indices=new Map(equipment.map(r=>[r.index,r.equipment.id]));
 ok(profile.equipment?equipment.length>0&&new Set(indices.values()).size===equipment.length:!equipment.length,'Activity requires matching equipment selection');
 for(let i=0;i<lines.length;i++){
  const line=lines[i],item=items.find(x=>x.code===line.item);ok(item,'Unknown item');
  ok(item.stock?profile.stock:profile.service,'Item is not allowed in selected sales activity');
  const measured=['monthly-hours','actual-hours'].includes(line.billingUnit);
  if(type==='EquipmentRental'){
   if(indices.has(i))ok(['hour','day','week','month','year','shift','monthly-hours','actual-hours'].includes(line.billingUnit),'Equipment rental requires a time-based billing unit');
   else ok(!measured&&(!line.billingUnit||['unit','job','trip'].includes(line.billingUnit)),'Rental charge requires a fixed billing unit');
  }else ok(!measured,'Measured rental billing belongs to equipment rental');
 }
}
export const activityUsesProgress=a=>['Services','Projects'].includes(salesActivityType(a));
export const activityRequiresCompleteService=a=>salesActivityType(a)==='Services'&&a.billing==='completion';
// The labels only describe genuine events that the existing engine records.
export function activityDocumentStages(a,purchase=false){
 if(purchase||!salesActivityType(a))return null;
 const common=[['عرض السعر',['Quotation']],['أمر البيع',['Sales Order']],['أمر شراء العميل',['CustomerPO']]],tail=[['التصحيح',['Sales Credit Note','Sales Debit Note','Sales Return','Delivery Return']],['التحصيل',['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Payment Reversal','Customer Advance']]];
 if(a.type==='MaterialSupply')return [...common,['التسليم',['Delivery Note']],['الفوترة',['Sales Invoice']],...tail];
 if(a.type==='EquipmentRental')return [...common,['تسليم المعدة',['RentalHandover']],['فوترة التأجير',['Sales Invoice']],['إرجاع المعدة',['RentalReturn']],['إقفال أمر التأجير',['RentalClose']],...tail];
 if(a.type==='Projects')return [...common,['تسليم الأعمال والمواد',['Delivery Note']],['مستخلصات المشروع',['Sales Invoice']],...tail];
 return [...common,['فوترة الخدمة',['Sales Invoice']],...tail];
}
export const SALES_BILLING_LABELS=Object.freeze({completion:['عند إنجاز الخدمة','On service completion'],progress:['حسب مراحل الإنجاز','Progress billing'],milestone:['حسب المستخلص المعتمد','Approved milestone']});
export function activityPrintRows(a,kind){
 const type=salesActivityType(a);if(!type)return [];
 const p=SALES_ACTIVITIES[type],rows=[['نوع النشاط / Activity',p.ar+' / '+p.en]],full=['Quotation','Sales Order'].includes(kind);
 for(const [key,ar,en] of activityFields[type]??[]){if(!full&&!['projectName','contractReference'].includes(key))continue;const value=key==='billing'?SALES_BILLING_LABELS[a[key]]?.join(' / '):a[key];if(value)rows.push([ar+' / '+en,value]);}
 return rows;
}
