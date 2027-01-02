// What a customer's business does. It is chosen in platform administration,
// never inside the workspace, and decides which operating modules exist for
// that customer and which workflow the one sales screen follows.
// Modules not listed in EXCLUSIVE_MODULES (accounting, inventory, staff...)
// serve every activity and stay under the subscription plan alone.
export const EXCLUSIVE_MODULES=Object.freeze(['sales','pos','rental','projects']);
const sales=(stages,title,subtitle)=>({stages:Object.freeze(stages),title,subtitle});
export const BUSINESS_ACTIVITIES=Object.freeze({
 EquipmentRental:{ar:'تأجير المعدات',description:'عرض السعر ثم أمر التأجير ثم التسليم ثم الساعات والفوترة الشهرية حتى إرجاع المعدة',modules:['sales','rental'],sales:'EquipmentRental',
  ...sales([['salesOverview','نظرة عامة'],['quotes','عروض التأجير'],['salesOrders','أوامر التأجير'],['salesDelivery','التسليم والإرجاع'],['sales','فواتير التأجير'],['sales-adjustments','إشعارات الفواتير'],['payments','التحصيل'],['sales-rental','المعدات']],'تأجير المعدات','من عرض السعر إلى إرجاع المعدة وإقفال الأمر')},
 MaterialSupply:{ar:'توريد المواد',description:'عرض السعر ثم أمر البيع ثم تسليم الكميات من المستودع ثم الفوترة',modules:['sales'],sales:'MaterialSupply',
  ...sales([['salesOverview','نظرة عامة'],['quotes','عروض الأسعار'],['salesOrders','أوامر التوريد'],['salesDelivery','التسليم والمرتجعات'],['sales','فواتير التوريد'],['sales-adjustments','الإشعارات والمرتجعات'],['payments','التحصيل']],'توريد المواد','من عرض السعر إلى تسليم الكميات والتحصيل')},
 Services:{ar:'الخدمات',description:'عرض السعر ثم أمر الخدمة ثم إثبات الإنجاز ثم الفوترة',modules:['sales'],sales:'Services',
  ...sales([['salesOverview','نظرة عامة'],['quotes','عروض الخدمات'],['salesOrders','أوامر الخدمة'],['sales','فواتير الخدمات'],['sales-adjustments','إشعارات الفواتير'],['payments','التحصيل']],'الخدمات','من عرض السعر إلى إثبات الإنجاز والتحصيل')},
 Projects:{ar:'المشاريع والمقاولات',description:'تدار من شاشة المشاريع: العرض ثم العقد ثم المستخلصات ثم التحصيل',modules:['projects','sales'],sales:'Projects',
  ...sales([['projects','المشاريع'],['salesOverview','نظرة عامة'],['quotes','عروض المشاريع'],['salesOrders','عقود المشاريع'],['salesDelivery','مواد الموقع'],['sales','المستخلصات'],['sales-adjustments','الإشعارات والمرتجعات'],['payments','التحصيل']],'المشاريع','من عرض المشروع إلى المستخلصات والتحصيل')},
 Restaurant:{ar:'مطعم أو مقهى',description:'نقطة بيع بالطاولات والطلبات الخارجية وتذاكر المطبخ',modules:['pos'],sales:null,tables:true},
 Grocery:{ar:'بقالة أو سوبرماركت',description:'نقطة بيع مباشرة بالصنف والباركود',modules:['pos'],sales:null,tables:false},
 Laundry:{ar:'مغسلة',description:'نقطة بيع مباشرة لخدمات الغسيل والكي',modules:['pos'],sales:null,tables:false},
 Retail:{ar:'متجر تجزئة',description:'نقطة بيع مباشرة للمتاجر والمحلات',modules:['pos'],sales:null,tables:false}
});
export const businessActivity=key=>typeof key==='string'&&Object.hasOwn(BUSINESS_ACTIVITIES,key)?BUSINESS_ACTIVITIES[key]:null;
export const activityOf=entitlement=>businessActivity(entitlement?.activity);
// The sales workflow fixed for this customer; null when none was chosen yet.
export const fixedSalesActivity=entitlement=>activityOf(entitlement)?.sales??null;
// Modules come from a plan or an activity. With neither, nothing is withheld.
export const modulesLimited=entitlement=>!!(entitlement?.managed||activityOf(entitlement));
export function activityModules(modules,key){const a=businessActivity(key);return a?modules.filter(m=>!EXCLUSIVE_MODULES.includes(m)||a.modules.includes(m)):[...modules];}
// Tables and kitchen tickets exist for restaurants, and where no activity is set.
export const tableService=entitlement=>!activityOf(entitlement)||activityOf(entitlement).tables===true;
