import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(viewport={'width':1440,'height':950})
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('allocatedowner');page.locator('#key').fill(os.environ['NEXT_ALLOCATED_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=salesOrders]').click();expect(page.get_by_role('heading',name='أوامر البيع',exact=True)).to_be_visible()
 page.locator('#screen tbody tr').filter(has_text=os.environ['NEXT_ALLOCATED_ORDER']).get_by_role('button',name='فتح').click()
 physical=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='تنفيذ أمر البيع',exact=True))
 deliver=physical.locator('form').filter(has=page.get_by_role('button',name='ترحيل إذن تسليم جزئي'))
 deliver.locator('input[name=date]').fill('2026-12-31');deliver.locator('input[name=qty0]').fill('1')
 page.once('dialog',lambda d:d.accept());deliver.get_by_role('button',name='ترحيل إذن تسليم جزئي').click()
 bill=physical.locator('form').filter(has=page.get_by_role('button',name='فوترة الكميات المسلّمة'))
 expect(bill).to_be_visible();bill.locator('input[name=date]').fill('2026-12-31');bill.locator('input[name=qty0]').fill('1')
 page.once('dialog',lambda d:d.accept());bill.get_by_role('button',name='فوترة الكميات المسلّمة').click()
 detail=page.evaluate('''async id=>{const r=await fetch('/api/sales-trade-detail',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,kind:'Sales Order'})});return (await r.json()).commercial[0]}''',os.environ['NEXT_ALLOCATED_ORDER'])
 billed=[e for e in detail['fulfillment'] if e['event']=='Bill']
 assert len(billed)==1,billed
 invoice=billed[0]['doc'];page.get_by_role('row').filter(has_text=invoice).get_by_role('button',name='فتح').click()
 expect(page.get_by_text('الصافي محسوب من القيمة المتفق عليها',exact=False)).to_be_visible()
 with ctx.expect_page() as pop:page.get_by_role('button',name='معاينة وطباعة').click()
 pp=pop.value;pp.wait_for_load_state();expect(pp.get_by_text('allocated contractual net',exact=False)).to_be_visible();pp.pdf(path='/tmp/next-allocated-sales.pdf',prefer_css_page_size=True,print_background=True);pp.close()
 assert not errors,errors;browser.close();print('CHROMIUM PASS: discounted order partial delivery and posting, allocated net and internal PDF visible')
