import os,sys,re
from playwright.sync_api import sync_playwright,expect
from ui_nav import open_rail_module
url=sys.argv[1].rstrip('/');date=os.environ['NEXT_USAGE_TO'];start=os.environ['NEXT_USAGE_FROM'];order=os.environ['NEXT_USAGE_ORDER']
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True,accept_downloads=True);p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url+'/login');p.locator('#login').fill('usageowner');p.locator('#key').fill(os.environ['NEXT_USAGE_KEY']);p.locator('#auth-submit').click();p.wait_for_url('**/desk')
 p.locator('.modulegrid [data-view=sales]').click();expect(p.locator('[data-stage=salesOverview]')).to_have_attribute('aria-current','page');stages=p.locator('.commercial-stages button').evaluate_all('(els)=>els.map(e=>e.dataset.stage)');assert stages.index('sales-physical')<stages.index('sales')
 def opened():
  p.locator('[data-stage=salesOrders]').click();p.locator('[data-record-id="'+order+'"] .sales-doc-link').click();expect(p.locator('.document-workbench')).to_have_attribute('data-document-id',order)
 opened()
 expect(p.get_by_role('button',name='ترحيل فاتورة كاملة',exact=True)).to_have_count(0);expect(p.locator('[name=hours0]')).to_have_count(0)
 h=p.locator('form').filter(has=p.locator('[name=equipmentReference]'));h.locator('[name=eventDate]').fill(start);h.locator('[name=eventReference]').fill('Handover client');h.locator('[name=equipmentReference]').fill('CRANE-1')
 p.once('dialog',lambda d:d.accept());h.get_by_role('button',name='تسجيل التسليم وبدء الخدمة').click()
 f=p.locator('form').filter(has=p.locator('[name=hours0]'));expect(f).to_be_visible();f.locator('[name=date]').fill(date);f.locator('[name=periodFrom]').fill(start);f.locator('[name=periodTo]').fill(date);f.locator('[name=reference]').fill('Customer monthly timesheet');f.locator('[name=hours0]').fill('271.50')
 expect(f.get_by_text('31,326.92',exact=False)).to_be_visible()
 f.locator('[name=customerTimesheetEvidence]').set_input_files({'name':'customer-hours.csv','mimeType':'text/csv','buffer':b'Total Hours,271.50\n'})
 p.once('dialog',lambda d:d.accept());f.get_by_role('button',name='مراجعة وترحيل فاتورة الساعات').click()
 expect(p.get_by_text('Customer monthly timesheet',exact=True)).to_be_visible(timeout=20000)
 hist=p.locator('.document-workbench').get_by_role('button',name=re.compile('^SI-')).first
 invoice=hist.inner_text();hist.click();expect(p.get_by_role('heading',name='ساعات العمل الفعلية المعتمدة')).to_be_visible(timeout=15000)
 expect(p.get_by_text('271.5',exact=True).first).to_be_visible();expect(p.get_by_text('115.384615',exact=True).first).to_be_visible();expect(p.frame_locator('.document-preview-area iframe').get_by_text('115.384615',exact=True)).to_be_visible()
 opened();ret=p.locator('form').filter(has=p.get_by_role('button',name='تسجيل إرجاع المعدة',exact=True));ret.locator('[name=eventDate]').fill(date);ret.locator('[name=eventReference]').fill('Returned by customer');p.once('dialog',lambda d:d.accept());ret.get_by_role('button',name='تسجيل إرجاع المعدة').click()
 close=p.locator('form').filter(has=p.locator('[name=reviewed]'));expect(close).to_be_visible(timeout=15000);close.locator('[name=eventDate]').fill(date);close.locator('[name=eventReference]').fill('Reviewed final hours');close.locator('[name=reviewed]').select_option('yes');p.once('dialog',lambda d:d.accept());close.get_by_role('button',name='إقفال أمر البيع بعد الإرجاع').click();expect(p.get_by_text('أمر البيع مقفل',exact=True)).to_be_visible(timeout=15000);expect(p.locator('[name=hours0]')).to_have_count(0)
 p.set_viewport_size({'width':390,'height':844});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert not errors,errors;b.close()
 print('CHROMIUM PASS: delivery first, customer issued timesheet upload and manually entered hours, actual invoice/print, return and reviewed closure, mobile')
