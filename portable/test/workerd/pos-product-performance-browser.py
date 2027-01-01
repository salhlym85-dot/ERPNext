import os,sys,json,time,tempfile,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('posperf');page.locator('#key').fill(os.environ['NEXT_POS_PERF_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk',timeout=30000)
 page.locator('.modulegrid [data-view=pos]').click();expect(page.get_by_role('heading',name='نقطة البيع',exact=True)).to_be_visible(timeout=30000);page.locator('.pos-table.available').click();expect(page.locator('.pos-product')).to_have_count(36,timeout=30000)
 page.locator('.pos-product-pager').get_by_role('button',name='التالي').click();expect(page.locator('.pos-product-pager')).to_contain_text('2 / 56',timeout=30000)
 find=page.get_by_role('searchbox',name='بحث عن صنف أو رمز');t=time.monotonic();find.fill('صنف ١٩٩٩');expect(page.locator('.pos-product')).to_have_count(1,timeout=30000);expect(page.locator('.pos-product')).to_contain_text('P-01999');timing=round((time.monotonic()-t)*1000,1)
 find.fill('BAR-1999');find.press('Enter');expect(page.locator('.pos-table.occupied')).to_have_count(1,timeout=30000);expect(page.get_by_role('heading',name='الطلب · POS-D-',exact=False)).to_be_visible();expect(page.get_by_text('صنف 1999',exact=True).last).to_be_visible()
 page.locator('select[name=first]').select_option('CASH');page.locator('input[name=cash]').fill('23')
 with ctx.expect_page() as pop:page.get_by_role('button',name='اعتماد الدفع وطباعة الإيصال',exact=True).click()
 receipt=pop.value;receipt.wait_for_url('**/api/print/POS-X-*',timeout=30000)
 with tempfile.TemporaryDirectory() as d:
  path=str(Path(d)/'receipt.pdf');receipt.pdf(path=path,prefer_css_page_size=True);text=subprocess.check_output(['pdftotext',path,'-'],text=True);assert '23.00' in text or '23' in text
 receipt.close();expect(page.locator('.pos-table.available')).to_have_count(1,timeout=30000)
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert not errors,errors;print(json.dumps({'search_ms':timing,'barcode_checkout':True,'receipt_pdf':True}));b.close()
