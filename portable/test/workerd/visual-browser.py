from ui_nav import open_rail_module
"""Cross-screen visual evidence, authenticated with real isolated Worker data."""
import os,sys,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
out=Path(os.environ['NEXT_VISUAL_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
views=['home','salesOverview','sales','pos','quotes','salesOrders','purchaseOverview','purchases','purchaseOrders','inventory','contacts','payments','accounting','expenses','hr','payroll','projects','assets','rental','manufacturing','approvals','documents','reports','settings']
metrics=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(ignore_https_errors=True,viewport={'width':1440,'height':900});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def capture(name,width):
  page.set_viewport_size({'width':width,'height':900 if width>=768 else 844})
  page.evaluate('document.fonts.ready')
  page.wait_for_timeout(160)
  page.screenshot(path=str(out/f'{name}-{width}.png'))
  if width==1440:page.screenshot(path=str(out/f'{name}-full.png'),full_page=True)
  result=page.evaluate("""()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,heading:document.querySelector('#screen h1')?.textContent||document.title,buttons:[...document.querySelectorAll('button')].filter(x=>x.getClientRects().length&&getComputedStyle(x).visibility==='visible').map(x=>({text:x.innerText.trim()||x.getAttribute('aria-label')||'',width:Math.round(x.getBoundingClientRect().width),height:Math.round(x.getBoundingClientRect().height),disabled:x.disabled})),brokenImgs:[...document.images].filter(x=>x.getClientRects().length&&(!x.complete||!x.naturalWidth)).map(x=>x.getAttribute('src')),tables:[...document.querySelectorAll('#screen table')].map(x=>({width:x.offsetWidth,parent:x.parentElement.clientWidth,overflow:getComputedStyle(x.parentElement).overflowX}))})""")
  result['view']=name;metrics.append(result)
  if os.getenv('NEXT_FILTER_PROOF') and width<=760:
   filters=page.evaluate("""()=>[...document.querySelectorAll('form.workspace-filter-form')].filter(f=>f.getClientRects().length).map(f=>{const columns=getComputedStyle(f).gridTemplateColumns.split(' ').length,height=f.getBoundingClientRect().height,controls=[...f.querySelectorAll('input,select,button[type=submit]')].filter(x=>x.getClientRects().length).map(x=>{const r=x.getBoundingClientRect();return {name:x.name,width:r.width,height:r.height,left:r.left,right:r.right}});f.classList.remove('workspace-filter-form');const baseline=f.getBoundingClientRect().height;f.classList.add('workspace-filter-form');return {columns,height,baseline,controls}})""")
   for f in filters:
    assert f['columns']==2,(name,width,f)
    assert f['height']<=f['baseline']+12,(name,width,f)
    assert all(c['left']>=-1 and c['right']<=width+1 and c['height']>=40 for c in f['controls']),(name,width,f)
   result['filterForms']=filters
  if os.getenv('NEXT_TOUCH_PROOF') and width<=760:
   buttons=page.evaluate("""()=>[...document.querySelectorAll('.wordmark,.commercial-register-table tbody button,.document-related button,.commercial-quick-preview button,.document-preview-toolbar>button,.document-preview-head>button')].filter(b=>b.getClientRects().length&&!b.disabled).map(b=>({name:b.innerText.trim()||b.getAttribute('aria-label'),width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height,toolbar:b.matches('.document-preview-toolbar>button,.document-preview-head>button')}))""")
   assert all(b['height']>=39 and (not b['toolbar'] or (b['width']>=43 and b['height']>=43)) for b in buttons),(name,width,buttons)
   result['touchTargets']=buttons
   compact=page.evaluate("""()=>[...document.querySelectorAll('.commercial-register-table td .actions .btn')].filter(b=>b.getClientRects().length).map(b=>({name:b.innerText.trim(),height:b.getBoundingClientRect().height,clipped:b.scrollWidth>b.clientWidth+1}))""")
   assert all(b['height']<=49 and not b['clipped'] for b in compact),(name,width,compact)
   result['compactActions']=compact
  print(name,width,result['scrollWidth'],len(result['buttons']),len(result['brokenImgs']),flush=True)
 def go(v):
  page.set_viewport_size({'width':1440,'height':900})
  parent={'quotes':'sales','salesOrders':'sales','purchaseOrders':'purchases','salesOverview':'sales','purchaseOverview':'purchases'}.get(v,v)
  if v=='home':page.locator('.wordmark').click()
  elif page.locator('body.launcher').count():
   page.locator('.modulegrid [data-view="'+parent+'"]').click()
   if v==parent and parent in ('sales','purchases'):page.locator('[data-stage="'+parent+'"]').click()
  else:open_rail_module(page,parent,overview=v in ('salesOverview','purchaseOverview'))
  if v!=parent and v not in ('salesOverview','purchaseOverview'):page.locator('[data-stage="'+v+'"]').click()
  expect(page.locator("#screen")).to_have_attribute("aria-busy","false")
  page.wait_for_timeout(450)
  if v!='home':expect(page.locator('.rail [data-view="'+parent+'"]')).to_have_attribute('aria-current','page')
 page.goto(url+'/login');expect(page.locator('#auth-submit')).to_be_visible()
 for w in [1440,1024,390,320]:capture('login',w)
 page.set_viewport_size({'width':1440,'height':900});page.locator('#login').fill('visualowner');page.locator('#key').fill(os.environ['NEXT_VISUAL_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');expect(page.locator('.modulegrid .orb')).to_have_count(18,timeout=15000)
 for v in views:
  if v!='home':go(v)
  for w in [1440,1024,390,320]:capture(v,w)
 page.set_viewport_size({'width':1440,'height':900});go('sales');row=page.locator('#screen tbody tr').first;invoice_id=row.locator('td').first.inner_text();row.locator('td').nth(3).click();expect(page.get_by_role('heading',name=invoice_id,exact=True)).to_be_visible()
 # Financial navigation uses the authorised exact source, not an approximate text-search result.
 page.get_by_role('button',name='فتح القيد المحاسبي').click();expect(page.get_by_role('heading',name='القيد · '+invoice_id,exact=True)).to_be_visible()
 page.get_by_role('button',name='فتح المستند التشغيلي').click();expect(page.get_by_role('heading',name=invoice_id,exact=True)).to_be_visible()
 page.get_by_role('button',name='فتح ملف الجهة').click();expect(page.get_by_role('heading',name='مؤسسة الأعمال المتكاملة للتجارة والمقاولات',exact=True)).to_be_visible()
 payment_row=page.locator('#screen tbody tr').filter(has_text='سند قبض').first
 if payment_row.count()==0:payment_row=page.locator('#screen tbody tr').filter(has_text='سند').first
 payid=payment_row.locator('td').first.inner_text();payment_row.get_by_role('button',name='فتح',exact=True).click();expect(page.get_by_role('heading',name='تفاصيل السند · '+payid,exact=True)).to_be_visible()
 go('sales');page.locator('#screen tbody tr').first.get_by_role('button',name='فتح',exact=True).click();expect(page.get_by_role('heading',name=invoice_id,exact=True)).to_be_visible()
 related=page.locator('.document-related');payrow=related.get_by_role('row').filter(has_text=payid);expect(payrow).to_have_count(1)
 payrow.locator('[data-preview-record]').click();expect(page.locator('.document-preview-name')).to_have_text(payid)
 expect(page.locator('.document-workbench')).to_have_attribute('data-document-id',invoice_id)
 payrow.get_by_role('button',name='فتح',exact=True).click();expect(page.get_by_role('heading',name='تفاصيل السند · '+payid,exact=True)).to_be_visible()
 go('sales');page.locator('#screen tbody tr').first.get_by_role('button',name='فتح',exact=True).click();expect(page.get_by_role('heading',name=invoice_id,exact=True)).to_be_visible()
 for w in [1440,390,320]:capture('sales-detail',w)
 if os.getenv('NEXT_TOUCH_PROOF'):
  # Real mobile preview actions, not only target dimensions.
  toolbar=page.locator('.document-preview-toolbar');area=page.locator('.document-preview-area');side=page.locator('.document-preview-card')
  toolbar.get_by_role('button',name='+',exact=True).click();expect(area).to_have_attribute('data-zoom','125')
  toolbar.get_by_role('button',name='−',exact=True).click();expect(area).to_have_attribute('data-zoom','100')
  toolbar.get_by_role('button',name='توسيع',exact=True).click();expect(side).to_have_class(re.compile(r'preview-expanded'))
  capture('sales-preview-expanded',320)
  toolbar.get_by_role('button',name='إغلاق التوسيع',exact=True).click();expect(side).not_to_have_class(re.compile(r'preview-expanded'))
  toolbar.get_by_role('button',name='ملاءمة',exact=True).click();expect(area).to_have_attribute('data-zoom','100')
  go('sales');page.set_viewport_size({'width':320,'height':844})
  quick=page.locator('.commercial-quick-preview');expect(quick).to_be_visible();quick.get_by_role('button',name='إغلاق المعاينة',exact=True).click();expect(quick).to_be_hidden()
  page.get_by_role('button',name='إظهار المعاينة',exact=True).click();expect(quick).to_be_visible()
  quick.get_by_role('button',name='معاينة المستند',exact=True).click();expect(quick.locator('iframe')).to_be_visible()
  quick.get_by_role('button',name='فتح السجل',exact=True).click();expect(page.get_by_role('heading',name=invoice_id,exact=True)).to_be_visible()
  print('PASS: 320px actual preview zoom, expansion, close, reopen and linked record navigation',flush=True)
 page.set_viewport_size({'width':1440,'height':900});go('sales');page.get_by_role('button',name='فاتورة جديدة').click()
 for w in [1440,390,320]:capture('sales-form',w)
 for width in [390,320]:
  page.set_viewport_size({'width':width,'height':844});line=page.locator('.invoice-line-table tbody tr').first
  for field in ['item','quantity','unitPrice','warehouse']:
   el=line.locator('[name='+field+']');expect(el).to_be_visible()
   assert el.evaluate('(e)=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}'),(width,field)
 assert all(r['scrollWidth']<=r['width'] and not r['brokenImgs'] for r in metrics)
 assert page.locator('.invoice-line-table input[name=quantity]').get_attribute('aria-label')
 # A restricted sales user must never see the new accounting link or payment links merely because a related document exists.
 staffctx=browser.new_context(ignore_https_errors=True,viewport={'width':390,'height':844});staff=staffctx.new_page();staff.goto(url+'/login');staff.locator('#login').fill('visualstaff');staff.locator('#key').fill(os.environ['NEXT_VISUAL_STAFF']);staff.locator('#auth-submit').click();staff.wait_for_url('**/desk');expect(staff.locator('.modulegrid [data-view=sales]')).to_be_visible();expect(staff.locator('.modulegrid [data-view=accounting]')).to_have_count(0)
 staff.locator('.modulegrid [data-view=sales]').click();staff.locator('[data-stage=sales]').click();staff.locator('#screen tbody tr').first.get_by_role('button',name='فتح',exact=True).click();expect(staff.get_by_role('heading',name=invoice_id,exact=True)).to_be_visible();expect(staff.get_by_role('button',name='فتح القيد المحاسبي')).to_have_count(0)
 assert staff.evaluate("async id=>(await fetch('/api/accounting-detail',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source:'P',id})})).status",invoice_id)==403
 staffctx.close()
 (out/'metrics.json').write_text(json.dumps({'screens':metrics,'errors':errors},ensure_ascii=False,indent=2))
 assert not errors,errors
 browser.close()
