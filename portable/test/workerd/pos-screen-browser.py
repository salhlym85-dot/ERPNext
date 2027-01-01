import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('posowner');page.locator('#key').fill(os.environ['NEXT_POS_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=pos]').click();expect(page.get_by_role('heading',name='نقطة البيع',exact=True)).to_be_visible()
 page.locator('.pos-table.available').click();page.locator('.pos-product').filter(has_text='وجبة').click();expect(page.locator('.pos-table.occupied')).to_have_count(1);expect(page.get_by_role('heading',name='الطلب · POS-D-',exact=False)).to_be_visible()
 page.get_by_role('button',name='إرسال التغييرات للمطبخ',exact=True).click()
 expect(page.get_by_role('heading',name='آخر إيصال',exact=True)).to_be_visible()
 page.locator('select[name=first]').select_option('CASH');page.locator('select[name=second]').select_option('MADA');page.locator('input[name=amount]').fill('5');page.locator('input[name=cash]').fill('10')
 with ctx.expect_page() as pop:page.get_by_role('button',name='اعتماد الدفع وطباعة الإيصال',exact=True).click()
 r=pop.value;r.wait_for_url('**/api/print/POS-X-*',timeout=15000);r.pdf(path='/tmp/next-pos-receipt.pdf',prefer_css_page_size=True);r.close()
 expect(page.locator('.pos-table.available')).to_have_count(1);page.get_by_role('button',name='الإيصالات والمرتجعات',exact=True).click();expect(page.get_by_role('heading',name='سجل الإيصالات',exact=True)).to_be_visible()
 page.locator('#screen input[name=from]').fill('2026-12-31');page.locator('#screen input[name=to]').fill('2026-12-31');page.get_by_role('button',name='بحث',exact=True).click();expect(page.locator('#screen tbody tr').first).to_be_visible()
 with page.expect_download() as dl:page.get_by_role('button',name='تصدير النتائج').click()
 assert dl.value.suggested_filename=='NEXT-POS-history.csv'
 page.locator('#screen tbody tr').first.get_by_role('button',name='فتح',exact=True).click();expect(page.get_by_role('heading',name='السجل والتتبع')).to_be_visible()
 page.get_by_role('button',name='معاينة الإيصال',exact=True).click();frame=page.frame_locator('.pos-preview-card iframe');expect(frame.locator('h1')).to_be_visible()
 page.get_by_role('button',name='توسيع',exact=True).click();expect(page.locator('.pos-preview-card.preview-expanded')).to_be_visible();page.get_by_role('button',name='إغلاق التوسيع',exact=True).press('Escape');page.evaluate('window.scrollTo(0,0)');page.screenshot(path='/tmp/next-pos-workbench.png')
 page.get_by_role('button',name='إغلاق المعاينة',exact=True).click();page.get_by_role('button',name='رجوع',exact=True).click();expect(page.get_by_role('heading',name='سجل الإيصالات',exact=True)).to_be_visible()
 assert not errors,errors;page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');b.close();print('CHROMIUM PASS: actual POS tables, first-item autosave, kitchen, mixed tender and printing')
