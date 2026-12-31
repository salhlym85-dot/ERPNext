// GPL-3.0. NEXT enhances native Desk views only. Never create a second record
// controller, suppress a native action, or bypass server permissions.
(() => {
  "use strict";
  const flows = Object.freeze({
    selling:["Opportunity","Quotation","Sales Order","Delivery Note","Sales Invoice","Payment Entry"],
    buying:["Material Request","Request for Quotation","Supplier Quotation","Purchase Order","Purchase Receipt","Purchase Invoice","Payment Entry","Subcontracting Order","Subcontracting Receipt"],
    stock:["Item","Warehouse","Purchase Receipt","Stock Entry","Delivery Note","Stock Reconciliation"],
    accounts:["Sales Invoice","Purchase Invoice","Payment Entry","Journal Entry","Bank Transaction"],
    assets:["Asset","Asset Depreciation Schedule","Asset Maintenance","Asset Repair"],
    projects:["Contract","Project","Task","Timesheet"],
    manufacturing:["BOM","Work Order","Job Card","Stock Entry","Subcontracting Order","Subcontracting Receipt"],
    "quality-management":["Quality Inspection","Quality Procedure","Quality Goal","Quality Review","Quality Action"],
    support:["Issue","Service Level Agreement","Maintenance Schedule","Maintenance Visit"],
    subcontracting:["Subcontracting Order","Subcontracting Receipt"]
  });
  const labels = {Opportunity:["Customer Enquiries","طلبات العملاء"],Quotation:["Quotations","عروض الأسعار"],"Sales Order":["Sales Orders","أوامر البيع"],"Delivery Note":["Deliveries","التسليم"],"Sales Invoice":["Sales Invoices","فواتير المبيعات"],"Payment Entry":["Payments","القبض والصرف"],"Material Request":["Purchase Requests","طلبات الشراء"],"Request for Quotation":["Supplier RFQs","طلبات عروض الموردين"],"Supplier Quotation":["Supplier Quotations","عروض الموردين"],"Purchase Order":["Purchase Orders","أوامر الشراء"],"Purchase Receipt":["Receipts","الاستلام"],"Purchase Invoice":["Supplier Bills","فواتير الموردين"],Item:["Products","المنتجات"],Warehouse:["Warehouses","المستودعات"],"Stock Entry":["Stock Movements","حركات المخزون"],"Stock Reconciliation":["Stock Counts","الجرد والتسويات"],"Journal Entry":["Journal Entries","القيود اليومية"],"Bank Transaction":["Bank Transactions","الحركات البنكية"],Asset:["Assets","الأصول"],"Asset Depreciation Schedule":["Depreciation","الإهلاك"],"Asset Maintenance":["Maintenance","الصيانة"],"Asset Repair":["Repairs","الإصلاح"],Contract:["Contracts","العقود"],Project:["Projects","المشاريع"],Task:["Tasks","المهام"],Timesheet:["Timesheets","ساعات العمل"]};
  const isArabic=()=>String(document.documentElement.lang||"").toLowerCase().startsWith("ar");
  const label=(dt)=>labels[dt]?.[isArabic()?1:0]||__(dt);
  const read=(dt)=>Boolean(frappe.model?.can_read?.(dt));
  function scope(dt, doc) {
    const shell=String(frappe.router.current_shell||"").toLowerCase().replaceAll(" ","-");
    if(flows[shell]?.includes(dt))return shell;
    if(dt==="Payment Entry")return doc?.payment_type==="Receive"?"selling":doc?.payment_type==="Pay"?"buying":"accounts";
    for(const key of Object.keys(flows))if(flows[key].includes(dt))return key;
    return null;
  }
  function renderStrip(host,dt,doc) {
    if(!host?.length||!host.is(":visible"))return false;
    const key=scope(dt,doc);
    const prior=host.children(".sumou-native-flow");
    if(!key){prior.remove();return true;}
    const items=flows[key].filter(read);
    if(!items.includes(dt)||items.length<2){prior.remove();return true;}
    const ar=isArabic();
    const status=doc?(doc.status?__(doc.status):doc.docstatus===2?__("Cancelled"):doc.docstatus===1?__("Submitted"):doc.__islocal?__("New"):""):"";
    const signature=JSON.stringify([key,dt,doc?.name||null,status,ar,items]);
    if(prior.length===1&&prior.attr("data-next-flow-signature")===signature)return true;
    prior.remove();
    const box=$("<section>").addClass("sumou-native-flow").attr("data-next-flow-signature",signature);
    const head=$("<div>").addClass("sumou-native-flow-head").appendTo(box);
    $("<span>").addClass("sumou-native-flow-title").text(ar?"التنقل بين المستندات":"DOCUMENT NAVIGATION").appendTo(head);
    if(status)$("<span>").addClass("sumou-native-flow-status").text(status).appendTo(head);
    const steps=$("<nav>").addClass("sumou-native-flow-steps").attr("aria-label",ar?"مراحل التنقل":"Document navigation").appendTo(box);
    items.forEach((type,i)=>{
      const b=$("<button type='button'>").addClass("sumou-native-flow-step").appendTo(steps);
      $("<span>").addClass("sumou-native-flow-num").text(String(i+1).padStart(2,"0")).appendTo(b);
      $("<span>").text(label(type)).appendTo(b);
      if(type===dt){b.attr("aria-current","step").prop("disabled",true);return;}
      b.on("click",()=>{
        // Recheck current read permission before routing; the backend remains authoritative.
        if(!read(type))return;
        const filters={};
        if(type==="Payment Entry"&&key!=="accounts")filters.payment_type=key==="selling"?"Receive":"Pay";
        if(type==="Material Request"&&key==="buying")filters.material_request_type="Purchase";
        frappe.route_options=Object.keys(filters).length?filters:null;
        frappe.set_route("List",type);
      });
    });
    $("<p>").addClass("sumou-native-flow-help").text(ar?"لإنشاء مستندات مرتبطة، استخدم إجراء «إنشاء» الأصلي داخل المستند. هذا الشريط للتنقل وليس مؤشرًا للاعتماد.":"Use the document’s native Create action to generate linked records. This strip is navigation, not a completion indicator.").appendTo(box);
    host.prepend(box);
    return true;
  }
  let pendingFrame=null, observer=null, watchedPage=null;
  function stopWatching(){
    observer?.disconnect();
    observer=null;watchedPage=null;
  }
  function isListRoute(route){
    return route[0]==="List"&&(!route[2]||String(route[2]).toLowerCase()==="list");
  }
  function updateList(){
    const route=frappe.get_route?.()||[];
    if(!isListRoute(route)||!scope(route[1],null)){stopWatching();return;}
    const page=frappe.container?.page;
    const view=window.cur_list;
    const host=view?.page?.main?.parent();
    if(view?.doctype===route[1]&&host?.length&&page?.contains(host[0])&&host.is(":visible")){
      // Stop observing before inserting our own non-virtualized navigation.
      stopWatching();renderStrip(host,route[1],null);return;
    }
    // Frappe creates the list asynchronously. Observe only its active page until
    // the host exists; never poll, never observe virtualized rows after injection.
    const candidate=page||document.getElementById("body");
    if(!candidate||watchedPage===candidate)return;
    stopWatching();watchedPage=candidate;
    observer=new MutationObserver(scheduleList);
    observer.observe(candidate,{childList:true,subtree:true});
  }
  function scheduleList(){
    if(pendingFrame!==null)return;
    pendingFrame=requestAnimationFrame(()=>{pendingFrame=null;updateList();});
  }
  function onRoute(){
    stopWatching();scheduleList();
  }
  function form(frm){
    const route=frappe.get_route?.()||[];
    if(route[0]!=="Form"||route[1]!==frm?.doctype||!frm?.doc)return;
    stopWatching();renderStrip(frm.form_wrapper,frm.doctype,frm.doc);
  }
  function renderLauncher(desktop){
    const route=frappe.get_route?.()||[];
    if(!["","desktop"].includes(String(route[0]||"").toLowerCase()))return;
    const host=desktop?.wrapper?.length?desktop.wrapper:$(".desktop-container:visible").first();
    if(!host?.length||!host.is(":visible"))return;
    const entries=Object.entries(frappe.boot?.module_sidebars||{}).filter(([shell,mod])=>
      ["erpnext","hrms"].includes(mod.app)&&mod.items?.length&&
      frappe.app.sidebar.module_landing_route(shell));
    const priority=["Accounts","Selling","Buying","Stock","Manufacturing","Projects","Assets","CRM","Support","Quality","HR","Payroll","Setup"];
    const rank=module=>{const i=priority.indexOf(module);return i<0?priority.length:i};
    entries.sort((a,b)=>rank(a[1].module)-rank(b[1].module)||String(a[1].label||a[0]).localeCompare(String(b[1].label||b[0])));
    const prior=host.children(".next-module-launcher");
    const signature=JSON.stringify([isArabic(),entries.map(([id,mod])=>[id,mod.label,mod.header_icon])]);
    if(prior.length===1&&prior.attr("data-next-launcher")===signature)return;
    prior.remove();
    if(!entries.length)return;
    const section=$("<section>").addClass("next-module-launcher").attr("data-next-launcher",signature).appendTo(host);
    const title=$("<header>").appendTo(section);
    $("<h1>").text(isArabic()?"وحدات الأعمال":"Business workspace").appendTo(title);
    $("<p>").text(isArabic()?"انتقل مباشرة إلى إحدى الوحدات المتاحة لك.":"Open any of your available business modules.").appendTo(title);
    const grid=$("<div>").addClass("next-module-grid").appendTo(section);
    for(const [shell,mod] of entries){
      const tile=$("<button type='button'>").addClass("next-module-tile").attr("data-next-shell",shell).appendTo(grid);
      const availableIcon=frappe.get_module_icon?.(shell)||mod.header_icon||"folder";
      const icon=/^[a-zA-Z0-9_-]+$/.test(availableIcon)?availableIcon:"folder";
      $("<span>").addClass("next-module-icon").html(frappe.utils.icon(icon,"lg")).appendTo(tile);
      $("<span>").addClass("next-module-title").text(__(mod.label||shell)).appendTo(tile);
      tile.on("click",()=>{if(frappe.boot.module_sidebars?.[shell])frappe.app.sidebar.open_module(shell);});
    }
  }
  function init(){
    if(window.__sumouNativeDesk)return;
    window.__sumouNativeDesk=true;
    document.body.classList.add("sumou-native-desk");
    $(document).on("form-refresh.sumouNative",(_e,frm)=>form(frm));
    $(document).on("desktop_screen.sumouNative",(_e,data)=>renderLauncher(data?.desktop));
    renderLauncher(frappe.pages?.desktop?.desktop_page);
    $(document).on("page-change.sumouNative",onRoute);
    frappe.router.on("change",onRoute);
    scheduleList();
    if(window.cur_frm?.doc)form(window.cur_frm);
  }
  $(document).on("app_ready.sumouNative",init);
  if(frappe.app?.sidebar&&frappe.router?.on)init();
})();
