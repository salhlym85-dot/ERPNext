'use strict';
const $=id=>document.getElementById(id);
let busy=false,language='ar',statusKey='';
const copy={
 ar:{heading:'تسجيل الدخول',welcome:'مرحبًا بك مجددًا في مساحة أعمالك',name:'اسم المستخدم',key:'مفتاح الدخول',hint:'من 3 إلى 40 حرفًا، يبدأ بحرف إنجليزي صغير',help:'للحصول على حساب أو استعادة الوصول، تواصل مع مسؤول منشأتك.',show:'إظهار مفتاح الدخول',hide:'إخفاء مفتاح الدخول',checking:'جارٍ التحقق…',unavailable:'الخدمة غير متاحة مؤقتًا. حاول لاحقًا.',invalid:'اسم المستخدم أو مفتاح الدخول غير صحيح، أو تجاوزت حد المحاولات.',network:'تعذر الاتصال بالنظام. تحقق من الاتصال وأعد المحاولة.',change:'التبديل إلى الإنجليزية',target:'EN'},
 en:{heading:'Sign in',welcome:'Welcome back to your workspace',name:'Username',key:'Access key',hint:'3–40 characters, starting with a lowercase English letter',help:'For an account or to recover access, contact your organization administrator.',show:'Show access key',hide:'Hide access key',checking:'Verifying…',unavailable:'The service is temporarily unavailable. Try again later.',invalid:'Invalid username or access key, or too many attempts.',network:'Unable to connect. Check your connection and try again.',change:'Switch to Arabic',target:'عربي'}
};
function setStatus(value){statusKey=value;$('login-status').textContent=copy[language][value]??'';}
function applyLanguage(){const t=copy[language];document.documentElement.lang=language;document.documentElement.dir=language==='en'?'ltr':'rtl';document.title='NEXT ERP | '+t.heading;$('login-heading').textContent=t.heading;$('login-welcome').textContent=t.welcome;document.querySelector('label[for=login]').textContent=t.name;document.querySelector('label[for=key]').textContent=t.key;$('login').title=t.hint;$('login-submit-text').textContent=t.heading;document.querySelector('.help').textContent=t.help;$('login-language').title=t.change;$('login-language').setAttribute('aria-label',t.change);$('login-language').querySelector('span').textContent=t.target;$('toggle-key').setAttribute('aria-label',$('key').type==='password'?t.show:t.hide);setStatus(statusKey);}
$('login-language').onclick=()=>{if(busy)return;language=language==='ar'?'en':'ar';applyLanguage();};

function showKey(show){
 $('key').type=show?'text':'password';
 $('toggle-key').setAttribute('aria-pressed',String(show));
 $('toggle-key').setAttribute('aria-label',show?copy[language].hide:copy[language].show);
}
$('toggle-key').onclick=()=>showKey($('key').type==='password');
function lock(value){
 busy=value;
 $('auth-form').setAttribute('aria-busy',String(value));
 for(const id of ['auth-submit','login','key','toggle-key','login-language'])$(id).disabled=value;
}
$('auth-form').onsubmit=async e=>{
 e.preventDefault();
 if(busy)return;
 const input={login:$('login').value,key:$('key').value.trim()};
 showKey(false);
 lock(true);
 setStatus('checking');
 try{
  const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  const result=r.ok?await r.json():null;
  if(result?.ok===true){
   $('key').value='';
   location.replace(result.destination==='/developer'?'/developer':'/desk');
   return;
  }
  setStatus(r.status>=500?'unavailable':'invalid');
 }catch{
  setStatus('network');
 }
 lock(false);
};
