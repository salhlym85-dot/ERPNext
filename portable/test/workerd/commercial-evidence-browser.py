import os,sys,hashlib
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');order=os.environ['NEXT_EVIDENCE_ORDER']
raw=b'PK\x03\x04'+b'actual synthetic customer PO bytes'+bytes(range(256))*500
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(ignore_https_errors=True,viewport={'width':1440,'height':950},accept_downloads=True)
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('evidenceowner');page.locator('#key').fill(os.environ['NEXT_EVIDENCE_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=salesOrders]').click();expect(page.get_by_role('button',name=order,exact=True)).to_be_visible();page.get_by_role('button',name=order,exact=True).click()
 wb=page.locator('.document-workbench');expect(wb).to_have_attribute('data-document-id',order)
 f=page.locator('form').filter(has=page.locator('input[name=customerPOEvidence]')).first;expect(f).to_be_visible();file=f.locator('input[name=customerPOEvidence]');assert file.get_attribute('accept') is None
 f.locator('[name=billingReference]').fill('CUSTOMER-PO-ATTACHED')
 file.set_input_files({'name':'client-original.unknown','mimeType':'application/x-unknown','buffer':raw})
 page.locator('#language-toggle').click();expect(page.locator('html')).to_have_attribute('dir','ltr');expect(f.get_by_text('Attach customer purchase order (optional)',exact=False)).to_be_visible();assert file.evaluate("(e)=>e.files[0].name")=='client-original.unknown';expect(f.locator('[name=billingReference]')).to_have_value('CUSTOMER-PO-ATTACHED')
 # Simulate a lost upload acknowledgement after durable commit. Fiscal request
 # must not be sent; retry uses the same attachment request and bytes.
 def lost(route):
  response=route.fetch();assert response.ok;route.abort()
 page.route('**/api/commercial-evidence-upload',lost)
 f.get_by_role('button',name='Post full invoice',exact=True).click()
 expect(page.locator('#status')).to_contain_text('the invoice has not been posted')
 state=page.evaluate("""async id=>(await(await fetch('/api/sales-trade-detail',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'Sales Order',id})})).json()).commercial[0]""",order)
 assert not state['linkedInvoice'] and len(state['customerPOEvidence'])==1,state
 page.unroute('**/api/commercial-evidence-upload')
 f.get_by_role('button',name='Post full invoice',exact=True).click()
 expect(wb.locator('.document-related tbody tr').filter(has_text='Sales Invoice')).to_have_count(1,timeout=15000)
 state=page.evaluate("""async id=>(await(await fetch('/api/sales-trade-detail',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'Sales Order',id})})).json()).commercial[0]""",order)
 assert state['linkedInvoice'] and len(state['customerPOEvidence'])==1
 link=wb.get_by_role('link',name='Download original file');expect(link).to_be_visible()
 with page.expect_download() as download: link.click()
 assert download.value.suggested_filename=='client-original.unknown';assert open(download.value.path(),'rb').read()==raw
 invoice=state['linkedInvoice'];line=wb.locator('.document-related tbody tr').filter(has_text=invoice)
 line.get_by_role('button',name='Open',exact=True).click();expect(wb).to_have_attribute('data-document-id',invoice);expect(wb.get_by_text('Attached customer purchase order',exact=True)).to_be_visible()
 with page.expect_download() as download:wb.get_by_role('link',name='Download original file').click()
 assert hashlib.sha256(open(download.value.path(),'rb').read()).digest()==hashlib.sha256(raw).digest()
 page.locator('#language-toggle').click();expect(page.locator('html')).to_have_attribute('dir','rtl');expect(wb.get_by_role('link',name='تنزيل الملف الأصلي')).to_be_visible()
 for width in [390,320,1440]:
  page.set_viewport_size({'width':width,'height':850});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),width
 assert not errors,errors;browser.close()
 print('CHROMIUM PASS: arbitrary file selection, bilingual draft preserved, committed-but-lost upload acknowledgement blocks invoice, exact replay, linked invoice and order byte-identical downloads, mobile layout')
