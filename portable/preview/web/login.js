'use strict';
document.getElementById('demo-login').addEventListener('submit',async e=>{
 e.preventDefault();const b=e.currentTarget.querySelector('button'),status=document.getElementById('login-status');b.disabled=true;status.textContent='جارٍ فتح مساحة الاختبار…';
 try{const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error(r.status===429?'بلغت البيئة حد الجلسات التجريبية، حاول لاحقًا.':'تعذّر بدء الجلسة');location.assign('/desk');}catch(e){status.textContent=e.message;b.disabled=false;}
});
