// Native same-origin cross-document view transition only for login -> desk.
// It neither intercepts sign-in nor introduces timers, credentials, or redirects.
(() => {
  "use strict";
  const cut="next-login-cut";
  const reduced=()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function urlPath(url){
    try {const value=new URL(url);return value.origin===location.origin?value.pathname:null;}
    catch {return null;}
  }
  function eligible(from,to){
    const source=urlPath(from),destination=urlPath(to);
    return (source==="/login"||source==="/login/")&&
      (destination==="/desk"||destination?.startsWith("/desk/"))&&!reduced();
  }
  function select(vt,from,to){
    if(!vt)return;
    if(eligible(from,to)&&vt.types?.add)vt.types.add(cut);
    else vt.skipTransition();
  }
  window.addEventListener("pageswap",event=>{
    select(event.viewTransition,event.activation?.from?.url,event.activation?.entry?.url);
  });
  window.addEventListener("pagereveal",event=>{
    select(event.viewTransition,window.navigation?.activation?.from?.url,location.href);
  });
})();
