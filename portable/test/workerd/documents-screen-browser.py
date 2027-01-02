import os,sys,json,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
ids=json.loads(os.environ['NEXT_DOCUMENT_IDS'])
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
 c=b.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True,accept_downloads=True)
 page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('documentowner');page.locator('#key').fill(os.environ['NEXT_DOCUMENT_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 def register():
  if not page.locator('.modulegrid [data-view=documents]').is_visible():
   page.locator('.wordmark').click()
   expect(page.locator('body')).to_have_class(re.compile('launcher'),timeout=15000)
  page.locator('.modulegrid [data-view=documents]').click()
  expect(page.get_by_role('heading',name='مركز المستندات',exact=True)).to_be_visible()
 def find(family,key):
  f=page.locator('form').filter(has=page.locator('[name=family]'))
  f.locator('[name=family]').select_option(family)
  f.locator('[name=query]').fill(ids[key])
  with page.expect_response(lambda r:'/api/documents-view' in r.url) as result:
   f.get_by_role('button',name='بحث وتصفية').click()
  assert result.value.status==200
  row=page.locator('tbody tr').filter(has=page.locator('td:first-child').filter(has_text=re.compile('^'+re.escape(ids[key])+'$')))
  expect(row).to_have_count(1);assert row.locator('button').count()==1 and row.locator('a').count()==0
  return row
 def drill(family,key,text):
  r=find(family,key);r.locator('td').nth(1).click();page.get_by_role('button',name='فتح المصدر الأصلي').click()
  target={'confirmations':'contacts'}.get(family,family)
  if key=='quote': target='sales'
  expect(page.locator('.rail-item[data-view='+target+']')).to_have_attribute('aria-current','page',timeout=15000)
  if key=='quote':expect(page.locator('[data-stage=quotes]')).to_have_attribute('aria-current','page')
  expect(page.locator('#screen')).to_have_attribute('aria-busy','false')
  expect(page.get_by_text(text,exact=False).first).to_be_visible(timeout=15000)
  if key=='confirmation':
   expect(page.get_by_role('heading',name='الخطاب المحدد · '+ids[key],exact=True)).to_be_visible();expect(page.frame_locator('iframe[title="معاينة المصادقة '+ids[key]+'"]').get_by_text(ids[key],exact=False).first).to_be_visible()
  register()
 register()
 r=find('sales','invoice')
 r.locator('td').nth(1).click();expect(page.locator('.register-preview')).to_contain_text(ids['invoice']);expect(page.frame_locator('.register-preview iframe').get_by_text(ids['invoice'],exact=False).first).to_be_visible();page.screenshot(path='/tmp/next-register-preview-desktop.png',full_page=True);page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.locator('.register-preview iframe').scroll_into_view_if_needed();page.locator('.register-preview iframe').screenshot(path='/tmp/next-register-preview-mobile-frame.png');page.set_viewport_size({'width':1440,'height':950});page.get_by_role('button',name='العودة إلى السجل').click()
 with page.expect_popup() as pop:
  r.locator('.record-open-link').click();page.get_by_role('link',name='طباعة المستند').click()
 printed=pop.value;printed.wait_for_load_state();assert ids['invoice'] in printed.locator('body').inner_text();printed.close();page.get_by_role('button',name='العودة إلى السجل').click()
 drill('sales','invoice',ids['invoice'])
 drill('sales','quote',ids['quote'])
 drill('confirmations','confirmation','مصادقة الرصيد')
 drill('payments','receipt','تفاصيل السند')
 drill('inventory','stock',ids['stock'])
 drill('inventory','count',ids['count'])
 drill('expenses','expense','تفاصيل المصروف')
 file=find('expenses','file')
 file.locator('.record-open-link').click();expect(page.locator('.register-preview img')).to_be_visible();assert page.locator('.register-preview img').evaluate('(img)=>img.complete&&img.naturalWidth>0')
 with page.expect_download() as f:page.get_by_role('link',name='تنزيل الملف').click()
 assert f.value.suggested_filename=='receipt.png';assert os.path.getsize(f.value.path())>0;page.get_by_role('button',name='العودة إلى السجل').click()
 hr=find('hr','hr');hr.locator('.record-open-link').click()
 with page.expect_download() as f:page.get_by_role('link',name='تنزيل الملف').click()
 assert f.value.suggested_filename=='employee-private.png'
 page.get_by_role('button',name='فتح المصدر الأصلي').click();expect(page.locator('.rail-item[data-view=hr]')).to_have_attribute('aria-current','page');expect(page.get_by_text('employee-private.png',exact=True)).to_be_visible();register()
 drill('payroll','run','مسير')
 drill('projects','project','Core project')
 drill('assets','asset','Asset')
 drill('rental','rental',ids['rental'])
 drill('manufacturing','bom','Recipe')
 drill('manufacturing','order',ids['order'])
 drill('pos','pos',ids['pos'])
 with page.expect_download() as download:page.get_by_role('button',name='تصدير نتائج البحث').click()
 assert download.value.suggested_filename=='NEXT-documents.csv'
 # Reset to all documents and exercise mobile layouts.
 page.get_by_role('button',name='إعادة ضبط').click();expect(page.locator('[name=query]')).to_have_value('')
 expect(page.get_by_role('link',name='طباعة السجل')).to_be_visible()
 assert page.locator('.documents-table').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'), 'register actions clipped at desktop'
 for width in [320,360,390,768,1024,1440]:
  page.set_viewport_size({'width':width,'height':850})
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'overflow at {width}'
  assert page.locator('.documents-table').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),f'table clipped at {width}'
  expect(page.get_by_role('heading',name='مركز المستندات',exact=True)).to_be_visible()
 assert not errors,errors
 print('PASS: real browser unified document source drilldown, official print, direct protected attachments, CSV, 320–1440 layout')
 if os.environ.get('NEXT_DOCUMENT_PROOF_DIR'):
  proof=os.environ['NEXT_DOCUMENT_PROOF_DIR'];page.set_viewport_size({'width':1440,'height':950});page.screenshot(path=proof+'/register-desktop.png',full_page=False);page.set_viewport_size({'width':390,'height':850});page.screenshot(path=proof+'/register-mobile.png',full_page=False)
 b.close()
