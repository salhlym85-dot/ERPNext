import os,sys,pathlib
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');doc=os.environ['NEXT_INVOICE_ID'];next_doc=os.environ['NEXT_INVOICE_NEXT'];out=pathlib.Path(os.environ.get('NEXT_INVOICE_OUTPUT','/tmp/next-invoice-workbench'));out.mkdir(exist_ok=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);page=browser.new_page(viewport={'width':1440,'height':950});errs=[];page.on('pageerror',lambda e:(errs.append(str(e)),print('PAGEERROR',str(e),flush=True)))
 page.goto(url+'/login');page.locator('#login').fill('invoiceowner');page.locator('#key').fill(os.environ['NEXT_INVOICE_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=sales]').click()
 page.locator('input[type=search]').last.fill('Invoice Buyer');page.get_by_role('button',name=doc,exact=True).click()
 expect(page.locator('.record-position')).to_have_text('‹1 / 80›');expect(page.locator('.invoice-details-head')).to_contain_text('Invoice address proof');expect(page.locator('.invoice-posted')).to_contain_text('مرحل');expect(page.locator('.invoice-payment-status')).to_contain_text('مدفوع جزئيًا')
 expect(page.locator('.invoice-items-table')).to_contain_text('SAR 155.00');expect(page.locator('.invoice-items-table')).to_contain_text('SAR 180.00')
 expect(page.locator('#screen')).to_contain_text('SAR 285.25');expect(page.locator('.document-timeline-day')).to_have_count(1);expect(page.locator('.document-preview-area iframe')).to_have_attribute('src','/api/commercial-preview/'+doc)
 page.get_by_role('button',name='عناصر القيد المحاسبي',exact=True).click();expect(page.locator('.invoice-detail-content')).to_contain_text('SAR 335.00')
 page.get_by_role('button',name='معلومات أخرى',exact=True).click();expect(page.locator('.invoice-detail-content')).to_contain_text('invoiceowner')
 requests=[];page.on('request',lambda r:requests.append(r.url))
 page.locator('.record-position').get_by_role('button',name='السجل التالي في النتائج').click();expect(page.locator('.document-context-id')).to_have_text(next_doc);expect(page.locator('.record-position')).to_have_text('‹2 / 80›')
 page.locator('.record-position').get_by_role('button',name='السجل السابق في النتائج').click();expect(page.locator('.document-context-id')).to_have_text(doc);expect(page.locator('.record-position')).to_have_text('‹1 / 80›')
 assert sum(u.endswith('/api/sales-detail') for u in requests)==2,requests;assert not any(u.endswith('/api/sales-list') for u in requests),requests
 for w in [1440,390,320]:
  page.set_viewport_size({'width':w,'height':950});page.evaluate('window.scrollTo(0,0)');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w;page.screenshot(path=str(out/f'invoice-ar-{w}.png'),full_page=True)
 page.locator('#language-toggle').click();expect(page.locator('.invoice-detail-tabs')).to_contain_text('Invoice lines');expect(page.locator('.invoice-details-head')).to_contain_text('Invoice address proof');expect(page.locator('.invoice-payment-status')).to_contain_text('Partly Paid')
 for w in [1440,390,320]:
  page.set_viewport_size({'width':w,'height':950});page.evaluate('window.scrollTo(0,0)');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w;page.screenshot(path=str(out/f'invoice-en-{w}.png'),full_page=True)
 page.set_viewport_size({'width':1440,'height':950});page.locator('#language-toggle').click();page.get_by_role('button',name='عناصر القيد المحاسبي',exact=True).click();page.screenshot(path=str(out/'invoice-journal-ar.png'),full_page=True)
 page.get_by_role('button',name='رجوع',exact=True).click();expect(page.get_by_role('button',name=doc,exact=True)).to_be_visible();assert any(u.endswith('/api/sales-list') for u in requests),requests
 # A transient form is clearly labelled unsaved, not a fabricated stored state.
 page.locator('button.wordmark').click();page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=sales]').click();page.get_by_role('button',name='فاتورة جديدة',exact=True).click();expect(page.locator('.invoice-draft-badge')).to_have_text('مسودة غير مرحلة')
 staff=browser.new_page(viewport={'width':1440,'height':950});staff.on('pageerror',lambda e:errs.append(str(e)));staff.goto(url+'/login');staff.locator('#login').fill('invoice-sales');staff.locator('#key').fill(os.environ['NEXT_INVOICE_STAFF_KEY']);staff.locator('#auth-submit').click();staff.wait_for_url('**/desk');staff.locator('.modulegrid [data-view=sales]').click();staff.locator('[data-stage=sales]').click();staff.locator('input[type=search]').last.fill('Invoice Buyer');staff.get_by_role('button',name=doc,exact=True).click()
 expect(staff.locator('.invoice-detail-tabs')).to_be_visible();expect(staff.get_by_role('button',name='عناصر القيد المحاسبي',exact=True)).to_have_count(0);expect(staff.locator('.invoice-items-table')).not_to_contain_text('4101')
 assert not errs,errs
 browser.close();print('CHROMIUM PASS: posted invoice, actual partial payment, localized tabs, journal, filtered previous/next and responsive visual proof')
