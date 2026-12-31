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
  // V02 Beige Source: exact semantic illustrations and labels from the user's
  // 01_home.html/style.css. Unsupported modules are never generated as tiles.
  const homeModules=Object.freeze({
    Selling:["Sales","المبيعات","Quotations, orders, invoices","عروض، أوامر، فواتير",0,"operations"],
    Buying:["Purchasing","المشتريات","Requests, suppliers, receipts","طلبات، موردون، استلام",3,"operations"],
    Stock:["Inventory","المخزون","Movements, counts, warehouses","حركة، جرد، مستودعات",2,"operations"],
    Accounts:["Accounting","المحاسبة","Ledger, receivables, bank","قيود، ذمم، بنك",1,"finance"],
    Manufacturing:["Manufacturing","التصنيع","Production, work orders","الإنتاج، أوامر العمل",null,"operations"],
    Projects:["Projects & timesheets","المشاريع وسجل الدوام","Projects, time, costs","مشاريع، ساعات، تكلفة",6,"operations"],
    Assets:["Assets & equipment","الأصول والمعدات","Assets, maintenance, depreciation","أصول، صيانة، إهلاك",null,"operations"],
    CRM:["Customer relationships","العملاء والموردون","Contacts, customer records","جهات الاتصال والسجلات",4,"operations"],
    Support:["Support","الدعم الفني","Tickets and service schedules","طلبات الدعم، الخدمة",7,"operations"],
    Quality:["Quality","الجودة","Inspections and procedures","فحص، إجراءات، متابعة",null,"operations"],
    HR:["Human resources","الموارد البشرية","Employees, attendance, leave","موظفون، حضور، إجازات",5,"finance"],
    Payroll:["Payroll","الرواتب","Salary structures and payroll","هياكل الرواتب، المسيرات",8,"finance"],
    Setup:["Settings","الإعدادات","Identity, permissions, data","الهوية، الصلاحيات، البيانات",11,"system"]
  });
  const themePath="/assets/erpnext/images/next-theme/";
  function homeModuleData(shell,mod){
    return homeModules[mod.module]||homeModules[shell]||[mod.label||shell,__(mod.label||shell),"","",null,"system"];
  }
  function nativeModuleIcon(shell,mod,size="lg"){
    const raw=frappe.get_module_icon?.(shell)||mod.header_icon||"folder";
    const icon=/^[a-zA-Z0-9_-]+$/.test(raw)?raw:"folder";
    return frappe.utils.icon(icon,size);
  }
  function openHomeModule(shell){
    if(frappe.boot.module_sidebars?.[shell])frappe.app.sidebar.open_module(shell);
  }
  function makeBrand(host,small=false){
    const brand=$("<div>").addClass(small?"next-home-brand next-home-brand-small":"next-home-brand").appendTo(host);
    $("<img>",{src:themePath+"next-mark.svg",alt:"NEXT ERP",width:42,height:42}).appendTo(brand);
    const text=$("<span>").addClass("next-brand-type").appendTo(brand);
    const name=$("<strong>",{dir:"ltr"}).text("NEXT ").appendTo(text);
    $("<span>").text("ERP").appendTo(name);
    if(!small)$("<small>").text(isArabic()?"مساحة أعمال متكاملة":"Connected business workspace").appendTo(text);
    return brand;
  }
  function styleHomeNavbar(wrapper,company){
    const nav=wrapper.children(".desktop-navbar");
    if(!nav.length)return;
    nav.addClass("next-reference-navbar");
    const nativeLogo=nav.find(".navbar-home img#brand-logo");
    if(nativeLogo.length){nativeLogo.attr({src:themePath+"next-mark.svg",alt:"NEXT ERP"});}
    const title=nav.find(".desktop-navbar-title").empty().addClass("next-home-nav-title");
    $("<strong>").text(isArabic()?"مركز الأعمال":"Business center").appendTo(title);
    if(company)$("<span>").addClass("next-home-company").text(company).appendTo(title);
    const search=nav.find(".search-widget-icon");
    if(search.length&&!search.children(".next-search-label").length){
      search.contents().filter(function(){return this.nodeType===3;}).remove();
      $("<span>").addClass("next-search-label").text(isArabic()?"ابحث في السجلات والإجراءات والوحدات":"Search records, actions and modules").appendTo(search);
    }
  }
  function renderLauncher(desktop){
    const route=frappe.get_route?.()||[];
    if(!["","desktop"].includes(String(route[0]||"").toLowerCase()))return;
    const host=desktop?.wrapper?.length?desktop.wrapper:$(".desktop-container:visible").first();
    if(!host?.length||!host.is(":visible"))return;
    const wrapper=host.closest(".desktop-wrapper");
    const entries=Object.entries(frappe.boot?.module_sidebars||{}).filter(([shell,mod])=>
      ["erpnext","hrms"].includes(mod.app)&&mod.items?.length&&
      frappe.app.sidebar.module_landing_route(shell));
    const priority=["Selling","Buying","Stock","Accounts","HR","Payroll","Manufacturing","Projects","Assets","CRM","Support","Quality","Setup"];
    const rank=module=>{const i=priority.indexOf(module);return i<0?priority.length:i};
    entries.sort((a,b)=>rank(a[1].module)-rank(b[1].module)||String(a[1].label||a[0]).localeCompare(String(b[1].label||b[0])));
    const defaultCompany=frappe.defaults?.get_default?.("company")||frappe.boot?.sysdefaults?.company||"";
    const company=typeof defaultCompany==="string"?defaultCompany:"";
    const prior=host.children(".next-module-launcher");
    const signature=JSON.stringify([isArabic(),company,entries.map(([id,mod])=>[id,mod.label,mod.header_icon])]);
    styleHomeNavbar(wrapper,company);
    if(prior.length===1&&prior.attr("data-next-launcher")===signature)return;
    prior.remove();
    wrapper.children(".next-home-rail").remove();
    if(!entries.length)return;
    const ar=isArabic(),li=ar?1:0,si=ar?3:2;
    // Home navigation is built exclusively from the server-resolved shell list.
    const rail=$("<aside>").addClass("next-home-rail").attr("aria-label",ar?"تنقل النظام":"System navigation").appendTo(wrapper);
    makeBrand(rail);
    const home=$("<div>").addClass("next-rail-entry next-rail-home").attr("aria-current","page").appendTo(rail);
    $("<span>").addClass("next-rail-glyph").html(frappe.utils.icon("home","sm")).appendTo(home);
    $("<span>").text(ar?"الرئيسية":"Home").appendTo(home);
    for(const [group,arLabel,enLabel] of [["operations","التشغيل","Operations"],["finance","الإدارة المالية والبشرية","Finance & people"],["system","النظام","System"]]){
      const list=entries.filter(([shell,mod])=>homeModuleData(shell,mod)[5]===group);
      if(!list.length)continue;
      $("<div>").addClass("next-rail-caption").text(ar?arLabel:enLabel).appendTo(rail);
      for(const [shell,mod] of list){
        const data=homeModuleData(shell,mod);
        const link=$("<button type='button'>").addClass("next-rail-entry").attr("data-next-rail-shell",shell).appendTo(rail);
        $("<span>").addClass("next-rail-glyph").html(nativeModuleIcon(shell,mod,"sm")).appendTo(link);
        $("<span>").text(data[li]).appendTo(link);
        link.on("click",()=>openHomeModule(shell));
      }
    }
    const footer=$("<div>").addClass("next-rail-footer").appendTo(rail);
    if(company)$("<span>").text(company).appendTo(footer);
    $("<small>").text("NEXT ERP").appendTo(footer);
    const section=$("<section>").addClass("next-module-launcher").attr("data-next-launcher",signature).appendTo(host);
    $("<div>").addClass("next-home-crumb").text(ar?"مساحة العمل  ‹  الرئيسية  ‹  نظرة عامة":"Workspace  ›  Home  ›  Overview").appendTo(section);
    const title=$("<header>").addClass("next-home-pagehead").appendTo(section);
    $("<h1>").text(ar?"مساحة العمل":"Workspace").appendTo(title);
    $("<p>").text(ar?"نظرة موحدة إلى العمليات والأولويات اليومية.":"A unified view of daily operations and priorities.").appendTo(title);
    const welcome=$("<div>").addClass("next-home-welcome").appendTo(section);
    const welcomeText=$("<div>").appendTo(welcome);
    $("<small>").addClass("next-home-eyebrow").text(ar?"نظام أعمال متكامل":"Integrated business system").appendTo(welcomeText);
    $("<h2>").text(ar?"كل العمليات، من مكان واحد.":"All operations, in one place.").appendTo(welcomeText);
    $("<p>").text(ar?"ابدأ من الوحدة المناسبة أو راجع المهام التي تتطلب إجراءً.":"Start with the appropriate module.").appendTo(welcomeText);
    const watermark=$("<span>").addClass("next-home-watermark").attr({"aria-hidden":"true",dir:"ltr"}).text("N").appendTo(welcome);
    $("<span>").text("+").appendTo(watermark);
    const sectionTitle=$("<div>").addClass("next-home-sectiontitle").appendTo(section);
    $("<h2>").text(ar?"وحدات النظام":"System modules").appendTo(sectionTitle);
    $("<span>").text(ar?"حسب الصلاحيات والتطبيقات المثبتة":"Based on permissions and installed apps").appendTo(sectionTitle);
    const grid=$("<div>").addClass("next-module-grid").appendTo(section);
    for(const [shell,mod] of entries){
      const data=homeModuleData(shell,mod);
      const tile=$("<button type='button'>").addClass("next-module-tile").attr("data-next-shell",shell).appendTo(grid);
      const icon=$("<span>").addClass("next-module-icon").appendTo(tile);
      if(Number.isInteger(data[4]))$("<img>",{src:themePath+"reference-icon"+data[4]+".svg",alt:"",width:48,height:48}).appendTo(icon);
      else icon.addClass("next-module-icon-copper").html(nativeModuleIcon(shell,mod,"lg"));
      const text=$("<span>").addClass("next-module-copy").appendTo(tile);
      $("<strong>").addClass("next-module-title").text(data[li]).appendTo(text);
      if(data[si])$("<small>").text(data[si]).appendTo(text);
      $("<span>").addClass("next-module-chevron").attr("aria-hidden","true").text(ar?"‹":"›").appendTo(tile);
      tile.on("click",()=>openHomeModule(shell));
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
