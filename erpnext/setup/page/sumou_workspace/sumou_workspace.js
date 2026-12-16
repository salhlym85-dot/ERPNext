// GPL-3.0: SUMOU workflow workspace. All document reads and mutations use Frappe.
(() => {
	const d = (type, en, ar, company = true, extra = {}) => ({type, en, ar, company, ...extra});
	const report = (type, en, ar, permission) => ({type, en, ar, report: true, permission});
	const modules = [
		{key:"sales", icon:"↗", en:"Sales", ar:"المبيعات", desc:["Enquiry to payment", "من الطلب إلى التحصيل"], stages:[
			d("Opportunity","Customer enquiries","طلبات عروض الأسعار",true,{party:"party_name",status:true}),
			d("Quotation","Quotations","عروض الأسعار",true,{party:"party_name",status:true,total:true}),
			d("Sales Order","Sales orders","أوامر البيع",true,{party:"customer",status:true,total:true}),
			d("Delivery Note","Deliveries","التسليمات",true,{party:"customer",status:true,total:true}),
			d("Sales Invoice","Invoices","الفواتير",true,{party:"customer",status:true,total:true}),
			d("Payment Entry","Receipts","التحصيلات",true,{filters:{payment_type:"Receive"},party:"party",status:true})
		], masters:[d("Customer","Customers","العملاء",false),d("Item","Products","المنتجات",false)], reports:[report("Accounts Receivable","Receivables","أعمار الديون","Sales Invoice"),report("Sales Register","Sales register","سجل المبيعات","Sales Invoice")]},
		{key:"purchase",icon:"↙",en:"Purchases",ar:"المشتريات",desc:["Request to supplier payment","من الطلب إلى السداد"],stages:[
			d("Material Request","Purchase requests","طلبات الشراء",true,{filters:{material_request_type:"Purchase"}}),
			d("Request for Quotation","Supplier RFQs","طلبات عروض الموردين"),
			d("Supplier Quotation","Supplier quotations","عروض الموردين"),
			d("Purchase Order","Purchase orders","أوامر الشراء",true,{party:"supplier",status:true,total:true}),
			d("Purchase Receipt","Receipts","استلام المواد",true,{party:"supplier",status:true,total:true}),
			d("Purchase Invoice","Supplier bills","فواتير الموردين",true,{party:"supplier",status:true,total:true}),
			d("Payment Entry","Payments","المدفوعات",true,{filters:{payment_type:"Pay"},party:"party",status:true})
		],masters:[d("Supplier","Suppliers","الموردون",false),d("Item","Products","المنتجات",false)],reports:[report("Accounts Payable","Payables","أعمار المستحقات","Purchase Invoice"),report("Purchase Register","Purchase register","سجل المشتريات","Purchase Invoice")]},
		{key:"inventory",icon:"▦",en:"Inventory",ar:"المخزون",desc:["Receive, transfer and deliver","استلام وتحويل وتسليم"],stages:[
			d("Purchase Receipt","Receipts","الاستلام"),d("Stock Entry","Stock movements","حركات المخزون"),d("Delivery Note","Deliveries","التسليمات"),d("Stock Reconciliation","Stock counts","الجرد والتسويات")
		],masters:[d("Item","Products","المنتجات",false),d("Warehouse","Warehouses","المستودعات")],reports:[report("Stock Balance","Stock balance","رصيد المخزون","Item"),report("Stock Ledger","Stock ledger","دفتر المخزون","Item")]},
		{key:"finance",icon:"≋",en:"Accounting",ar:"المحاسبة",desc:["Post, reconcile and report","ترحيل وتسوية وتقارير"],stages:[
			d("Sales Invoice","Receivables","فواتير العملاء",true,{party:"customer",status:true,total:true}),
			d("Purchase Invoice","Payables","فواتير الموردين",true,{party:"supplier",status:true,total:true}),
			d("Payment Entry","Payments","سندات القبض والصرف",true,{party:"party",status:true}),
			d("Journal Entry","Journal entries","القيود اليومية"),
			d("Bank Transaction","Bank transactions","الحركات البنكية",true,{status:true})
		],masters:[d("Account","Chart of accounts","دليل الحسابات"),d("Cost Center","Cost centers","مراكز التكلفة")],reports:[report("General Ledger","General ledger","الأستاذ العام","Account"),report("Trial Balance","Trial balance","ميزان المراجعة","Account"),report("Balance Sheet","Balance sheet","المركز المالي","Account"),report("Profit and Loss Statement","Profit and loss","قائمة الدخل","Account"),report("Cash Flow","Cash flow","التدفقات النقدية","Account")]},
		{key:"expenses",icon:"−",en:"Expenses",ar:"المصروفات",desc:["Bills and manual disbursements","الفواتير والصرف اليدوي"],stages:[
			d("Purchase Invoice","Supplier bills","فواتير المصروفات والموردين",true,{party:"supplier",status:true,total:true}),
			d("Payment Entry","Outgoing payments","المدفوعات الصادرة",true,{filters:{payment_type:"Pay"},party:"party",status:true}),
			d("Journal Entry","Manual entries","القيود اليدوية")
		],masters:[],reports:[report("General Ledger","Expense account ledger","الأستاذ العام لحسابات المصروفات","Account")]},
		{key:"projects",icon:"◇",en:"Projects",ar:"المشاريع",desc:["Contracts, projects and time","العقود والمشاريع والوقت"],stages:[d("Contract","Contracts","العقود",false),d("Project","Projects","المشاريع",true,{party:"customer",status:true}),d("Timesheet","Timesheets","ساعات العمل")],masters:[],reports:[report("Project Summary","Project summary","ملخص المشاريع","Project")]},
		{key:"assets",icon:"▤",en:"Assets",ar:"الأصول",desc:["Register and maintain assets","تسجيل الأصول وصيانتها"],stages:[d("Asset","Fixed assets","الأصول الثابتة",true,{status:true}),d("Asset Maintenance","Maintenance","الصيانة")],masters:[],reports:[]}
	];
	const labels = {
		home:["Applications","التطبيقات"], company:["Company","الشركة"], all:["All permitted companies","جميع الشركات المسموح بها"],
		start:["Work through each stage from the originating document. Native Create actions carry linked records forward.","ابدأ من المستند الأصلي واستخدم إجراءات الإنشاء المرتبطة للانتقال إلى الخطوة التالية."],
		overview:["Business workspace","مساحة العمل"], select:["Choose a work area","اختر دورة العمل"], stages:["Workflow stages","مراحل العمل"],
		records:["Documents","المستندات"], search:["Search document ID","بحث برقم المستند"], refresh:["Refresh","تحديث"], new:["New","جديد"], open:["Open full list","فتح القائمة الكاملة"],
		prev:["Previous","السابق"], next:["Next","التالي"], loading:["Loading records…","جاري تحميل المستندات…"], empty:["No matching records","لا توجد مستندات مطابقة"],
		error:["Unable to load records. Check permissions or refresh.","تعذر تحميل المستندات. تحقق من الصلاحيات أو أعد التحديث."],
		id:["Document","المستند"], party:["Party","الطرف"], status:["Status","الحالة"], updated:["Updated","آخر تحديث"], total:["Total","الإجمالي"],
		master:["Master data","البيانات الأساسية"], reports:["Reports","التقارير"], draft:["Draft","مسودة"], submitted:["Submitted","معتمد"], cancelled:["Cancelled","ملغى"],
		scope:["Records are filtered by company where supported; master data follows access permissions.","تُصفّى المستندات حسب الشركة حيثما ينطبق؛ البيانات الأساسية حسب الصلاحيات."],
		access:["No accessible applications","لا توجد تطبيقات متاحة"], note:["This area uses native bills, payments and journals; it is not yet a dedicated expense-claim workflow.","تستخدم هذه الشاشة فواتير الموردين والمدفوعات والقيود الأصلية؛ ليست بعد دورة مطالبات مصروفات مستقلة."],
		service:["For services, invoice from the approved order when delivery is not required.","للخدمات، يمكن إصدار الفاتورة من الأمر المعتمد عندما لا يلزم التسليم المخزني."]
	};
	const PAGE_SIZE=20;
	const masterTypes=new Set(["Customer","Supplier","Item","Warehouse","Account","Cost Center","Asset Maintenance"]);
	function el(tag, cls, text) {
		const n=document.createElement(tag);
		if(cls) n.className=cls;
		if(text !== undefined && text !== null) n.textContent=String(text);
		return n;
	}
	function button(text, cls, fn) {
		const n=el("button",cls,text);n.type="button";n.addEventListener("click",fn);return n;
	}
	function canRead(dt) {return frappe.session.user==="Administrator" || frappe.model.can_read(dt);}
	function canCreate(dt) {return frappe.session.user==="Administrator" || frappe.model.can_create(dt);}
	function api(doctype, fields, filters, limit, offset=0) {
		return frappe.xcall("frappe.client.get_list",{doctype, fields, filters, order_by:"modified desc",limit_start:offset,limit_page_length:limit});
	}
	class Workspace {
		constructor(page) {
			this.page=page;this.ar=(frappe.boot.lang || "").startsWith("ar");
			this.company=frappe.defaults.get_user_default("company") || "";
			this.active=null;this.stage=null;this.offset=0;this.query="";this.seq=0;
			this.root=el("div","sumou-workspace");this.page.main.empty().append(this.root);
			this.companies=[];this.companyError=false;this.render();this.loadCompanies();
		}
		t(key){return labels[key][this.ar?1:0];}
		name(item){return this.ar?item.ar:item.en;}
		allowed(m){return m.stages.some(s=>canRead(s.type));}
		async loadCompanies(){
			if(!canRead("Company"))return;
			try {this.companies=await api("Company",["name"],{},100);if(this.company && !this.companies.some(x=>x.name===this.company))this.companies.unshift({name:this.company});}
			catch(e){this.companyError=true;}
			this.render();
		}
		selectModule(m){this.active=m;this.stage=m?m.stages.find(s=>canRead(s.type)):null;this.offset=0;this.query="";this.render();}
		selectStage(s){this.stage=s;this.offset=0;this.query="";this.render();}
		filter(s){return {...(s.filters||{}),...(s.company&&this.company?{company:this.company}:{})};}
		fullList(s){frappe.route_options=this.filter(s);frappe.set_route("List",s.type);}
		newRecord(s){if(canCreate(s.type))frappe.new_doc(s.type,this.filter(s));}
		openReport(s){if(canRead(s.permission)){frappe.route_options=this.company?{company:this.company}:{};frappe.set_route("query-report",s.type);}}
		render(){
			this.seq++;this.root.replaceChildren();this.root.dir=this.ar?"rtl":"ltr";
			const header=el("header","sw-header");const identity=el("div","sw-brand");
			identity.append(el("span","sw-mark","S"),el("div","sw-name","SUMOU ERP"));
			const controls=el("div","sw-controls");
			const select=el("select","sw-select");select.setAttribute("aria-label",this.t("company"));
			const opt=el("option","",this.t("all"));opt.value="";select.append(opt);
			const choices=this.companies.slice();if(this.company&&!choices.some(c=>c.name===this.company))choices.push({name:this.company});
			choices.forEach(c=>{const o=el("option","",c.name);o.value=c.name;select.append(o);});select.value=this.company;
			select.addEventListener("change",()=>{this.company=select.value;this.offset=0;this.render();});
			controls.append(select,button(this.ar?"English":"العربية","sw-btn sw-ghost",()=>{this.ar=!this.ar;this.render();}));
			header.append(identity,controls);this.root.append(header);
			const nav=el("nav","sw-nav");nav.setAttribute("aria-label",this.t("home"));
			nav.append(button(this.t("home"),"sw-nav-btn"+(!this.active?" active":""),()=>this.selectModule(null)));
			modules.filter(m=>this.allowed(m)).forEach(m=>nav.append(button(this.name(m),"sw-nav-btn"+(this.active===m?" active":""),()=>this.selectModule(m))));
			this.root.append(nav);
			const body=el("main","sw-body");this.root.append(body);
			if(!this.active){const hero=el("section","sw-hero");hero.append(el("div","sw-kicker","SUMOU / OPERATIONS"),el("h2","",this.t("overview")),el("p","",this.t("select")));body.append(hero);
				const cards=el("div","sw-apps");modules.filter(m=>this.allowed(m)).forEach(m=>{const b=button("","sw-app",()=>this.selectModule(m));b.append(el("span","sw-app-icon",m.icon),el("strong","",this.name(m)),el("span","sw-muted",m.desc[this.ar?1:0]),el("span","sw-app-arrow",this.ar?"←":"→"));cards.append(b);});body.append(cards);if(!cards.children.length)body.append(el("p","sw-muted",this.t("access")));return;}
			const m=this.active;const title=el("div","sw-heading");const text=el("div");text.append(el("div","sw-kicker",this.t("overview")),el("h2","",this.name(m)),el("p","sw-muted",m.desc[this.ar?1:0]));title.append(text);body.append(title);
			const flow=el("section","sw-flow");flow.append(el("h3","",this.t("stages")));const steps=el("div","sw-steps");
			m.stages.filter(s=>canRead(s.type)).forEach((s,i)=>{const b=button("","sw-step"+(this.stage===s?" active":""),()=>this.selectStage(s));b.append(el("span","sw-step-num",String(i+1).padStart(2,"0")),el("span","",this.name(s)));steps.append(b);});flow.append(steps,el("p","sw-help",this.t("start")));if(m.key==="sales")flow.append(el("p","sw-help",this.t("service")));if(m.key==="expenses")flow.append(el("p","sw-help",this.t("note")));body.append(flow);
			const links=el("div","sw-links");for(const [key,items] of [["master",m.masters],["reports",m.reports]]){const visible=items.filter(x=>canRead(x.report?x.permission:x.type));if(!visible.length)continue;const row=el("div","sw-link-group");row.append(el("span","sw-muted",this.t(key)));visible.forEach(x=>row.append(button(this.name(x),"sw-btn"+(this.stage===x?" sw-selected":""),()=>x.report?this.openReport(x):this.selectStage(x))));links.append(row);}body.append(links);
			if(!this.stage)return;
			const s=this.stage;const card=el("section","sw-records");const top=el("div","sw-record-head");const h=el("div");h.append(el("div","sw-kicker",this.t("records")),el("h3","",this.name(s)));top.append(h);
			const actions=el("div","sw-actions");if(canCreate(s.type))actions.append(button("+ "+this.t("new"),"sw-btn sw-primary",()=>this.newRecord(s)));actions.append(button(this.t("open"),"sw-btn",()=>this.fullList(s)),button(this.t("refresh"),"sw-btn",()=>this.load()));top.append(actions);card.append(top);
			const form=el("form","sw-search");const input=el("input","sw-input");input.type="search";input.placeholder=this.t("search");input.setAttribute("aria-label",this.t("search"));input.value=this.query;const submit=el("button","sw-btn",this.t("search"));submit.type="submit";form.append(input,submit);form.addEventListener("submit",e=>{e.preventDefault();this.query=input.value.trim();this.offset=0;this.load();});card.append(form);
			this.results=el("div","sw-results");card.append(this.results,el("p","sw-footnote",this.t("scope")));body.append(card);this.load();
		}
		async load(){
			const s=this.stage, dest=this.results;if(!s||!dest)return;
			const token=++this.seq;dest.replaceChildren(el("p","sw-message",this.t("loading")));
			const filters=this.filter(s);if(this.query)filters.name=["like","%"+this.query+"%"];
			const fields=["name","modified","docstatus"];if(s.party)fields.push(s.party);if(s.status)fields.push("status");if(s.total)fields.push("grand_total","currency");
			try{
				const rows=await api(s.type,fields,filters,PAGE_SIZE+1,this.offset);
				if(token!==this.seq)return;
				if(!Array.isArray(rows))throw new Error("Unexpected response");
				dest.replaceChildren();const more=rows.length>PAGE_SIZE;const visible=rows.slice(0,PAGE_SIZE);
				if(!visible.length)dest.append(el("p","sw-message",this.t("empty")));
				else {
					const scroll=el("div","sw-table-wrap"),table=el("table","sw-table"),head=el("thead"),hr=el("tr");
					["id",...(s.party?["party"]:[]),"status",...(s.total?["total"]:[]),"updated"].forEach(k=>hr.append(el("th","",this.t(k))));head.append(hr);table.append(head);
					const tbody=el("tbody");visible.forEach(r=>{const tr=el("tr");const id=el("td");id.append(button(r.name,"sw-doc",()=>frappe.set_route("Form",s.type,r.name)));tr.append(id);if(s.party)tr.append(el("td","",r[s.party]||"—"));
						const status=el("td");const state=r.status?__(r.status):masterTypes.has(s.type)?"—":this.t(r.docstatus===2?"cancelled":r.docstatus===1?"submitted":"draft");status.append(el("span","sw-badge "+(r.docstatus===2?"cancel":r.docstatus===1?"posted":""),state));tr.append(status);
						if(s.total)tr.append(el("td","sw-amount",r.grand_total==null?"—":format_currency(r.grand_total,r.currency)));tr.append(el("td","sw-muted",r.modified?frappe.datetime.str_to_user(r.modified.split(" ")[0]):"—"));tbody.append(tr);
					});table.append(tbody);scroll.append(table);dest.append(scroll);
				}
				const pager=el("div","sw-pager");const prev=button(this.t("prev"),"sw-btn",()=>{this.offset=Math.max(0,this.offset-PAGE_SIZE);this.load();});prev.disabled=this.offset===0;const next=button(this.t("next"),"sw-btn",()=>{this.offset+=PAGE_SIZE;this.load();});next.disabled=!more;pager.append(prev,el("span","sw-muted",visible.length?String(this.offset+1)+"–"+String(this.offset+visible.length):"0"),next);dest.append(pager);
			}catch(e){if(token===this.seq)dest.replaceChildren(el("p","sw-message",this.t("error")));}
		}
	}
	frappe.pages["sumou-workspace"].on_page_load=function(wrapper){
		const page=frappe.ui.make_app_page({parent:wrapper,title:"SUMOU ERP",single_column:true});
		wrapper.sumou=new Workspace(page);
	};
	frappe.pages["sumou-workspace"].on_page_show=function(wrapper){if(wrapper.sumou?.stage)wrapper.sumou.load();};
})();
