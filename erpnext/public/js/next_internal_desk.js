// GPL-3.0. NEXT V02 internal shell enhancements. Native document actions,
// permission checks, row virtualization, and print renderer remain authoritative.
(() => {
  "use strict";
  const ar=()=>String(document.documentElement.lang||"").toLowerCase().startsWith("ar");
  const phrase=(arabic,english)=>ar()?arabic:english;
  const route=()=>frappe.get_route?.()||[];
  const listRoute=r=>r[0]==="List"&&(!r[2]||String(r[2]).toLowerCase()==="list");
  const isCurrent=view=>listRoute(route())&&route()[1]===view.doctype&&view.page?.wrapper?.is(":visible");
  const has=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
  const safeFields=new Set(["name","customer","customer_name","supplier","supplier_name","party","party_name","posting_date","transaction_date","valid_till","due_date","status","workflow_state","currency","grand_total","rounded_total","total","net_total","outstanding_amount","paid_amount","received_amount","total_qty","project","company","employee","employee_name","item_code","item_name","warehouse","reference_name","reference_doctype"]);
  const fieldTypes=new Set(["Data","Link","Dynamic Link","Select","Date","Datetime","Time","Currency","Float","Int","Percent","Duration","Check","Read Only"]);
  function labelFor(df,key){return __(df?.label||String(key).replaceAll("_"," "));}
  function plainValue(value,df,doc){
    if(value===null||value===undefined||value==="")return "—";
    try {
      const rendered=frappe.format(value,df||{}, {inline:true},doc);
      return new DOMParser().parseFromString(String(rendered??""),"text/html").body.textContent.trim()||String(value);
    }catch{ return String(value); }
  }
  function rowName(row){return row?.querySelector(".list-row-checkbox[data-name]")?.dataset.name||null;}
  function nativeOpen(view,name){
    const checked=(view.data||[]).find(r=>r.name===name);
    if(!checked)return;
    const url=view.get_form_link?.(checked);
    if(typeof url==="string"&&url.startsWith("/desk/"))frappe.set_route(url);
    else frappe.set_route("Form",view.doctype,name);
  }
  async function preview(view,name,button){
    if(!isCurrent(view)||!frappe.model.can_read(view.doctype)||!name)return;
    button.prop("disabled",true);
    const dt=view.doctype;
    const d=new frappe.ui.Dialog({
      title:phrase("معاينة المستند","Document preview"),
      size:"large",fields:[{fieldtype:"HTML",fieldname:"next_preview_body"}]
    });
    d.$wrapper.addClass("next-record-preview-dialog");
    const body=d.get_field("next_preview_body").$wrapper;
    $("<div>").addClass("next-preview-loading").attr("role","status").text(phrase("جارٍ تحميل البيانات المصرح بها...","Loading authorized record data...")).appendTo(body);
    let dismissed=false;
    d.$wrapper.one("hidden.bs.modal.nextInternal",()=>{dismissed=true;});
    d.show();
    try{
      // frappe.client.get checks record permissions and applies field-level
      // read permissions. Never display arbitrary HTML or values from child
      // table fields which the authorized response did not contain.
      const response=await frappe.call("frappe.client.get",{doctype:dt,name});
      if(dismissed||!listRoute(route())||route()[1]!==dt)return;
      const doc=response.message;
      if(!doc||doc.name!==name||doc.doctype!==dt)throw Error("Invalid document response");
      const meta=frappe.get_meta(dt);
      body.empty();
      const header=$("<div>").addClass("next-preview-heading").appendTo(body);
      $("<span>").addClass("next-preview-heading-icon").html(frappe.utils.icon("file","lg")).appendTo(header);
      const headerText=$("<div>").appendTo(header);
      $("<small>").text(__(dt)).appendTo(headerText);
      $("<h3>").text(name).appendTo(headerText);
      const status=doc.status||doc.workflow_state||(meta.is_submittable?[__("Draft"),__("Submitted"),__("Cancelled")][doc.docstatus]:"");
      if(status)$("<span>").addClass("next-preview-state").text(__(String(status))).appendTo(header);
      const grid=$("<div>").addClass("next-preview-grid").appendTo(body);
      const names=[...new Set([...(view.columns||[]).map(c=>c.df?.fieldname).filter(Boolean),...safeFields])];
      let count=0;
      for(const key of names){
        if(key==="name"||!has(doc,key)||doc[key]===null||doc[key]===undefined||doc[key]==="")continue;
        const df=meta.fields?.find(f=>f.fieldname===key);
        if(!df||df.hidden||!fieldTypes.has(df.fieldtype))continue;
        if(!safeFields.has(key)&&!view.columns?.some(c=>c.df?.fieldname===key))continue;
        const field=$("<div>").addClass("next-preview-field").appendTo(grid);
        $("<small>").text(labelFor(df,key)).appendTo(field);
        $("<strong>").text(plainValue(doc[key],df,doc)).appendTo(field);
        if(++count>=16)break;
      }
      const itemField=meta.fields?.find(f=>f.fieldname==="items"&&f.fieldtype==="Table"&&!f.hidden);
      if(itemField&&Array.isArray(doc.items)&&doc.items.length){
        const keys=["item_code","item_name","qty","rate","amount"].filter(key=>doc.items.some(row=>has(row,key)));
        if(keys.length){
          const wrap=$("<section>").addClass("next-preview-items").appendTo(body);
          $("<h4>").text(phrase("بنود المستند","Document items")).appendTo(wrap);
          const scroller=$("<div>").addClass("next-preview-table-wrap").appendTo(wrap);
          const table=$("<table>").appendTo(scroller);
          const head=$("<tr>").appendTo($("<thead>").appendTo(table));
          const child=frappe.get_meta(itemField.options);
          const childField=k=>child?.fields?.find(f=>f.fieldname===k);
          keys.forEach(k=>$("<th>").text(labelFor(childField(k),k)).appendTo(head));
          const tbody=$("<tbody>").appendTo(table);
          for(const item of doc.items.slice(0,8)){
            const row=$("<tr>").appendTo(tbody);
            keys.forEach(k=>$("<td>").text(has(item,k)?plainValue(item[k],childField(k),item):"—").appendTo(row));
          }
          if(doc.items.length>8)$("<p>").text(phrase("تُعرض أول 8 بنود؛ افتح المستند لعرض البقية.","First 8 items; open the document for the complete list.")).appendTo(wrap);
        }
      }
      $("<p>").addClass("next-preview-note").text(phrase("للتعديل، السجل، المرفقات والمستندات المرتبطة، افتح السجل الأصلي.","Open the original record to edit, view activity, attachments and linked documents.")).appendTo(body);
      const actions=$("<div>").addClass("next-preview-actions").appendTo(body);
      const open=$("<button type='button'>").addClass("btn btn-primary").text(phrase("فتح المستند","Open record")).appendTo(actions);
      open.on("click",()=>{d.hide();nativeOpen(view,name);});
      if(!meta.issingle&&frappe.model.can_print(dt)&&frappe.model.can_print_docstatus(dt,doc.docstatus)){
        const print=$("<button type='button'>").addClass("btn btn-default").text(phrase("معاينة الطباعة","Print preview")).appendTo(actions);
        print.on("click",()=>{d.hide();frappe.route_options=null;frappe.set_route("print",dt,name);});
      }
    }catch(e){
      if(!dismissed)body.empty().append($("<p>").addClass("next-preview-error").text(phrase("تعذّر تحميل المعاينة. تحقق من الصلاحيات أو افتح المستند الأصلي.","Preview unavailable. Verify permissions or open the original record.")));
    }finally{button.prop("disabled",false);}
  }
  const bound=new WeakMap();
  function enhanceList(view,host){
    if(!view.$result?.length||!host?.length||!isCurrent(view)||!frappe.model.can_read(view.doctype))return;
    const module=frappe.get_meta(view.doctype)?.module;
    if(!Object.values(frappe.boot.module_sidebars||{}).some(m=>["erpnext","hrms"].includes(m.app)&&m.module===module))return;
    const prior=bound.get(view);
    if(prior?.bar?.[0]?.isConnected){prior.refresh();return;}
    if(prior){view.$result.off(".nextInternal");}
    const bar=$("<section>").addClass("next-list-recordbar");
    const text=$("<div>").addClass("next-recordbar-copy").appendTo(bar);
    $("<strong>").text(phrase("الوصول السريع للسجلات","Quick record access")).appendTo(text);
    const hint=$("<small>").attr("aria-live","polite").appendTo(text);
    const actions=$("<div>").addClass("next-recordbar-actions").appendTo(bar);
    const open=$("<button type='button'>").addClass("btn btn-default next-record-open").html(frappe.utils.icon("arrow-up-right","sm")).appendTo(actions);
    $("<span>").text(phrase("فتح السجل","Open record")).appendTo(open);
    const peek=$("<button type='button'>").addClass("btn btn-default next-record-preview").html(frappe.utils.icon("eye","sm")).appendTo(actions);
    $("<span>").text(phrase("معاينة","Preview")).appendTo(peek);
    let focusName=null,selectedName=null;
    function refresh(){
      if(!isCurrent(view)){open.prop("disabled",true);peek.prop("disabled",true);return;}
      const selected=view.get_checked_items?.(true)||[];
      const name=selected.length===1?selected[0]:selected.length===0?focusName:null;
      selectedName=(view.data||[]).some(row=>row.name===name)?name:null;
      hint.text(selectedName?selectedName:phrase("حدد صفاً للمعاينة أو انقر فوقه لفتحه.","Select one row to preview, or click a row to open it."));
      open.prop("disabled",!selectedName);peek.prop("disabled",!selectedName);
    }
    view.$result.on("change.nextInternal",".list-row-checkbox,.list-check-all",()=>queueMicrotask(refresh));
    view.$result.on("focusin.nextInternal",".list-row-container",e=>{
      focusName=rowName(e.currentTarget);refresh();
    });
    open.on("click",()=>{refresh();if(selectedName&&isCurrent(view))nativeOpen(view,selectedName);});
    peek.on("click",()=>{refresh();if(selectedName&&isCurrent(view))preview(view,selectedName,peek);});
    const flow=host.children(".sumou-native-flow");
    if(flow.length)flow.after(bar);else host.prepend(bar);
    bound.set(view,{bar,refresh});
    refresh();
  }
  function enhanceForm(frm){
    if(route()[0]!=="Form"||route()[1]!==frm?.doctype||!frm?.doc||!frm.form_wrapper?.is(":visible"))return;
    const host=frm.form_wrapper;
    const old=host.children(".next-form-shortcuts");
    if(frm.doc.__islocal||frm.meta.issingle){old.remove();return;}
    const tab=(frm.layout?.tabs||[]).find(t=>String(t.label||t.df?.label||"").toLowerCase()==="connections"&&t.tab_link?.is(":visible"));
    const timeline=frm.timeline?.timeline_wrapper;
    const buttons=[];
    if(tab) buttons.push(["waypoints",phrase("المستندات المرتبطة","Linked documents"),()=>tab.set_active()]);
    if(timeline?.length&&timeline.is(":visible"))buttons.push(["clock",phrase("السجل والنشاط","Activity history"),()=>timeline[0].scrollIntoView({block:"start",behavior:"auto"})]);
    if(typeof frm.print_doc==="function"&&frappe.model.can_print_doc(frm))buttons.push(["printer",phrase("معاينة الطباعة","Print preview"),()=>frm.print_doc()]);
    if(!buttons.length){old.remove();return;}
    const key=JSON.stringify([frm.doctype,frm.doc.name,frm.doc.docstatus,ar(),buttons.map(b=>b[0])]);
    if(old.length===1&&old.attr("data-next-form-actions")===key)return;
    old.remove();
    const bar=$("<section>").addClass("next-form-shortcuts").attr("data-next-form-actions",key);
    const info=$("<span>").addClass("next-form-shortcuts-label").text(phrase("إجراءات المستند","Document actions")).appendTo(bar);
    for(const [icon,label,action] of buttons){
      const b=$("<button type='button'>").addClass("btn btn-default").attr("data-next-form-action",icon).html(frappe.utils.icon(icon,"sm")).appendTo(bar);
      $("<span>").text(label).appendTo(b);
      b.on("click",()=>{if(window.cur_frm===frm&&route()[0]==="Form"&&frm.doc.name===route().slice(2).join("/"))action();});
    }
    const flow=host.children(".sumou-native-flow");
    if(flow.length)flow.after(bar);else host.prepend(bar);
  }
  // NEXT V02 context header, proof candidate; merge only after real browser validation.
  let contextBand=null;
  function ensureContextBand(r){
   const pages=window.frappe?.container?.page;
   const eligible=['List','Form','Tree','query-report','Report','Report Builder'].includes(r[0]);
   const head=eligible&&pages?$(pages).find('.page-head:visible').first():$();
   if(!head.length||matchMedia('(max-width: 991px)').matches){
     if(contextBand?.parent().length)contextBand.detach();
     document.body.classList.remove('next-has-context-band');
     return;
   }
   if(!contextBand){
     contextBand=$('<nav>').addClass('next-context-band').attr('aria-label',phrase('شريط الأدوات العام','Global tools'));
     const identity=$('<div>').addClass('next-context-identity').appendTo(contextBand);
     const home=$('<button type="button">').addClass('next-context-home').attr('aria-label',phrase('مساحة العمل','Workspace')).appendTo(identity);
     $('<img>',{src:'/assets/erpnext/images/next-theme/next-mark.svg',alt:'NEXT ERP',width:34,height:34}).appendTo(home);
     home.on('click',()=>frappe.set_route(''));
     const words=$('<div>').appendTo(identity);
     $('<strong>').text(phrase('مركز الأعمال','Business center')).appendTo(words);
     $('<small>').addClass('next-context-company').appendTo(words);
     if(frappe.boot.desk_settings.search_bar){
       const search=$('<button type="button">').addClass('next-context-search navbar-modal-search-mobile').appendTo(contextBand);
       $('<span>').html(frappe.utils.icon('search','sm')).appendTo(search);
       $('<span>').text(phrase('ابحث في السجلات والإجراءات والوحدات','Search records, actions, and modules')).appendTo(search);
       $('<kbd>').text(frappe.utils.is_mac()?'⌘K':'Ctrl K').appendTo(search);
     }
     const tools=$('<div>').addClass('next-context-tools').appendTo(contextBand);
     if(frappe.boot.desk_settings.notifications&&frappe.session.user!=='Guest'&&frappe.ui.sidebar_panels?.toggle){
       const button=$('<button type="button">').addClass('next-context-icon sidebar-notification').attr('aria-label',phrase('الإشعارات','Notifications')).attr('aria-expanded','false').html(frappe.utils.icon('bell','sm')).appendTo(tools);
       const count=Number(frappe.boot.notification_unread_count)||0;
       $('<span>').addClass('notification-count next-context-badge').toggleClass('hidden',!count).attr('aria-live','polite').text(count>99?'99+':String(count)).appendTo(button);
       button.on('click',()=>frappe.ui.sidebar_panels.toggle('notifications'));
     }
     if(frappe.app.sidebar?.create_user_menu){
       const menu=$('<div>').addClass('next-context-profile').appendTo(tools);
       const button=$('<button type="button">').addClass('next-context-avatar').attr('aria-label',phrase('حسابي','My account')).html(frappe.avatar(frappe.session.user,'avatar-medium')).appendTo(menu);
       frappe.app.sidebar.create_user_menu({parent:menu,button,side:'bottom',align:'end'});
     }
   }
   const company=frappe.defaults?.get_user_default('Company')||'';
   contextBand.find('.next-context-company').text(company);
   if(contextBand.parent()[0]!==head[0])head.prepend(contextBand);
   document.body.classList.add('next-has-context-band');
  }
  let frame=null,observer=null,observed=null;
  function stop(){observer?.disconnect();observer=null;observed=null;}
  function apply(){
    const r=route();
    ensureContextBand(r);
    const internal=!["","desktop"].includes(String(r[0]||"").toLowerCase());
    document.body.classList.toggle("next-internal-desk",internal);
    if(!listRoute(r)){stop();if(r[0]==="Form"&&window.cur_frm)enhanceForm(window.cur_frm);return;}
    const page=frappe.container?.page,view=window.cur_list;
    const host=view?.page?.main?.parent();
    if(view?.doctype===r[1]&&host?.length&&page?.contains(host[0])&&host.is(":visible")&&view.$result?.length){
      stop();enhanceList(view,host);return;
    }
    if(!page||observed===page)return;
    stop();observed=page;observer=new MutationObserver(schedule);
    observer.observe(page,{childList:true,subtree:true});
  }
  function schedule(){if(frame===null)frame=requestAnimationFrame(()=>{frame=null;apply();});}
  function changed(){stop();schedule();}
  function init(){
    if(window.__nextInternalDesk)return;
    window.__nextInternalDesk=true;
    $(document).on("page-change.nextInternal",changed);
    $(document).on("form-refresh.nextInternal",(_e,frm)=>requestAnimationFrame(()=>{enhanceForm(frm);schedule();}));
    matchMedia("(max-width: 991px)").addEventListener("change",changed);
    frappe.router.on("change",changed);
    schedule();
  }
  $(document).on("app_ready.nextInternal",init);
  if(frappe.app?.sidebar&&frappe.router?.on)init();
})();