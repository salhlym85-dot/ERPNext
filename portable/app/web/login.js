'use strict';
const $=id=>document.getElementById(id);
let busy=false;
function showKey(show){
 $('key').type=show?'text':'password';
 $('toggle-key').setAttribute('aria-pressed',String(show));
 $('toggle-key').setAttribute('aria-label',show?'إخفاء مفتاح الدخول':'إظهار مفتاح الدخول');
}
$('toggle-key').onclick=()=>showKey($('key').type==='password');
function lock(value){
 busy=value;
 $('auth-form').setAttribute('aria-busy',String(value));
 for(const id of ['auth-submit','login','key','toggle-key'])$(id).disabled=value;
}
$('auth-form').onsubmit=async e=>{
 e.preventDefault();
 if(busy)return;
 const input={login:$('login').value,key:$('key').value.trim()};
 showKey(false);
 lock(true);
 $('login-status').textContent='جارٍ التحقق…';
 try{
  const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  const result=r.ok?await r.json():null;
  if(result?.ok===true){
   $('key').value='';
   location.replace(result.destination==='/developer'?'/developer':'/desk');
   return;
  }
  $('login-status').textContent=r.status>=500?'الخدمة غير متاحة مؤقتًا. حاول لاحقًا.':'اسم المستخدم أو مفتاح الدخول غير صحيح، أو تجاوزت حد المحاولات.';
 }catch{
  $('login-status').textContent='تعذر الاتصال بالنظام. تحقق من الاتصال وأعد المحاولة.';
 }
 lock(false);
};
