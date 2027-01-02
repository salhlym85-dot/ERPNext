import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');order=os.environ['NEXT_ORDER_ID']
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);page=browser.new_page(viewport={'width':1440,'height':950});errs=[];page.on('pageerror',lambda e:(errs.append(str(e)),print('PAGEERROR',str(e),flush=True)))
 page.goto(url+'/login');page.locator('#login').fill('ordercostowner');page.locator('#key').fill(os.environ['NEXT_ORDER_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=salesOrders]').click();expect(page.get_by_role('heading',name='أوامر البيع',exact=True)).to_be_visible()
 # The first visible sorted order proves cross-record nav; filter by exact
 # document ID to open the selected order, which is not on the first page.
 page.locator('.sales-filters input[type=search]').fill(order);page.get_by_role('button',name=order,exact=True).click()
 expect(page.locator('.order-document-fields')).to_contain_text('Invoice address test')
 expect(page.locator('.order-document-fields')).to_contain_text('Delivery address test')
 expect(page.locator('.record-position')).to_have_text('‹1 / 1›')
 page.locator('#language-toggle').click();expect(page.locator('.order-document-fields')).to_contain_text('Registered Arabic name');expect(page.locator('.order-document-fields')).to_contain_text('Invoice address')
 page.screenshot(path='/tmp/next-order-document.png',full_page=True)
 page.locator('#language-toggle').click()
 # Return to list, clear prior filter and find the measured order.
 page.get_by_role('button',name='رجوع',exact=True).click()
 page.locator('.sales-filters input[type=search]').fill(os.environ['NEXT_RENTAL']);page.get_by_role('button',name=os.environ['NEXT_RENTAL'],exact=True).click()
 charge=page.locator('.monthly-charge-box');expect(charge).to_be_visible()
 f=charge.locator('xpath=ancestor::form');f.locator('[name=hours0]').fill('2');f.locator('[name=periodFrom]').fill(os.environ['NEXT_FROM']);f.locator('[name=periodTo]').fill(os.environ['NEXT_FROM']);f.locator('[name=reference]').fill('JAN timesheet');f.locator('[name=customerTimesheetEvidence]').set_input_files({'name':'customer-timesheet.xlsx','mimeType':'application/octet-stream','buffer':b'actual synthetic customer hours'})
 charge.get_by_role('button',name='إضافة مبلغ قابل للفوترة').click();charge.locator('input[name^=chargeSearch]').fill('Diesel transport');expect(charge.locator('select option',has_text='Diesel transport')).to_have_count(1);charge.locator('select').select_option('D');charge.locator('input[name^=chargeAmount]').fill('125');charge.locator('input[name^=chargeReference]').fill('CUSTOMER-DIESEL');
 page.locator('#language-toggle').click();expect(charge.get_by_text('Additional billable charges',exact=True)).to_be_visible();expect(charge.locator('input[name^=chargeAmount]')).to_have_value('125');expect(charge.locator('input[name^=chargeReference]')).to_have_value('CUSTOMER-DIESEL')
 page.on('dialog',lambda d:d.accept());f.locator('button[type=submit]').click();expect(page.locator('.order-profitability')).to_contain_text('325.00',timeout=10000)

 page.screenshot(path='/tmp/next-order-charge-posted.png',full_page=True)
 # Open a record in the entire filtered register, then navigate to its actual neighbor.
 page.locator('#language-toggle').click();page.get_by_role('button',name='رجوع',exact=True).click();page.locator('.sales-filters input[type=search]').fill('Customer');expect(page.locator('.pagination')).to_contain_text('81');page.get_by_role('button',name=os.environ['NEXT_RENTAL'],exact=True).click()
 expect(page.locator('.record-position')).to_have_text('‹1 / 81›');expect(page.frame_locator('.document-preview-area iframe').locator('body')).to_contain_text(os.environ['NEXT_RENTAL'])
 requests=[];page.on('request',lambda r:requests.append(r.url))
 page.get_by_role('button',name='السجل التالي في النتائج').click();expect(page.locator('.record-position')).to_have_text('‹2 / 81›')
 page.get_by_role('button',name='السجل السابق في النتائج').click();expect(page.locator('.record-position')).to_have_text('‹1 / 81›')
 assert sum(u.endswith('/api/sales-trade-detail') for u in requests)==2,requests;assert not any(u.endswith('/api/sales-trade-list') for u in requests),requests
 for width in [320,390]:
  page.set_viewport_size({'width':width,'height':844});page.evaluate('window.scrollTo(0,0)')
  docid=page.locator('.document-context-id');expect(docid).to_have_text(os.environ['NEXT_RENTAL']);assert docid.evaluate('(el)=>el.getBoundingClientRect().height<45')
  expect(page.locator('.record-position')).to_have_text('‹1 / 81›')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  expect(page.frame_locator('.document-preview-area iframe').locator('body')).to_contain_text(os.environ['NEXT_RENTAL'])
  page.screenshot(path=f'/tmp/next-order-document-mobile-{width}.png',full_page=True)
 assert not errs,errs
 browser.close();print('CHROMIUM PASS: real order customer addresses, filter-backed position, bilingual mobile layout, actual monthly billable charge')
