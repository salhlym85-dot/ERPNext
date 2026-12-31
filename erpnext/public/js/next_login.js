// Visual shell only. No submit interception, no auth data/storage, no signup
// enablement, and no delay of Frappe's successful authentication redirect.
(() => {
  "use strict";
  function isLogin(path) {return path==="/login"||path==="login"||path==="/login/";}
  function enhance(){
    if(!isLogin(location.pathname)||!document.body)return;
    const body=document.body;
    if(body.getAttribute("frappe-session-status")==="logged-in")return;
    const page=body.querySelector("#page-login")||body;
    const wrapper=page.querySelector(".page-content-wrapper");
    const main=wrapper?.querySelector("main");
    if(!wrapper||!main||!main.querySelector(".for-login .form-login"))return;
    if(wrapper.querySelector(".next-login-brand-panel"))return;
    const ar=(document.documentElement.lang||"").toLowerCase().startsWith("ar");
    const brand=document.createElement("aside");
    brand.className="next-login-brand-panel";
    brand.setAttribute("aria-label",ar?"هوية NEXT ERP":"NEXT ERP identity");
    const logo=document.createElement("div");logo.className="next-login-brand";
    const mark=document.createElement("img");mark.src="/assets/erpnext/images/next-theme/next-mark.svg";mark.alt="";mark.width=70;mark.height=70;
    const wordmark=document.createElement("strong");wordmark.dir="ltr";wordmark.append("NEXT ");
    const erp=document.createElement("span");erp.textContent="ERP";wordmark.append(erp);logo.append(mark,wordmark);
    const story=document.createElement("div");story.className="next-login-brand-story";
    const kicker=document.createElement("div");kicker.className="next-login-kicker";kicker.textContent=ar?"مساحة أعمال متكاملة":"ONE CONNECTED WORKSPACE";
    const h=document.createElement("h1");h.append(ar?"عملك مترابط.":"Business in sync.",document.createElement("br"),ar?"قراراتك أوضح.":"Decisions made clear.");
    const p=document.createElement("p");p.textContent=ar?"المبيعات والمشتريات، المحاسبة، الموارد البشرية والمشاريع في نظام واحد.":"Sales, purchasing, finance, people and projects, together in one system.";
    story.append(kicker,h,p);
    const foot=document.createElement("div");foot.className="next-login-brand-foot";foot.textContent=ar?"مساحة العمل الخاصة بك":"Your business workspace";
    brand.append(logo,story,foot);wrapper.append(brand);
    body.classList.add("next-login-split");
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",enhance,{once:true});
  else enhance();
})();
