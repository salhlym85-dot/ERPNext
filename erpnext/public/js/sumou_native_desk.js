// GPL-3.0. Enhance existing Desk views; never create a parallel Page or bypass permissions.
(() => {
  "use strict";
  const sales = ["Opportunity", "Quotation", "Sales Order", "Delivery Note", "Sales Invoice", "Payment Entry"];
  const buying = ["Material Request", "Request for Quotation", "Supplier Quotation", "Purchase Order", "Purchase Receipt", "Purchase Invoice", "Payment Entry"];
  const stock = ["Item", "Warehouse", "Purchase Receipt", "Stock Entry", "Delivery Note", "Stock Reconciliation"];
  const finance = ["Sales Invoice", "Purchase Invoice", "Payment Entry", "Journal Entry", "Bank Transaction"];
  const assets = ["Asset", "Asset Depreciation Schedule", "Asset Maintenance", "Asset Repair"];
  const projects = ["Contract", "Project", "Task", "Timesheet"];
  const flows = {selling:sales,buying,stock,accounts:finance,assets,projects};
  const labels = {Opportunity:["Customer Enquiries","طلبات العملاء"],Quotation:["Quotations","عروض الأسعار"],"Sales Order":["Sales Orders","أوامر البيع"],"Delivery Note":["Deliveries","التسليم"],"Sales Invoice":["Sales Invoices","فواتير المبيعات"],"Payment Entry":["Payments","القبض والصرف"],"Material Request":["Purchase Requests","طلبات الشراء"],"Request for Quotation":["Supplier RFQs","طلبات عروض الموردين"],"Supplier Quotation":["Supplier Quotations","عروض الموردين"],"Purchase Order":["Purchase Orders","أوامر الشراء"],"Purchase Receipt":["Receipts","الاستلام"],"Purchase Invoice":["Supplier Bills","فواتير الموردين"],Item:["Products","المنتجات"],Warehouse:["Warehouses","المستودعات"],"Stock Entry":["Stock Movements","حركات المخزون"],"Stock Reconciliation":["Stock Counts","الجرد والتسويات"],"Journal Entry":["Journal Entries","القيود اليومية"],"Bank Transaction":["Bank Transactions","الحركات البنكية"],Asset:["Assets","الأصول"],"Asset Depreciation Schedule":["Depreciation","الإهلاك"],"Asset Maintenance":["Maintenance","الصيانة"],"Asset Repair":["Repairs","الإصلاح"],Contract:["Contracts","العقود"],Project:["Projects","المشاريع"],Task:["Tasks","المهام"],Timesheet:["Timesheets","ساعات العمل"]};
  const isArabic=()=>document.documentElement.lang.startsWith("ar");
  const label=(dt)=>labels[dt]?.[isArabic()?1:0]||__(dt);
  const read=(dt)=>frappe.session.user==="Administrator"||frappe.model.can_read(dt);
  function scope(dt, doc) {
    const shell=(frappe.router.current_shell||"").toLowerCase();
    if(flows[shell]?.includes(dt))return shell;
    if(dt==="Payment Entry")return doc?.payment_type==="Receive"?"selling":doc?.payment_type==="Pay"?"buying":"accounts";
    if(sales.includes(dt))return "selling";
    if(buying.includes(dt))return "buying";
    if(stock.includes(dt))return "stock";
    if(finance.includes(dt))return "accounts";
    if(assets.includes(dt))return "assets";
    if(projects.includes(dt))return "projects";
    return null;
  }
  function renderStrip(host,dt,doc,context) {
    if(!host?.length)return;
    const key=scope(dt,doc);host.children(".sumou-native-flow").remove();
    if(!key)return;
    const items=flows[key].filter(read);if(items.length<2)return;
    const ar=isArabic(),box=$("<section>").addClass("sumou-native-flow");
    const head=$("<div>").addClass("sumou-native-flow-head").appendTo(box);
    $("<span>").addClass("sumou-native-flow-title").text(ar?"دورة العمل · تنقل بين المستندات":"WORKFLOW · DOCUMENT NAVIGATION").appendTo(head);
    if(doc){const status=doc.status?__(doc.status):doc.docstatus===2?__("Cancelled"):doc.docstatus===1?__("Submitted"):doc.__islocal?__("New"):"";
      $("<span>").addClass("sumou-native-flow-status").text(status).appendTo(head);}
    const steps=$("<nav>").addClass("sumou-native-flow-steps").attr("aria-label",ar?"مراحل العمل":"Workflow stages").appendTo(box);
    items.forEach((type,i)=>{
      const b=$("<button type='button'>").addClass("sumou-native-flow-step").appendTo(steps);
      $("<span>").addClass("sumou-native-flow-num").text(String(i+1).padStart(2,"0")).appendTo(b);
      $("<span>").text(label(type)).appendTo(b);
      if(type===dt){b.attr("aria-current","step");b.on("click",()=>frappe.set_route("List",type));}
      else b.on("click",()=>{
        const filters={};if(type==="Payment Entry"&&key!=="accounts")filters.payment_type=key==="selling"?"Receive":"Pay";
        if(type==="Material Request"&&key==="buying")filters.material_request_type="Purchase";
        if(Object.keys(filters).length)frappe.route_options=filters;
        // Use the existing router, list/form controllers and server permission checks.
        frappe.set_route("List",type);
      });
    });
    $("<p>").addClass("sumou-native-flow-help").text(ar?"لإنشاء مستند مرتبط من المستند الحالي، استخدم إجراء «إنشاء» الأصلي. هذه القائمة للتنقل وليست اعتماداً للمراحل.":"Use the document’s existing Create action to generate linked records. This strip is navigation, not a completion indicator.").appendTo(box);
    host.prepend(box);
  }
  function form(frm){if(frm?.form_wrapper&&frm.doc)renderStrip(frm.form_wrapper,frm.doctype,frm.doc,"form");}
  function list(){
    const route=frappe.get_route?.()||[];
    if(route[0]!=="List")return;
    const view=frappe.views?.list_view?.[route[1]]||window.cur_list;
    if(!view||view.doctype!==route[1])return;
    // Put the strip outside the virtual list results so pagination and row heights are untouched.
    const parent=view.page?.main?.parent();
    if(parent?.length&&parent.is(":visible"))renderStrip(parent,route[1],null,"list");
  }
  function init(){
    if(window.__sumouNativeDesk)return;window.__sumouNativeDesk=true;
    document.body.classList.add("sumou-native-desk");
    $(document).on("form-refresh.sumouNative",(_e,frm)=>form(frm));
    frappe.router.on("change",()=>{setTimeout(list,150);setTimeout(list,650);});
    setTimeout(list,250);
    if(window.cur_frm?.doc)form(window.cur_frm);
  }
  $(document).on("app_ready.sumouNative",init);
  if(frappe.app?.sidebar&&frappe.router?.on)init();
})();
