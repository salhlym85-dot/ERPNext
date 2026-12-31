// Preview adaptation of NEXT's approved native Vertical Cut.
// Some browsers report an inactive ViewTransition during refresh/new tabs.
// A skipped/aborted animation must never break the real login navigation.
(() => {
 'use strict';
 const cut='next-login-cut',reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 function path(url){try{const x=new URL(url);return x.origin===location.origin?x.pathname:null;}catch{return null;}}
 function expected(e){return e?.name==='AbortError'||e?.name==='InvalidStateError'||String(e?.message).includes('ViewTransition opt-in disabled');}
 // Chromium can reject the navigation transition before the pagereveal
 // callback when the destination is a non-opted-in document. Suppress
 // only that documented cancellation, never unrelated promise failures.
 addEventListener('unhandledrejection',e=>{
  if(e.reason?.name==='InvalidStateError'&&String(e.reason?.message).includes('ViewTransition opt-in disabled'))e.preventDefault();
 });
 function select(vt,from,to){
  if(!vt)return;
  // All three promises may reject on a browser-cancelled cross-document
  // transition (including logout or opening a non-opted-in print tab).
  for(const stage of [vt.ready,vt.updateCallbackDone,vt.finished])stage?.catch(e=>{if(!expected(e))throw e;});
  const a=path(from),b=path(to);
  try{
   if((a==='/login'||a==='/login/')&&(b==='/desk'||b?.startsWith('/desk/'))&&!reduced()&&vt.types?.add)vt.types.add(cut);
   else vt.skipTransition();
  }catch(e){if(!expected(e))throw e;}
 }
 addEventListener('pageswap',e=>select(e.viewTransition,e.activation?.from?.url,e.activation?.entry?.url));
 addEventListener('pagereveal',e=>select(e.viewTransition,window.navigation?.activation?.from?.url,location.href));
})();
