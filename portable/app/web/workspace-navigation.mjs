// Internal navigation is a short domain rail plus a contextual, permission-aware
// module menu. Home launcher and all underlying routes remain unchanged.
export const navigationDomains=Object.freeze([
 {id:'commerce',label:'التجارة',icon:0,keys:['sales','pos','purchases','contacts']},
 {id:'operations',label:'التشغيل',icon:2,keys:['inventory','expenses','projects','rental','manufacturing']},
 {id:'finance',label:'المالية',icon:9,keys:['accounting','payments','assets']},
 {id:'people',label:'الموظفون',icon:5,keys:['hr','payroll']},
 {id:'followup',label:'التقارير',icon:19,keys:['reports','approvals','documents']},
 {id:'admin',label:'الإدارة',icon:11,keys:['settings']}
]);
export const navigationGroups=Object.freeze(navigationDomains.map(({label,keys})=>[label,keys]));
export const commercialParent=v=>['quotes','salesOrders','sales','salesOverview','salesDelivery'].includes(v)?'sales':['purchaseOrders','purchases','purchaseOverview','purchaseDelivery'].includes(v)?'purchases':null;
export const primaryModule=v=>!['quotes','salesOrders','purchaseOrders'].includes(v);
export const commercialStages=purchase=>purchase?[
 ['purchaseOverview','نظرة عامة'],['purchaseOrders','طلبات الشراء'],['purchaseDelivery','الاستلام والإرجاع'],['purchases','الفواتير'],['purchase-adjustments','الإشعارات والمرتجعات'],['payments','السداد والتسويات']
]:[
 ['salesOverview','نظرة عامة'],['quotes','عروض الأسعار'],['salesOrders','أوامر البيع'],['salesDelivery','التسليم والإرجاع'],['sales-rental','التأجير وإدارة المعدات'],['sales','الفواتير'],['sales-adjustments','الإشعارات والمرتجعات'],['payments','التحصيل والتسويات']
];
export const commercialRecordRoute=kind=>({
 Quotation:'quotes','Sales Order':'salesOrders','Purchase Order':'purchaseOrders',
 'Sales Invoice':'sales','Sales Return':'sales','Sales Credit Note':'sales','Sales Debit Note':'sales','Delivery Note':'sales','Delivery Return':'sales',
 'Purchase Invoice':'purchases','Purchase Return':'purchases','Purchase Credit Note':'purchases','Purchase Debit Note':'purchases','Purchase Receipt':'purchases','Purchase Receipt Return':'purchases'
})[kind]??null;
