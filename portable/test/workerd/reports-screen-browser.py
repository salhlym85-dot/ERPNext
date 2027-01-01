import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');invoice=os.environ['NEXT_REPORT_ID']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
 ctx=b.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True,accept_downloads=True);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def login(page,name,key):
  page.goto(url+'/login');page.locator('#login').fill(name);page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 def hub():
  if not page.locator('.modulegrid [data-view=reports]').is_visible():
   page.locator('.wordmark').click();expect(page.locator('body')).to_have_class(re.compile('launcher'),timeout=15000)
  page.locator('.modulegrid [data-view=reports]').click();expect(page.get_by_role('heading',name='مركز التقارير',exact=True)).to_be_visible()
 def choose(id,group=None):
  if group is not None:
   g=page.locator('.report-chooser [name=group]');options=g.locator('option');value=options.filter(has_text=re.compile('^'+group+r' \(')).get_attribute('value');
   if g.input_value()!=value:
    with page.expect_response(lambda r:'/api/reports-preview' in r.url) as rs:g.select_option(value)
    assert rs.value.status==200,rs.value.text()
  sel=page.locator('.report-chooser [name=id]')
  if sel.input_value()!=id:
   with page.expect_response(lambda r:'/api/reports-preview' in r.url) as rs:sel.select_option(id)
   assert rs.value.status==200,rs.value.text()
  expect(page.locator('.report-chooser [name=id]')).to_have_value(id)
  expect(page.locator('.report-table')).to_be_visible()
 def filter(**values):
  f=page.locator('.report-filters')
  for k,v in values.items():
   x=f.locator('[name='+k+']')
   if x.evaluate('(el)=>el.tagName')=='SELECT':x.select_option(v)
   else:x.fill(v)
  with page.expect_response(lambda r:'/api/reports-preview' in r.url) as rs:f.get_by_role('button',name='تحديث التقرير').click()
  assert rs.value.status==200,rs.value.text()
  if 'query' in values:expect(page.locator('.report-filters [name=query]')).to_have_value(values['query'])
 def original(target):
  page.get_by_role('button',name='فتح الوحدة الأصلية').click();expect(page.locator('.rail-item[data-view='+target+']')).to_have_attribute('aria-current','page',timeout=15000)
  expect(page.locator('#screen')).to_have_attribute('aria-busy','false')
 login(page,'reportowner',os.environ['NEXT_REPORT_KEY']);hub()
 expect(page.locator('.report-catalog-grid')).to_be_visible();expect(page.locator('[data-report-id=trial]')).to_be_visible()
 page.get_by_role('searchbox',name='بحث باسم التقرير أو الغرض').fill('دفتر الأستاذ');expect(page.locator('[data-report-id=ledger]')).to_be_visible();expect(page.locator('[data-report-id=trial]')).to_have_count(0)
 page.get_by_role('searchbox',name='بحث باسم التقرير أو الغرض').fill('');expect(page.locator('[data-report-id=trial]')).to_be_visible()
 if os.environ.get('NEXT_REPORT_PROOF_DIR'):page.screenshot(path=os.environ['NEXT_REPORT_PROOF_DIR']+'/report-catalog.png',full_page=True)
 page.locator('[data-report-id=trial]').click();expect(page.get_by_role('heading',name='ميزان المراجعة',exact=True)).to_be_visible()
 choose('income','المحاسبة والقوائم المالية');expect(page.get_by_text('صافي الربح / الخسارة',exact=True)).to_be_visible()
 page.get_by_role('button',name='معاينة الطباعة',exact=True).click();frame=page.frame_locator('.report-preview-frame');expect(frame.locator('.next-report-letterhead')).to_be_visible();expect(frame.get_by_text('قائمة الدخل',exact=False).first).to_be_visible()
 expect(page.locator('.report-print-preview')).to_be_visible()
 page.locator('.report-preview-tools').get_by_role('button',name='+',exact=True).click();expect(page.locator('.report-preview-tools small')).to_have_text('125%')
 page.get_by_role('button',name='ملاءمة',exact=True).click();expect(page.locator('.report-preview-tools small')).to_have_text('100%')
 page.get_by_role('button',name='توسيع',exact=True).click();expect(page.locator('.report-preview-expanded')).to_be_visible();page.get_by_role('button',name='إغلاق التوسيع',exact=True).press('Escape');expect(page.locator('.report-preview-expanded')).to_have_count(0)
 if os.environ.get('NEXT_REPORT_PROOF_DIR'):page.screenshot(path=os.environ['NEXT_REPORT_PROOF_DIR']+'/report-print-preview.png',full_page=True)
 page.get_by_role('button',name='إغلاق المعاينة').click();expect(page.locator('.report-print-preview')).to_have_count(0)
 with page.expect_response(lambda r:'/api/reports-preview' in r.url) as rs:page.get_by_role('button',name='الفترة المالية',exact=True).click()
 assert rs.value.status==200

 with page.expect_popup() as po:page.get_by_role('link',name='طباعة التقرير').click()
 printpage=po.value;printpage.wait_for_load_state();assert 'قائمة الدخل' in printpage.locator('body').inner_text()
 if os.environ.get('NEXT_REPORT_PROOF_DIR'):
  import subprocess
  outfile=os.environ['NEXT_REPORT_PROOF_DIR']+'/report-income-print.pdf';printpage.pdf(path=outfile,prefer_css_page_size=True,print_background=True)
  info=subprocess.check_output(['pdfinfo',outfile],text=True);assert 'Pages:           1' in info,info
  assert 'Page size:' in info
 printpage.close()
 with page.expect_download() as dl:page.get_by_role('button',name='تصدير التقرير').click()
 assert dl.value.suggested_filename=='NEXT-income.csv';assert os.path.getsize(dl.value.path())>0
 original('accounting');expect(page.get_by_role('button',name='التقارير المالية',exact=True)).to_be_visible();expect(page.locator('select[name=report]')).to_have_value('income');hub()
 choose('financial-audit','المحاسبة والقوائم المالية');dt=__import__('datetime');now=dt.datetime.now(dt.timezone(dt.timedelta(hours=3))).date();today=now.isoformat();yesterday=(now-dt.timedelta(days=1)).isoformat();filter(**{'from':yesterday,'to':today,'query':invoice});row=page.locator('.report-table tbody tr').filter(has_text=invoice);expect(row).to_be_visible();event_day=row.first.locator('td').nth(1).inner_text()[:10];assert event_day in [yesterday,today];filter(**{'from':event_day,'to':event_day,'query':invoice});row=page.locator('.report-table tbody tr').filter(has_text=invoice);expect(row).to_be_visible();row.get_by_role('button',name='فتح',exact=True).click();expect(page.get_by_role('heading',name='القيد · '+invoice,exact=True)).to_be_visible();hub()
 choose('ledger','المحاسبة والقوائم المالية');filter(selector='1102');expect(page.get_by_text(re.compile('الرصيد الافتتاحي')).first).to_be_visible()
 choose('sales','المبيعات والمشتريات');filter(query=invoice);expect(page.locator('.report-table').get_by_text(invoice,exact=True)).to_be_visible();expect(page.locator('.report-table').get_by_text('230.00',exact=True)).to_be_visible()
 original('sales');expect(page.locator('.workspace-table').get_by_text(invoice,exact=True).first).to_be_visible();hub();choose('sales');filter(query=invoice);row=page.locator('.report-table tbody tr').filter(has_text=invoice);row.get_by_role('button',name='فتح',exact=True).click();expect(page.locator('.rail-item[data-view=sales]')).to_have_attribute('aria-current','page');expect(page.get_by_text(invoice,exact=False).first).to_be_visible();hub()
 choose('sales-by-customer','المبيعات والمشتريات');row=page.locator('.report-table tbody tr').filter(has_text='C · أحمد');expect(row).to_be_visible();row.get_by_role('button',name='فتح',exact=True).click();expect(page.locator('.commercial-party-filter')).to_contain_text('C');expect(page.locator('.commercial-register-table').get_by_text(invoice,exact=True)).to_be_visible();hub()
 choose('receivables','الذمم والنقدية');filter(to='2026-12-31',query=invoice);expect(page.locator('.report-table').get_by_text(invoice,exact=True)).to_be_visible();expect(page.locator('.report-table').get_by_text('180.00',exact=True)).to_be_visible()
 choose('bank','الذمم والنقدية');filter(selector='1105',query='STATEMENT-001');expect(page.locator('.report-table').get_by_text('STATEMENT-001',exact=True)).to_be_visible()
 choose('stock','المخزون');expect(page.locator('.report-table').get_by_text('RAW',exact=True).first).to_be_visible()
 choose('stock-ledger','المخزون');filter(item='RAW',selector='MAIN');expect(page.locator('.report-table').get_by_text('RAW',exact=True).first).to_be_visible();original('inventory');expect(page.get_by_role('heading',name='بطاقة حركة الصنف',exact=True)).to_be_visible();hub()
 choose('attendance','الموارد البشرية والمصروفات');filter(month='2026-12');expect(page.locator('.report-table').get_by_text('EMP1',exact=True).first).to_be_visible();original('hr');expect(page.get_by_text('الحضور',exact=False).first).to_be_visible();hub()
 choose('payroll','الموارد البشرية والمصروفات');filter(month='2026-12');expect(page.locator('.report-table').get_by_text('2026-12',exact=True)).to_be_visible()
 choose('projects','العمليات والمشاريع');expect(page.locator('.report-table').get_by_text('Core project',exact=True)).to_be_visible()
 choose('pos-shifts','العمليات والمشاريع');expect(page.locator('.report-table').get_by_text('11.50',exact=True).first).to_be_visible()
 choose('manufacturing','العمليات والمشاريع');expect(page.locator('.report-table').get_by_text('BOM1',exact=True).first).to_be_visible()
 choose('sales','المبيعات والمشتريات');filter(query='')
 for width in [320,360,390,768,1024,1440]:
  page.set_viewport_size({'width':width,'height':850})
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'overflow at {width}'
  assert page.locator('.report-table').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),f'table overflow {width}'
  expect(page.get_by_role('heading',name='مركز التقارير',exact=True)).to_be_visible()
 if os.environ.get('NEXT_REPORT_PROOF_DIR'):
  proof=os.environ['NEXT_REPORT_PROOF_DIR'];page.set_viewport_size({'width':1440,'height':950});page.screenshot(path=proof+'/reports-desktop.png');page.set_viewport_size({'width':390,'height':850});page.screenshot(path=proof+'/reports-mobile.png')
 # Confirm actual role-scoped catalog and the absence of stock costs.
 restricted=b.new_context(viewport={'width':390,'height':850},ignore_https_errors=True).new_page();login(restricted,'reportbranch',os.environ['NEXT_REPORT_BRANCH_KEY']);restricted.locator('.modulegrid [data-view=reports]').click();expect(restricted.get_by_role('heading',name='مركز التقارير',exact=True)).to_be_visible()
 expect(restricted.locator('[data-report-id]')).to_have_count(4);restricted.locator('[data-report-id=stock]').click();expect(restricted.locator('.report-chooser [name=id] option')).to_have_count(4);assert not restricted.get_by_text('ميزان المراجعة',exact=True).is_visible();expect(restricted.locator('.report-table').get_by_text('EAST warehouse',exact=True)).to_be_visible();assert not restricted.locator('.report-table').get_by_text('WEST warehouse',exact=True).is_visible();assert 'القيمة (هللة)' not in restricted.locator('.report-table').inner_text()
 assert not errors,errors
 print('PASS: actual report hub navigation, date/status/account filtering, original screen drilldown, CSV/PDF, restricted browser, 320–1440 responsive')
 b.close()
