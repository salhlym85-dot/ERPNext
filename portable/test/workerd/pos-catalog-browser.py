import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('posowner');page.locator('#key').fill(os.environ['NEXT_POS_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=pos]').click();page.get_by_role('button',name='إعداد نقطة البيع',exact=True).click()
 panel=page.locator('section').filter(has=page.get_by_role('heading',name='تصنيفات الأصناف والباركود',exact=True));expect(panel).to_be_visible();panel.locator('select[name=item]').select_option('MEAL');panel.locator('input[name=category]').fill('وجبات');panel.locator('input[name=barcode]').fill('629000000001');panel.get_by_role('button',name='حفظ التصنيف والباركود').click()
 # The write coordinator refreshes state; select the item and verify real persisted values.
 expect(page.locator('#status')).to_contain_text('تم الحفظ',timeout=15000)
 panel.locator('select[name=item]').select_option('MEAL');expect(panel.locator('input[name=category]')).to_have_value('وجبات')
 page.get_by_role('button',name='الكاشير والطاولات',exact=True).click();page.locator('.pos-table.available').click()
 expect(page.locator('.pos-category-tabs').get_by_role('button',name='وجبات',exact=True)).to_be_visible();page.locator('.pos-category-tabs').get_by_role('button',name='وجبات',exact=True).click();expect(page.locator('.pos-product')).to_have_count(1);expect(page.locator('.pos-product')).to_contain_text('وجبة')
 page.get_by_role('searchbox',name='بحث عن صنف أو رمز').fill('629000000001');page.get_by_role('searchbox',name='بحث عن صنف أو رمز').press('Enter');expect(page.locator('.pos-table.occupied')).to_have_count(1)
 page.reload();page.locator('.modulegrid [data-view=pos]').click();page.locator('.pos-table.occupied').click();expect(page.locator('input[aria-label="كمية MEAL"]')).to_have_value('1')
 assert not errors,errors;page.screenshot(path='/tmp/next-pos-category.png');b.close()
 print('CHROMIUM PASS: persisted POS category settings, category filter, exact barcode checkout selection and draft reload')
