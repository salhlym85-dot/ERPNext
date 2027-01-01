import os,sys
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(ignore_https_errors=True,viewport={'width':1440,'height':900})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(sys.argv[1].rstrip('/')+'/')
 page.locator('#login').fill('platform-developer');page.locator('#key').fill(os.environ['NEXT_LAB_TEST_KEY']);page.locator('#auth-submit').click()
 expect(page.locator('.modulegrid .app-icon')).to_have_count(22,timeout=60000)
 expect(page.locator('#platform-management-entry')).to_be_visible()
 expect(page.get_by_text('مساحة اختبار خاصة بالمطور · بيانات اصطناعية لا تخص أي عميل.')).to_be_visible()
 if os.getenv('NEXT_LAB_SCREENSHOT'):page.screenshot(path=os.environ['NEXT_LAB_SCREENSHOT'])
 # Deterministic slow real reads: user chooses several modules before the first response.
 page.evaluate("""()=>{const original=window.fetch.bind(window);window.__slowPath='/api/sales-list';window.__slowSeen=0;window.__releaseRead=null;window.__failPath='';window.fetch=async(...args)=>{const r=await original(...args);if(typeof args[0]==='string'&&args[0]===window.__slowPath){window.__slowSeen++;await new Promise(resolve=>window.__releaseRead=resolve);}if(args[0]===window.__failPath)return new Response(JSON.stringify({error:'test transport failure'}),{status:503,headers:{'Content-Type':'application/json'}});return r;}}""")
 page.locator('.modulegrid [data-view=sales]').click()
 expect(page.locator('#screen')).to_have_attribute('aria-busy','true')
 page.locator('.modulegrid [data-view=purchases]').click()
 page.locator('.modulegrid [data-view=inventory]').click()
 page.wait_for_function('typeof window.__releaseRead==="function"');page.evaluate('window.__releaseRead();window.__releaseRead=null')
 expect(page.get_by_role('heading',name='المخزون والجرد',exact=True)).to_be_visible(timeout=6000)
 assert page.evaluate('window.__slowSeen')==1
 # Refresh from the inventory screen while a real request is deliberately slow.
 page.evaluate("window.__slowPath='/api/inventory';window.__slowSeen=0")
 page.locator('#refresh').click();expect(page.locator('#screen')).to_have_attribute('aria-busy','true')
 page.locator('.rail [data-view=accounting]').click()
 page.wait_for_function('typeof window.__releaseRead==="function"');page.evaluate('window.__releaseRead();window.__releaseRead=null')
 expect(page.get_by_role('heading',name='المحاسبة',exact=True)).to_be_visible(timeout=8000)
 assert page.evaluate('window.__slowSeen')==1
 # A failing first read must not discard the later explicitly chosen screen.
 page.evaluate("window.__slowPath='/api/purchase-list';window.__failPath='/api/purchase-list';window.__slowSeen=0")
 page.locator('.rail [data-view=purchases]').click();expect(page.locator('#screen')).to_have_attribute('aria-busy','true')
 page.locator('.rail [data-view=contacts]').click()
 page.wait_for_function('typeof window.__releaseRead==="function"');page.evaluate('window.__releaseRead();window.__releaseRead=null')
 expect(page.get_by_role('heading',name='العملاء والموردون',exact=True)).to_be_visible(timeout=8000)
 assert page.evaluate('window.__slowSeen')==1
 page.evaluate("window.__slowPath='';window.__failPath=''")
 print('PASS: latest navigation, slow refresh, failed read recovery; real Worker APIs')

 page.locator('.wordmark').click();expect(page.locator('.modulegrid .app-icon')).to_have_count(22);expect(page.locator('.modulegrid .app-icon[data-view]')).to_have_count(21);expect(page.locator('#platform-management-entry')).to_be_visible()
 page.locator('.modulegrid [data-view=sales]').click()
 expect(page.get_by_role('heading',name='المبيعات التجارية',exact=True)).to_be_visible()
 expect(page.get_by_text('عميل تجريبي – مؤسسة المقاولات',exact=True).first).to_be_visible()
 # Reproduce a real stale-balance supplier-payment 409 (not a mocked error).
 page.locator('.rail [data-view=purchases]').click();expect(page.get_by_role('heading',name='المشتريات',exact=True)).to_be_visible()
 before=page.evaluate("async()=>await (await fetch('/api/state')).json()")
 invoice=next(d for d in before['documents'] if d['kind']=='Purchase Invoice' and d['outstanding']>10000)
 row=page.locator('#screen tbody tr').filter(has=page.get_by_role('button',name=invoice['id'],exact=True));row.get_by_role('button',name='فتح',exact=True).click()
 f=page.locator('form').filter(has=page.get_by_role('button',name='ترحيل سند صرف'));expect(f).to_be_visible()
 stale=invoice['outstanding'];assert f.locator('input[name=amount]').input_value()==f'{stale/100:.2f}'
 concurrent=page.evaluate("""async d=>{const n=d.outstanding-10000;const r=await fetch('/api/allocated-payment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:'lab-proof-competing-payment',date:d.date,direction:'Pay',party:d.party.code,account:'1105',amountMinor:n,allocations:[{invoice:d.id,amountMinor:n}]})});return {status:r.status,body:await r.json()}}""",invoice)
 assert concurrent['status']==200,concurrent
 f.locator('select[name=account]').select_option('1105');page.once('dialog',lambda d:d.accept())
 with page.expect_response(lambda r:'/api/allocated-payment' in r.url and r.request.method=='POST') as rejected:
  f.get_by_role('button',name='ترحيل سند صرف').click()
 assert rejected.value.status==409;assert rejected.value.json()['error']=='Payment exceeds outstanding'
 expect(page.locator('#status')).to_contain_text('لم يُرحّل أي سند من هذه المحاولة')
 unchanged=page.evaluate("async()=>await (await fetch('/api/state')).json()")
 assert len(unchanged['documents'])==len(before['documents'])+1
 page.get_by_role('button',name='تحديث الرصيد المستحق').click();expect(f.locator('input[name=amount]')).to_have_value('100.00')
 f.locator('select[name=account]').select_option('1105')
 def lose_response(route):
  r=route.fetch();assert r.status==200;route.abort()
 page.route('**/api/allocated-payment',lose_response);page.once('dialog',lambda d:d.accept());f.get_by_role('button',name='ترحيل سند صرف').click();expect(page.locator('#status')).to_contain_text('لم تتأكد نتيجة إرسال العملية');page.unroute('**/api/allocated-payment')
 # An unresolved financial write is never converted into a queued navigation.
 page.locator('.rail [data-view=accounting]').click()
 expect(page.get_by_role('heading',name=invoice['id'],exact=True)).to_be_visible()
 expect(page.get_by_role('button',name='التحقق من نفس العملية')).to_be_visible()
 page.get_by_role('button',name='التحقق من نفس العملية').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 after=page.evaluate("async()=>await (await fetch('/api/state')).json()");assert len(after['documents'])==len(before['documents'])+2;assert next(d for d in after['documents'] if d['id']==invoice['id'])['outstanding']==0
 print('PASS: stale supplier balance -> real 409, atomic rejection, refreshed exact balance, lost response replay once')
 page.locator('#logout').click();page.wait_for_url('**/login')
 page.locator('#login').fill('platform-developer');page.locator('#key').fill(os.environ['NEXT_LAB_TEST_KEY']);page.locator('#auth-submit').click()
 expect(page.locator('.modulegrid .app-icon')).to_have_count(22,timeout=60000)
 expect(page.locator('#platform-management-entry')).to_be_visible()
 assert not errors,errors
 b.close()
print('PASS: actual developer journey, all 21 modules and private platform-management icon, posted invoice, no subscription, exit and reopen')
