// Routes remain intact for permissions, direct record opening and search;
// related commercial routes become contextual stages, not parallel modules.
export const navigationGroups=Object.freeze([
 ['التجارة',['sales','pos','purchases','contacts']],
 ['التشغيل وسلسلة الإمداد',['inventory','projects','rental','manufacturing']],
 ['المالية',['accounting','payments','expenses','assets']],
 ['الموارد البشرية',['hr','payroll']],
 ['الإدارة والمتابعة',['approvals','documents','reports','settings']]
]);
export const commercialParent=v=>['quotes','salesOrders','sales'].includes(v)?'sales':['purchaseOrders','purchases'].includes(v)?'purchases':null;
export const primaryModule=v=>!['quotes','salesOrders','purchaseOrders'].includes(v);
export const commercialStages=purchase=>purchase?[
 ['purchaseOrders','أوامر الشراء'],['purchases','الفواتير والاستلام'],['payments','السداد والتسويات']
]:[
 ['quotes','عروض الأسعار'],['salesOrders','أوامر البيع'],['sales','الفواتير والتسليم'],['payments','التحصيل والتسويات']
];
export const commercialRecordRoute=kind=>({
 Quotation:'quotes','Sales Order':'salesOrders','Purchase Order':'purchaseOrders',
 'Sales Invoice':'sales','Sales Return':'sales','Sales Credit Note':'sales','Sales Debit Note':'sales','Delivery Note':'sales','Delivery Return':'sales',
 'Purchase Invoice':'purchases','Purchase Return':'purchases','Purchase Credit Note':'purchases','Purchase Debit Note':'purchases','Purchase Receipt':'purchases','Purchase Receipt Return':'purchases'
})[kind]??null;
