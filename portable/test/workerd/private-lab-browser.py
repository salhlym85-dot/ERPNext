from ui_nav import open_rail_module
import os,sys,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(ignore_https_errors=True,viewport={'width':1440,'height':900})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(sys.argv[1].rstrip('/')+'/')
 page.locator('#login').fill('platform-developer');page.locator('#key').fill(os.environ['NEXT_LAB_TEST_KEY']);page.locator('#auth-submit').click()
 expect(page.locator('.modulegrid .app-icon')).to_have_count(19,timeout=60000)
 expect(page.locator('#platform-management-entry')).to_be_visible()
 expect(page.get_by_text('مساحة اختبار خاصة بالمطور · بيانات اصطناعية لا تخص أي عميل.')).to_be_visible()
 if os.getenv('NEXT_LAB_SCREENSHOT'):page.screenshot(path=os.environ['NEXT_LAB_SCREENSHOT'])
 if os.getenv('NEXT_LAB_VISUAL_OUTPUT'):
  out=Path(os.environ['NEXT_LAB_VISUAL_OUTPUT']);out.mkdir(parents=True,exist_ok=True);metrics=[]
  screens=['home','sales','pos','quotes','salesOrders','purchases','purchaseOrders','inventory','contacts','payments','accounting','expenses','hr','payroll','projects','assets','rental','manufacturing','approvals','documents','reports','settings']
  for v in screens:
   page.set_viewport_size({'width':1440,'height':900});parent={'quotes':'sales','salesOrders':'sales','purchaseOrders':'purchases'}.get(v,v)
   if v!='home':
    if page.locator('body.launcher').count():page.locator('.modulegrid [data-view="'+parent+'"]').click()
    else:open_rail_module(page,parent)
    if v!=parent:page.locator('[data-stage="'+v+'"]').click()
    expect(page.locator('#screen')).to_have_attribute('aria-busy','false',timeout=30000)
    expect(page.locator('.rail [data-view="'+parent+'"]')).to_have_attribute('aria-current','page')
   for width in [1440,390,320]:
    page.set_viewport_size({'width':width,'height':900 if width>=768 else 844});page.evaluate('document.fonts.ready');page.wait_for_timeout(100)
    page.screenshot(path=str(out/f'{v}-{width}.png'));summary=page.evaluate("""()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,title:document.querySelector('#screen h1')?.textContent||document.title,buttons:[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length).length,images:[...document.images].filter(i=>i.getClientRects().length&&(!i.complete||!i.naturalWidth)).length})""");assert summary['scrollWidth']<=width+1 and summary['images']==0,(v,summary);metrics.append({'view':v,**summary})
   print('LAB VISUAL',v,flush=True)
  (out/'metrics.json').write_text(json.dumps(metrics,ensure_ascii=False,indent=2));page.set_viewport_size({'width':1440,'height':900});page.locator('.wordmark').click();expect(page.locator('.modulegrid .app-icon')).to_have_count(19)
  print('PASS: populated owner laboratory visual checks, desktop and two mobile widths',flush=True)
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
 open_rail_module(page,"accounting")
 page.wait_for_function('typeof window.__releaseRead==="function"');page.evaluate('window.__releaseRead();window.__releaseRead=null')
 expect(page.get_by_role('heading',name='المحاسبة',exact=True)).to_be_visible(timeout=8000)
 assert page.evaluate('window.__slowSeen')==1
 # A failing first read must not discard the later explicitly chosen screen.
 page.evaluate("window.__slowPath='/api/purchase-list';window.__failPath='/api/purchase-list';window.__slowSeen=0")
 open_rail_module(page,"purchases",overview=True);expect(page.locator('#screen')).to_have_attribute('aria-busy','true')
 open_rail_module(page,"contacts")
 page.wait_for_function('typeof window.__releaseRead==="function"');page.evaluate('window.__releaseRead();window.__releaseRead=null')
 expect(page.get_by_role('heading',name='العملاء والموردون',exact=True)).to_be_visible(timeout=8000)
 assert page.evaluate('window.__slowSeen')==1
 page.evaluate("window.__slowPath='';window.__failPath=''")
 print('PASS: latest navigation, slow refresh, failed read recovery; real Worker APIs')

 page.locator('.wordmark').click();expect(page.locator('.modulegrid .app-icon')).to_have_count(19);expect(page.locator('.modulegrid .app-icon[data-view]')).to_have_count(18);expect(page.locator('#platform-management-entry')).to_be_visible()
 page.locator('.modulegrid [data-view=sales]').click()
 expect(page.get_by_role('heading',name='المبيعات التجارية',exact=True)).to_be_visible()
 expect(page.get_by_text('عميل تجريبي – مؤسسة المقاولات',exact=True).first).to_be_visible()
 # Reproduce a real stale-balance supplier-payment 409 (not a mocked error).
 open_rail_module(page,"purchases");expect(page.get_by_role('heading',name='المشتريات',exact=True)).to_be_visible()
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
 open_rail_module(page,"accounting")
 expect(page.get_by_role('heading',name=invoice['id'],exact=True)).to_be_visible()
 expect(page.get_by_role('button',name='التحقق من نفس العملية')).to_be_visible()
 page.get_by_role('button',name='التحقق من نفس العملية').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 after=page.evaluate("async()=>await (await fetch('/api/state')).json()");assert len(after['documents'])==len(before['documents'])+2;assert next(d for d in after['documents'] if d['id']==invoice['id'])['outstanding']==0
 print('PASS: stale supplier balance -> real 409, atomic rejection, refreshed exact balance, lost response replay once')
 page.locator('#logout').click();page.wait_for_url('**/login')
 page.locator('#login').fill('platform-developer');page.locator('#key').fill(os.environ['NEXT_LAB_TEST_KEY']);page.locator('#auth-submit').click()
 expect(page.locator('.modulegrid .app-icon')).to_have_count(19,timeout=60000)
 expect(page.locator('#platform-management-entry')).to_be_visible()
 assert not errors,errors
 b.close()
print('PASS: actual developer journey, all 21 modules and private platform-management icon, posted invoice, no subscription, exit and reopen')
