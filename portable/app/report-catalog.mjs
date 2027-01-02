// The report center routes to the same protected domain reports and their
// original calculation/printing paths. These definitions are navigation
// metadata only; they contain no financial formulas or synthetic totals.
export const REPORT_GROUPS=Object.freeze({financial:'المحاسبة والقوائم المالية',commercial:'المبيعات والمشتريات',treasury:'الذمم والنقدية',inventory:'المخزون',operations:'العمليات والمشاريع',people:'الموارد البشرية والمصروفات'});
const report=(id,group,module,title,description,mode,extra={})=>Object.freeze({id,group,module,title,description,mode,...extra});
export const REPORT_CATALOG=Object.freeze([
 report('trial','financial','accounting','ميزان المراجعة','أرصدة افتتاحية وحركات وأرصدة ختامية','finance',{report:'trial'}),
 report('income','financial','accounting','قائمة الدخل','الإيرادات والمصروفات وصافي نتيجة الفترة','finance',{report:'income'}),
 report('position','financial','accounting','المركز المالي','الأصول والالتزامات وحقوق الملكية','finance',{report:'position'}),
 report('equity','financial','accounting','حركة حقوق الملكية','التغير في الأرصدة ونتائج الفترات','finance',{report:'equity'}),
 report('cash','financial','accounting','حركة النقدية والبنوك','التدفقات والأرصدة والتصنيف الفعلي','finance',{report:'cash'}),
 report('vat','financial','accounting','كشف ضريبة القيمة المضافة','ضريبة المدخلات والمخرجات ومراجعة القيود','finance',{report:'vat'}),
 report('journals','financial','accounting','سجل القيود اليومية','مصادر القيود والإجماليات والبيانات المرتبطة','finance',{tab:'journals'}),
 report('budgets','financial','accounting','الموازنات المالية','الميزانية المخططة والفعلي المستخرج من القيود والفرق','finance',{tab:'budgets'}),
 report('financial-audit','financial','audit','سجل التدقيق المالي','تتبّع الأحداث الفعلية والمستخدم والتوقيت والمستندات المرتبطة','financial-audit'),
 report('ledger','financial','accounting','دفتر الأستاذ','حركات الحساب ورصيده المتسلسل','account-picker',{tab:'ledger'}),
 report('sales','commercial','sales','سجل فواتير المبيعات','الفواتير والإشعارات والمرتجعات والمستحقات','commercial',{family:'sales'}),
 report('purchases','commercial','purchasing','سجل فواتير المشتريات','الفواتير والإشعارات والمرتجعات والتزامات الموردين','commercial',{family:'purchasing'}),
 report('sales-by-day','commercial','sales','المبيعات اليومية','الفواتير والتعديلات والذمم بحسب تاريخ المستند','commercial-summary',{family:'sales',groupBy:'day'}),
 report('sales-by-customer','commercial','sales','المبيعات حسب العميل','صافي الفواتير والأرصدة لكل عميل دون دمج أسماء متشابهة','commercial-summary',{family:'sales',groupBy:'party'}),
 report('purchases-by-day','commercial','purchasing','المشتريات اليومية','الفواتير والتعديلات والتزامات المورد حسب التاريخ','commercial-summary',{family:'purchasing',groupBy:'day'}),
 report('purchases-by-supplier','commercial','purchasing','المشتريات حسب المورد','صافي الفواتير والتزامات الموردين حسب الرمز','commercial-summary',{family:'purchasing',groupBy:'party'}),
 report('quotes','commercial','sales','عروض الأسعار','العروض والتحويل إلى أوامر البيع','trade',{kind:'Quotation'}),
 report('sales-orders','commercial','sales','أوامر البيع','الطلبات والتنفيذ والفوترة','trade',{kind:'Sales Order'}),
 report('purchase-orders','commercial','purchasing','أوامر الشراء','التوريد والاستلام والفوترة','trade',{kind:'Purchase Order'}),
 report('payments','treasury','payments','سندات القبض والصرف','حركات التسديد والتخصيص والعكس','payment',{tab:'history'}),
 report('receivables','treasury','receivables','ذمم العملاء','أرصدة العملاء وأعمار المستحقات','payment',{tab:'aging',side:'Customer'}),
 report('payables','treasury','payables','ذمم الموردين','أرصدة الموردين وأعمار المستحقات','payment',{tab:'aging',side:'Supplier'}),
 report('bank','treasury','bank','المطابقة البنكية','كشف الحساب البنكي والفروقات والمطابقات المثبتة','bank-picker'),
 report('stock','inventory','inventory','أرصدة المخزون','الكميات الفعلية والمحجوزة والمتاحة والقيم المصرح بها','inventory',{tab:'balances'}),
 report('stock-entries','inventory','inventory','الحركات المخزنية','الاستلام والصرف والتحويل ومصادرها','inventory',{tab:'entries'}),
 report('stock-ledger','inventory','inventory','بطاقة حركة الصنف','حركات الصنف ورصيد افتتاحي وختامي حسب المستودع والفترة','stock-ledger'),
 report('stock-counts','inventory','inventory','الجرد وتسوية الفروقات','محاضر الجرد وحركات التسوية المرتبطة','inventory',{tab:'counts'}),
 report('projects','operations','projects','متابعة المشاريع','الميزانيات والإيرادات والتكاليف حسب الصلاحيات','project'),
 report('assets','operations','assets','سجل الأصول','القيمة الدفترية والإهلاك والاستبعاد','asset'),
 report('rental','operations','rental','عقود التأجير','العقود والتسليم والإرجاع والفوترة','rental'),
 report('manufacturing','operations','manufacturing','أوامر الإنتاج','الدفعات والكمية المخططة والمنجزة والتكلفة','manufacturing'),
 report('pos-shifts','operations','pos','ملخص ورديات نقاط البيع','المبيعات والمرتجعات والصندوق وطرق الدفع حسب الوردية','pos-shifts'),
 report('pos-methods','operations','pos','طرق الدفع في نقاط البيع','صافي مبيعات ومرتجعات كل طريقة دفع حسب الورديات المصرح بها','pos-methods'),
 report('pos','operations','pos','سجل نقاط البيع','إيصالات ومرتجعات وورديات نقاط البيع','pos'),
 report('expenses','people','expenses','المصروفات التشغيلية','المصروفات المباشرة والعكس والمستندات المؤيدة','expense',{tab:'direct'}),
 report('employee-costs','people','employeeCosts','مراكز تكلفة الموظفين','تكلفة الموظف الفعلية من المصروفات والتعويضات والرواتب المصرح بها دون تكرار','employee-costs'),
 report('claims','people','claims','مطالبات الموظفين','حالة الاعتماد والسداد والأرصدة','expense',{tab:'claims'}),
 report('hr','people','hr','دليل الموظفين','الملفات الوظيفية والحالة والأقسام','hr'),
 report('attendance','people','attendance','الحضور والإجازات','سجل الحضور اليومي والإضافي والإجازات','attendance'),
 report('payroll','people','payroll','مسيرات الرواتب','المسيرات المعتمدة والمدفوع والمتبقي','payroll')
]);
export function reportsFor(capabilities){return REPORT_CATALOG.filter(r=>capabilities[r.module]);}
