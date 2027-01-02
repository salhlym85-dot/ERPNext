import os,sys,json,time,datetime
from playwright.sync_api import sync_playwright,expect
from ui_nav import open_rail_module
url=sys.argv[1].rstrip('/');timings={}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('commerciallookup');page.locator('#key').fill(os.environ['NEXT_MASTER_LOOKUP_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk',timeout=30000)
 page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=quotes]').click();page.get_by_role('button',name='عرض سعر جديد').click();page.locator('[data-activity=Services]').click();page.get_by_role('button',name='إضافة خدمة').click();f=page.locator('#screen form');expect(f.locator('select[name=party] option')).to_have_count(101,timeout=30000);assert 1<f.locator('select[name=item] option').count()<=101;assert f.locator('select[name=item] option').count()<f.locator('select[name=party] option').count();expect(f.locator('input[name=date]')).to_have_value(datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date().isoformat());f.locator('input[name=date]').fill('2026-12-31')
 def choose(kind,query,code):
  search=f.get_by_role('searchbox',name='بحث عن الجهة' if kind=='party' else 'بحث عن صنف · بند 1');search.fill(query);pick=f.locator('select[name='+kind+']').first;expect(pick.locator('option[value="'+code+'"]')).to_have_count(1,timeout=30000);pick.select_option(code)
 t=time.monotonic();choose('party','عميل ٤٩٩٩','SYN-04999');choose('item','صنف ٤٩٩٩','ITEM-04999');timings['two_searches_ms']=round((time.monotonic()-t)*1000,1)
 expect(f.locator('select[name=warehouse]')).to_have_count(0);f.locator('input[name=quantity]').first.fill('1');f.locator('input[name=unitPrice]').first.fill('100');expect(f.locator('select[name=party]')).to_have_value('SYN-04999');expect(f.locator('select[name=item]').first).to_have_value('ITEM-04999')
 try:
  with page.expect_response(lambda r:'/api/trade' in r.url and r.request.method=='POST',timeout=15000) as rr:f.get_by_role('button',name='حفظ المستند').click()
  assert rr.value.ok,rr.value.text()
  expect(page.locator('.commercial-register-table tbody tr')).to_have_count(1,timeout=30000)
 except Exception:
  print('FORM-DIAGNOSTIC',json.dumps(page.locator('#screen').evaluate("(root)=>({text:root.innerText.slice(-1800),invalid:[...root.querySelectorAll(':invalid')].map(x=>({name:x.name,value:x.value,message:x.validationMessage}))})")),flush=True)
  raise
 original=page.locator('.commercial-register-table tbody tr').first.get_attribute('data-record-id')
 page.locator('[data-record-id="'+original+'"]').locator('.sales-doc-link').click();expect(page.locator('.document-workbench')).to_be_visible();page.get_by_role('button',name='تعديل عرض السعر',exact=True).click();f=page.locator('#screen form');expect(f.locator('select[name=party]')).to_have_value('SYN-04999',timeout=30000);expect(f.locator('select[name=item]').first).to_have_value('ITEM-04999');f.locator('input[name=date]').fill('2026-12-31');f.locator('input[name=unitPrice]').first.fill('101');f.get_by_role('button',name='حفظ المستند').click();expect(page.locator('.document-workbench')).to_have_attribute('data-document-id',original,timeout=30000);page.get_by_role('button',name='رجوع',exact=True).click();expect(page.locator('.commercial-register-table tbody tr')).to_have_count(1)
 open_rail_module(page,'purchases');page.locator('[data-stage=purchaseOrders]').click();page.get_by_role('button',name='أمر شراء جديد').click();f=page.locator('#screen form');choose('party','Supplier 4998','SYN-04998');choose('item','ITEM-04998','ITEM-04998');expect(f.locator('select[name=warehouse]').first).to_have_value('MAIN');f.locator('input[name=date]').fill('2026-12-31');f.locator('input[name=quantity]').first.fill('2');f.locator('input[name=unitPrice]').first.fill('20');f.get_by_role('button',name='حفظ المستند').click();expect(page.locator('.commercial-register-table tbody tr')).to_have_count(1,timeout=30000)
 open_rail_module(page,'sales');page.get_by_role('button',name='فاتورة جديدة').click();f=page.locator('#screen form');choose('party','SYN-04999','SYN-04999');choose('item','ITEM-04999','ITEM-04999');f.locator('input[name=date]').fill('2026-12-31');f.locator('input[name=quantity]').first.fill('1');f.locator('input[name=unitPrice]').first.fill('100')
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');f.get_by_role('button',name='ترحيل وحفظ').click();expect(page.locator('.commercial-register-table tbody tr')).to_have_count(1,timeout=30000)
 assert not errors,errors;print(json.dumps({'quote_same_id_edit':True,'purchase_order_stock_warehouse':True,'posted_invoice':True,**timings}));b.close()
