from ui_nav import open_rail_module
"""Browser tests against an isolated actual Workers runtime."""
import os,sys,datetime,json
from playwright.sync_api import sync_playwright,expect
expect.set_options(timeout=20000)
url=sys.argv[1].rstrip('/')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('NEXT_CHROMIUM_BINARY','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(ignore_https_errors=url.startswith('https://127.0.0.1:'),viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');expect(page.locator('body')).to_have_class('next-login-split')
 page.screenshot(path='/tmp/next-operational-login.png')
 expect(page.locator('#key')).to_have_attribute('type','password');page.locator('#toggle-key').click();expect(page.locator('#key')).to_have_attribute('type','text');page.locator('#toggle-key').click();expect(page.locator('#key')).to_have_attribute('type','password')
 for width in [360,390,768,1024,1440]:
  page.set_viewport_size({'width':width,'height':850});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'login overflow at {width}'
  expect(page.locator('#auth-submit')).to_be_visible()
 page.set_viewport_size({'width':1440,'height':950})
 expect(page.locator('#switch')).to_have_count(0)
 def login(name):
  key=json.loads(os.environ['NEXT_LOCAL_FIXTURES'])[name]
  page.locator('#login').fill(name);page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk',timeout=9000)
  return key
 home_requests=[];page.on('request',lambda req:home_requests.append(req.url))
 key=login('browserowner')
 expect(page.get_by_role('heading',name='إعداد مساحة العمل')).to_be_visible()
 def fill(name,value,scope=page):scope.locator('input[name="'+name+'"]').fill(value)
 fill('name','منشأة اختبار');fill('legalName','شركة اختبار');fill('city','الخبر')
 year=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).year
 fill('openFrom',f'{year-1}-01-01');fill('openTo',f'{year-1}-12-31')
 page.locator('#screen form button[type=submit]').first.click()
 expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible();expect(page.get_by_text('تاريخ اليوم خارج الفترة المالية المفتوحة',exact=False)).to_be_hidden()
 expect(page.locator('.rail')).to_be_hidden()
 expect(page.locator('.modulegrid .orb')).to_have_count(18);expect(page.locator('.modulegrid [data-view=payroll]')).to_be_visible();expect(page.locator('.modulegrid [data-view=assets]')).to_be_visible()
 for width in [320,360,390,768,1024,1440]:
  page.set_viewport_size({'width':width,'height':850})
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'launcher overflow at {width}'
  assert page.evaluate('Array.from(document.querySelectorAll(".orb img")).every(i=>i.complete && i.naturalWidth)') or page.wait_for_function('Array.from(document.querySelectorAll(".orb img")).every(i=>i.complete && i.naturalWidth)')
 page.screenshot(path='/tmp/next-operational-home.png',full_page=True)
 expect(page.locator('.home-metric')).to_have_count(0);expect(page.locator('.modulegrid [data-view=accounting]')).to_have_count(1)
 assert any(x.endswith('/api/home') for x in home_requests) and not any(x.endswith('/api/state') for x in home_requests),home_requests
 page.route('**/api/sales-list',lambda route:route.fulfill(status=503,content_type='application/json',body='{}'));page.locator('.modulegrid [data-view=sales]').click();expect(page.locator('#status')).to_contain_text('تعذر فتح');expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible();page.unroute('**/api/sales-list')
 # Search goes to the actual permitted module; hidden development links are not clickable.
 page.locator('#global-search').fill('المبيعات');expect(page.locator('#search-results').get_by_role('button',name='المبيعات',exact=True)).to_be_visible();page.locator('#search-results').get_by_role('button',name='المبيعات',exact=True).click();expect(page.get_by_role('heading',name='المبيعات التجارية',exact=True)).to_be_visible()
 page.locator('#global-search').fill('ليس موجود');expect(page.get_by_text('لا توجد وحدات مطابقة متاحة لحسابك')).to_be_visible();page.keyboard.press('Escape');expect(page.locator('#search-results')).to_be_hidden()
 # Actual member/session and collaboration engine: notification belongs to the owner.
 member=page.evaluate("async()=>{const r=await fetch('/api/member/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'browserstaff',role:'sales'})});return {status:r.status,data:await r.json()}}");assert member['status']==200,member['status']
 staffctx=browser.new_context(ignore_https_errors=url.startswith('https://127.0.0.1:'),viewport={'width':390,'height':844});staff=staffctx.new_page();staff.goto(url+'/login');staff.locator('#login').fill('browserstaff');staff.locator('#key').fill(member['data']['key']);staff.locator('#auth-submit').click();staff.wait_for_url('**/desk',timeout=9000);expect(staff.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible()
 expect(staff.locator('.modulegrid [data-view=assets]')).to_have_count(0);expect(staff.locator('.modulegrid [data-view=payroll]')).to_have_count(0);expect(staff.locator('.modulegrid [data-view=accounting]')).to_have_count(0);expect(staff.locator('.modulegrid [data-view=purchases]')).to_have_count(0);staff.locator('#global-search').fill('المحاسبة');expect(staff.get_by_text('لا توجد وحدات مطابقة متاحة لحسابك')).to_be_visible()
 msg=staff.evaluate("async()=>{const r=await fetch('/api/message-send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:'browser-notice',recipient:'browserowner',parent:null,subject:'تنبيه اختبار',body:'رسالة داخلية'})});return r.status}");assert msg==200,msg
 staffctx.close();page.locator('#refresh').click();expect(page.locator('#notice-count')).to_have_text('1');page.locator('#notice-button').click();expect(page.locator('#notice-panel .notice-row')).to_have_count(1);page.locator('#notice-panel').get_by_role('button',name='تحديد كمقروء').click();expect(page.locator('#notice-count')).to_be_hidden();page.locator('#notice-panel').get_by_role('button',name='إغلاق').click();expect(page.locator('#notice-panel')).to_be_hidden()
 nav=page.locator('.rail')
 def go(v):
  parent={'quotes':'sales','salesOrders':'sales','purchaseOrders':'purchases'}.get(v,v)
  if page.locator('body.launcher').count():
   page.locator('.modulegrid [data-view="'+parent+'"]').click()
   if v==parent and parent in ('sales','purchases'):page.locator('[data-stage="'+parent+'"]').click()
  else:
   open_rail_module(page,parent)
  if v!=parent:page.locator('[data-stage="'+v+'"]').click()
  expect(page.get_by_role('heading',name={'sales':'المبيعات التجارية','purchases':'المشتريات','contacts':'العملاء والموردون','inventory':'المخزون والجرد','payments':'المدفوعات','accounting':'المحاسبة','settings':'الإعدادات','quotes':'عروض الأسعار','salesOrders':'أوامر البيع','purchaseOrders':'أوامر الشراء'}[v],exact=True)).to_be_visible()
  if v=='contacts':expect(page.locator('.contact-metrics')).to_be_visible()
  elif v in ('sales','purchases','quotes','salesOrders','purchaseOrders'):expect(page.locator('.commercial-register-table')).to_be_visible()
  elif v=='inventory':expect(page.locator('.sales-metrics')).to_be_visible()
 go('contacts');page.get_by_role('button',name='إضافة جهة').click()
 form=page.locator('#screen form')
 fill('code','S1',form);fill('name','مورد اختبار',form);form.locator('[name=kind]').select_option('Supplier');fill('email','supplier@example.invalid',form);form.locator('button[type=submit]').click()
 expect(page.get_by_role('heading',name='مورد اختبار',exact=True)).to_be_visible();expect(page.get_by_text('supplier@example.invalid',exact=True)).to_be_visible();page.get_by_role('button',name='رجوع إلى الدليل').click();page.get_by_role('button',name='إضافة جهة').click()
 fill('code','C1',form);fill('name','عميل اختبار',form);form.locator('[name=kind]').select_option('Customer');fill('phone','+966500000001',form);form.locator('button[type=submit]').click()
 expect(page.get_by_role('heading',name='عميل اختبار',exact=True)).to_be_visible();expect(page.get_by_text('+966500000001',exact=True)).to_be_visible();page.get_by_role('button',name='تعديل البيانات').click();fill('city','الخبر',form);form.locator('button[type=submit]').click();expect(page.get_by_text('الخبر',exact=True)).to_be_visible();page.get_by_role('button',name='سجل التعديلات',exact=True).click();page.get_by_role('button',name='عرض الإصدار').first.click();expect(page.get_by_role('heading',name='بيانات الإصدار 2')).to_be_visible();page.get_by_role('button',name='إغلاق العرض').click()
 page.get_by_role('button',name='رجوع إلى الدليل').click();page.get_by_role('searchbox',name='بحث في الجهات').fill('C1');expect(page.locator('#screen tbody tr')).to_have_count(1);page.locator('#screen tbody tr').get_by_role('button',name='فتح').click();expect(page.get_by_role('heading',name='عميل اختبار',exact=True)).to_be_visible()
 go('inventory');page.get_by_role('button',name='دليل الأصناف',exact=True).click();page.get_by_role('button',name='إضافة صنف',exact=True).click();form=page.locator('#screen form').first
 fill('code','A',form);fill('name','صنف اختبار',form);form.locator('[name=warehouse]').select_option('MAIN');form.locator('button[type=submit]').click()
 expect(page.get_by_text('صنف اختبار',exact=True)).to_be_visible()
 go('purchases');page.get_by_role('button',name='فاتورة جديدة').click();actual_date=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date().isoformat();assert page.locator('#screen input[name=date]').input_value()==actual_date;assert page.locator('#screen input[name=date]').evaluate('(e)=>e.validity.rangeOverflow');page.get_by_role('button',name='إلغاء',exact=True).click()
 go('settings');page.locator('.settings-navigation').get_by_role('button',name='بيانات المنشأة',exact=True).click();company_form=page.locator('#screen form').first;fill('openFrom',f'{year}-01-01',company_form);fill('openTo',f'{year}-12-31',company_form);company_form.locator('button[type=submit]').click();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible();assert page.evaluate("async()=>{const s=await (await fetch('/api/state')).json();return s.company.open_from}")==f'{year}-01-01'
 def invoice(view,party,qty,price):
  go(view);page.get_by_role('button',name='فاتورة جديدة').click()
  f=page.locator('#screen form');f.locator('[name=party]').select_option(party)
  f.locator('[name=item]').select_option('A');f.locator('[name=quantity]').fill(qty);f.locator('[name=unitPrice]').fill(price)
  f.locator('button[type=submit]').click();expect(page.locator('.commercial-register-table .sales-doc-link').first).to_be_visible()
 invoice('purchases','S1','10','40');invoice('sales','C1','2','60')
 page.screenshot(path='/tmp/next-operational-sales.png',full_page=True)
 row=page.locator('#screen tbody tr').first;invoice_id=row.locator('td').first.inner_text();row.locator('.sales-doc-link').click()
 expect(page.get_by_role('button',name='عناصر القيد المحاسبي',exact=True)).to_be_visible();page.get_by_role('button',name='عناصر القيد المحاسبي',exact=True).click();expect(page.get_by_role('button',name='فتح القيد المحاسبي',exact=True)).to_be_visible()
 # Launcher filter and global search open the original record without guessing.
 page.locator('.wordmark').click();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible()
 expect(page.locator('.home-dashboard:visible,.home-recent-row:visible,.fiscal-due-banner:visible')).to_have_count(0)
 page.locator('.modulegrid [data-view=sales]').click();expect(page.locator('.commercial-overview')).to_be_visible();expect(page.locator('.overview-recent-row').filter(has_text=invoice_id)).to_be_visible()
 page.locator('select[name=dashboardScope]').select_option('today');expect(page.locator('.commercial-overview-head p')).to_contain_text(actual_date)
 page.locator('.wordmark').click();expect(page.locator('.modulegrid')).to_be_visible()
 page.locator('#global-search').fill(invoice_id);expect(page.locator('.record-search').filter(has_text=invoice_id)).to_be_visible();page.locator('.record-search').filter(has_text=invoice_id).click()
 expect(page.get_by_role('button',name='عناصر القيد المحاسبي',exact=True)).to_be_visible();page.get_by_role('button',name='عناصر القيد المحاسبي',exact=True).click();expect(page.get_by_role('button',name='فتح القيد المحاسبي',exact=True)).to_be_visible()
 with ctx.expect_page() as pop:page.get_by_role('button',name='معاينة وطباعة').click()
 printed=pop.value;printed.wait_for_load_state();expect(printed.get_by_text('INTERNAL DOCUMENT — NOT A TAX INVOICE',exact=False)).to_be_visible();printed.close()
 go('payments');page.get_by_role('button',name='سند جديد',exact=True).click();page.locator('select[name=party]').select_option('C1');page.get_by_role('button',name='فتح التسويات').click()
 f=page.locator('.payment-operation');f.locator('select[name=account]').select_option('1102');f.get_by_role('textbox',name='المبلغ المخصص '+invoice_id,exact=True).fill('50')
 # Reproduce an actual committed receipt with a deliberately failed view refresh.
 before=page.evaluate("async id=>(await (await fetch('/api/state')).json()).documents.find(d=>d.id===id).outstanding",invoice_id)
 page.route('**/api/payment-view',lambda route:route.fulfill(status=503,content_type='application/json',body='{}'))
 page.once('dialog',lambda dialog:dialog.accept());f.get_by_role('button',name='اعتماد وترحيل').click();expect(page.locator('#status')).to_contain_text('تم ترحيل العملية بنجاح');expect(f.get_by_role('button',name='اعتماد وترحيل')).to_be_disabled()
 page.unroute('**/api/payment-view');actual=page.evaluate("async id=>(await (await fetch('/api/state')).json()).documents.find(d=>d.id===id).outstanding",invoice_id);assert actual==before-5000
 page.locator('#status').get_by_role('button',name='استكمال تحديث الشاشة').click();expect(page.get_by_text('تم الحفظ بنجاح')).to_be_visible();after=page.evaluate("async id=>(await (await fetch('/api/state')).json()).documents.find(d=>d.id===id).outstanding",invoice_id);assert after==actual
 # Hold the supplier reload at the network boundary: the previous
 # customer's allocations must be disabled immediately, before the response.
 page.locator('select[name=side]').select_option('Supplier');page.locator('select[name=party]').select_option('S1')
 def delayed_supplier(route):
  old=page.locator('.payment-operation')
  expect(old.get_by_role('textbox',name='المبلغ المخصص '+invoice_id,exact=True)).to_be_disabled()
  expect(old.get_by_role('button',name='اعتماد وترحيل')).to_be_disabled()
  route.continue_()
 page.route('**/api/payment-view',delayed_supplier);page.get_by_role('button',name='فتح التسويات').click()
 f=page.locator('.payment-operation');expect(f.locator('input[name^="amount-PI-"]')).to_be_visible();page.unroute('**/api/payment-view',delayed_supplier)
 f.locator('select[name=account]').select_option('1102');f.locator('input[name^="amount-PI-"]').fill('40');expect(f.get_by_role('button',name='اعتماد وترحيل')).to_be_enabled()
 def lost(route):
  actual=route.fetch();assert actual.status==200,actual.status;route.abort()
 page.route('**/api/allocated-payment',lost);page.once('dialog',lambda dialog:dialog.accept());f.get_by_role('button',name='اعتماد وترحيل').click();expect(page.locator('#status')).to_contain_text('لم تتأكد نتيجة إرسال العملية');page.unroute('**/api/allocated-payment');page.reload();expect(page.locator('#status')).to_contain_text('لم تتأكد نتيجة إرسال العملية');page.locator('#status').get_by_role('button',name='التحقق من نفس العملية').click();expect(page.get_by_text('تم الحفظ بنجاح')).to_be_visible();go('payments')
 assert page.evaluate("async()=>{const s=await (await fetch('/api/state')).json();return s.documents.filter(d=>d.kind==='Allocated Payment'&&d.paymentType==='Pay').length}")==1
 row=page.locator('#screen tbody tr').filter(has_text='صرف').last;expect(row).to_contain_text('صرف')
 row.locator('.record-open-link').click();expect(page.get_by_role('button',name='طباعة السند',exact=True)).to_be_visible()
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة السند',exact=True).click()
 printed=pop.value;printed.wait_for_load_state();expect(printed.get_by_text('سند صرف',exact=False)).to_be_visible();printed.close()
 go('accounting');expect(page.get_by_role('heading',name='الملخص الدفتري',exact=True)).to_be_visible();page.get_by_role('button',name='التقارير المالية',exact=True).click();expect(page.get_by_role('heading',name='ميزان المراجعة',exact=True)).to_be_visible()
 page.screenshot(path='/tmp/next-operational-ledger.png',full_page=True)
 go('contacts');page.get_by_role('searchbox',name='بحث في الجهات').fill('C1');expect(page.locator('#screen tbody tr')).to_have_count(1);page.locator('#screen tbody tr').get_by_role('button',name='فتح').click();expect(page.get_by_text(invoice_id,exact=True)).to_be_visible();page.get_by_role('button',name='كشف الحساب',exact=True).click();page.get_by_role('button',name='عرض كشف الحساب').click();expect(page.get_by_text('الرصيد الختامي',exact=True)).to_be_visible()
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة كشف الحساب').click()
 printed=pop.value;printed.wait_for_load_state();expect(printed.get_by_text('كشف حساب عميل / Account statement')).to_be_visible();printed.evaluate('document.fonts.ready');printed.pdf(path='/tmp/next-contact-statement-short.pdf',format='A4');printed.close();import subprocess;info=subprocess.check_output(['pdfinfo','/tmp/next-contact-statement-short.pdf'],text=True);assert 'Pages:' in info and any(line.split()[-1]=='1' for line in info.splitlines() if line.startswith('Pages:'));assert invoice_id in subprocess.check_output(['pdftotext','/tmp/next-contact-statement-short.pdf','-'],text=True)
 page.get_by_role('button',name='رجوع إلى الدليل').click()
 statuses=page.evaluate("async()=>Promise.all(Array.from({length:51},(_,i)=>fetch('/api/party',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'TMP'+String(i).padStart(2,'0'),kind:'Customer',name:i===0?'=sample':'Synthetic '+i,vat:'',city:'',expected:null})}).then(r=>r.status)))");assert statuses==[200]*51,statuses
 page.get_by_role('searchbox',name='بحث في الجهات').fill('TMP');expect(page.locator('#screen tbody tr')).to_have_count(25);page.get_by_role('button',name='التالي').click();expect(page.locator('#screen .pagination span')).to_contain_text('2 / 3');page.get_by_role('button',name='التالي').click();expect(page.locator('#screen tbody tr')).to_have_count(1);expect(page.get_by_role('button',name='التالي')).to_be_disabled()
 with page.expect_download() as csv_download:page.get_by_role('button',name='تصدير النتائج CSV').click()
 import csv
 with open(csv_download.value.path(),encoding='utf-8-sig',newline='') as exported:csv_rows=list(csv.reader(exported))
 assert len(csv_rows)==52 and csv_rows[1][2]=="'=sample" and len({r[0] for r in csv_rows[1:]})==51
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.locator('#screen tbody tr').get_by_role('button',name='فتح').click();expect(page.get_by_role('heading',name='Synthetic 50')).to_be_visible();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.screenshot(path='/tmp/next-contact-mobile.png',full_page=True);page.set_viewport_size({'width':1440,'height':950})

 page.locator('#logout').click();page.wait_for_url('**/login');page.locator('#login').fill('browserowner');page.locator('#key').fill('nxk_'+'0'*64);page.locator('#auth-submit').click();expect(page.locator('#login-status')).to_contain_text('غير صحيح');expect(page.locator('#auth-submit')).to_be_enabled();page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk',timeout=9000)
 expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible()
 go('sales');expect(page.locator('.commercial-register-table').get_by_text(invoice_id,exact=True)).to_be_visible()
 go('quotes');page.get_by_role('button',name='عرض سعر جديد').click();page.locator('[data-activity=MaterialSupply]').click();page.get_by_role('button',name='إضافة منتج').click()
 form=page.locator('#screen form');form.locator('[name=party]').select_option('C1')
 form.locator('[name=item]').select_option('A');form.locator('[name=unitPrice]').fill('80');form.locator('button[type=submit]').click()
 expect(page.locator('.commercial-register-table .sales-doc-link')).to_have_count(1)
 expect(page.locator('.commercial-register-table tbody tr').first).to_contain_text('92.00')
 page.screenshot(path='/tmp/next-quote.png',full_page=True)
 page.locator('.commercial-register-table tbody tr').first.locator('.sales-doc-link').click()
 page.once('dialog',lambda d:d.accept())
 page.get_by_role('button',name='تحويل إلى أمر بيع').click()
 expect(page.get_by_text('تم تحويل عرض السعر إلى أمر بيع؛ التعديل مقفل.')).to_be_visible()
 expect(page.locator('[data-stage=quotes]')).to_have_attribute('aria-current','page')
 linked=page.locator('.document-related tbody tr').filter(has_text='أمر بيع');expect(linked).to_have_count(1)
 quote_id=page.locator('.document-workbench').get_attribute('data-document-id')
 linked.locator('[data-preview-record]').click()
 expect(page.locator('.document-preview-name')).to_have_text(linked.locator('[data-preview-record]').inner_text())
 expect(page.locator('.document-workbench')).to_have_attribute('data-document-id',quote_id)
 expect(page.locator('.document-preview-area iframe')).to_be_visible()
 linked.get_by_role('button',name='فتح',exact=True).click()
 expect(page.locator('[data-stage=salesOrders]')).to_have_attribute('aria-current','page')
 expect(page.locator('.document-related tbody tr').filter(has_text='عرض سعر')).to_have_count(1)
 page.once('dialog',lambda d:d.accept())
 page.locator('form').filter(has=page.get_by_role('button',name='ترحيل إذن تسليم',exact=True)).locator('[name=qty0]').fill('1');page.get_by_role('button',name='ترحيل إذن تسليم',exact=True).click();expect(page.get_by_role('button',name='فوترة الكميات المسلّمة',exact=True)).to_be_visible();page.locator('form').filter(has=page.get_by_role('button',name='فوترة الكميات المسلّمة',exact=True)).locator('[name=qty0]').fill('1');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='فوترة الكميات المسلّمة',exact=True).click()
 expect(page.locator('.document-related tbody tr').filter(has_text='فاتورة مبيعات')).to_have_count(1)
 expect(page.locator('.document-related tbody tr').filter(has_text='إذن تسليم')).to_have_count(1)
 go('sales');expect(page.locator('.sales-metrics .home-metric span').first).to_have_text('الفواتير (2)')
 go('quotes');expect(page.locator('.commercial-register-table .sales-doc-link')).to_have_count(1);expect(page.locator('.commercial-register-table tbody tr').first).to_contain_text('تم التحويل')
 go('purchaseOrders');expect(page.locator('.commercial-register-table .sales-doc-link')).to_have_count(0)
 page.get_by_role('button',name='أمر شراء جديد').click()
 f=page.locator('#screen form');f.locator('[name=party]').select_option('S1')
 f.locator('[name=item]').select_option('A');f.locator('[name=unitPrice]').fill('40');f.locator('button[type=submit]').click()
 expect(page.locator('.commercial-register-table .sales-doc-link')).to_have_count(1)
 expect(page.locator('.commercial-register-table tbody tr').first).to_contain_text('46.00')
 page.locator('.wordmark').click();expect(page.locator('.rail')).to_be_hidden()
 page.reload();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible()
 page.set_viewport_size({'width':390,'height':844});expect(page.locator('#global-search')).to_be_visible();page.screenshot(path='/tmp/next-operational-mobile.png',full_page=True)
 assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'mobile home overflow'
 go('sales');expect(page.locator('.commercial-register-table').get_by_text(invoice_id,exact=True)).to_be_visible()
 page.locator('#menu').click();expect(page.locator('.rail')).to_be_visible()
 open_rail_module(page,"sales");expect(page.locator('.rail')).to_be_hidden();page.locator('[data-stage=quotes]').click()
 expect(page.locator('.commercial-register-table .sales-doc-link')).to_have_count(1);expect(page.locator('.commercial-register-table tbody tr').first).to_contain_text('تم التحويل')
 assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'mobile table overflow'

 page.set_viewport_size({'width':1440,'height':950});go('settings');page.locator('.settings-navigation').get_by_role('button',name='نسخة احتياطية مشفرة',exact=True).click()
 b=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='نسخة احتياطية مشفرة'))
 phrase='browser-local-test-archive-phrase'
 fill('passphrase',phrase,b);fill('repeat',phrase,b)
 with page.expect_download() as dl:b.get_by_role('button',name='تنزيل نسخة مشفرة').click()
 archive_path=dl.value.path();assert archive_path and dl.value.suggested_filename.endswith('.nextbackup')
 page.locator('#logout').click();page.wait_for_url('**/login')
 login('browserrecover')
 b=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='استعادة نسخة محفوظة'));expect(b).to_be_visible()
 b.locator('input[name=archive]').set_input_files(archive_path)
 fill('passphrase','invalid-browser-passphrase',b);b.get_by_role('button',name='استعادة والتحقق').click();expect(b.get_by_text('تعذرت الاستعادة:',exact=False)).to_be_visible()
 fill('passphrase',phrase,b);b.get_by_role('button',name='استعادة والتحقق').click();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible()
 go('sales');expect(page.locator('.commercial-register-table').get_by_text(invoice_id,exact=True)).to_be_visible()
 # Actual year management through the owner-facing settings screen, with posted old-year data.
 page.locator('#logout').click();page.wait_for_url('**/login');login('browserfiscal');expect(page.get_by_role('heading',name='إعداد مساحة العمل')).to_be_visible()
 fill('name','منشأة السنوات');fill('legalName','منشأة السنوات');fill('openFrom',f'{year-1}-01-01');fill('openTo',f'{year-1}-12-31');page.locator('#screen form button[type=submit]').first.click();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible()
 olddate=f'{year-1}-12-31'
 sample=page.evaluate("""async date=>{const post=async(p,v)=>{const r=await fetch('/api/'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});if(!r.ok)throw Error(p+':'+r.status);return r.json()};await post('party',{code:'C',kind:'Customer',name:'عميل السنوات',vat:'',city:''});await post('item',{code:'SV',name:'خدمة',stock:false,wholeUnit:false,warehouse:''});return (await post('invoice',{requestId:'old-year-ui',kind:'Sales Invoice',date,party:'C',lines:[{item:'SV',quantity:'1',unitPrice:'100'}],discount:'0',included:false})).result.id}""",olddate)
 page.locator('#refresh').click();go('settings');page.locator('.settings-navigation').get_by_role('button',name='إدارة السنوات والفترات المالية',exact=True).click();period=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='إدارة السنوات والفترات المالية'));expect(period.get_by_role('button',name='فتح وتفعيل الفترة')).to_be_visible();expect(period.locator('input[name=from]')).to_have_value(f'{year}-01-01');page.once('dialog',lambda dialog:dialog.accept());period.get_by_role('button',name='فتح وتفعيل الفترة').click();expect(period.get_by_text(f'FY-{year}-01-01',exact=True)).to_be_visible();expect(period.get_by_text('غير نشطة، غير مقفلة',exact=True)).to_be_visible()
 period.get_by_role('button',name='معاينة الإقفال').click();expect(period.get_by_text('صافي الربح المحسوب:',exact=False)).to_be_visible();expect(period.get_by_text('تجهيز وفحص تلقائي دون ترحيل')).to_be_visible();period.get_by_role('button',name='مراجعة يدوية موجهة').click();expect(period.get_by_text('مراجعة يدوية موجهة دون ترحيل')).to_be_visible();forbidden=period.get_by_role('button',name='اعتماد الإقفال النهائي');expect(forbidden).to_be_visible();assert not period.locator('.fiscal-period-detail form').evaluate('(f)=>f.checkValidity()')
 for field_review in period.locator('.fiscal-period-detail input[name^=reason_]').all():field_review.fill('مراجعة بيانات اختبار معزولة')
 for field_review in period.locator('.fiscal-period-detail input[name^=evidence_]').all():field_review.fill('FIXTURE-EVIDENCE')
 period.locator('.fiscal-period-detail select[name=reportingFramework]').select_option('SA_IFRS_SME');assert period.locator('.fiscal-period-detail form').evaluate('(f)=>f.checkValidity()');page.once('dialog',lambda dialog:dialog.accept());forbidden.click();expect(period.get_by_text('مقفلة محاسبيًا',exact=True)).to_be_visible()
 currentrow=period.locator('tbody tr').filter(has_text=f'FY-{year}-01-01');currentrow.get_by_role('button',name='الأرصدة').click();expect(period.get_by_role('heading',name='الأرصدة الفعلية',exact=False)).to_be_visible();opening=page.evaluate("async id=>(await (await fetch('/api/fiscal-balance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({period:id})})).json()).rows.find(r=>r.account.startsWith('3200')).openingCredit",f'FY-{year}-01-01');assert opening==10000
 go('payments');page.get_by_role('button',name='سند جديد',exact=True).click();page.locator('select[name=party]').select_option('C');page.get_by_role('button',name='فتح التسويات').click();receipt=page.locator('.payment-operation');receipt.locator('select[name=account]').select_option('1102');assert receipt.locator('[name=date]').input_value()==datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date().isoformat();receipt.get_by_role('textbox',name='المبلغ المخصص '+sample,exact=True).fill('5');page.once('dialog',lambda dialog:dialog.accept());receipt.get_by_role('button',name='اعتماد وترحيل').click();expect(page.get_by_text('تم الحفظ بنجاح')).to_be_visible();assert page.evaluate("async id=>(await (await fetch('/api/state')).json()).documents.find(d=>d.id===id).outstanding",sample)==11000
 page.set_viewport_size({'width':390,'height':844});go('settings');expect(period.get_by_text('مقفلة محاسبيًا',exact=True)).to_be_visible();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path='/tmp/next-fiscal-mobile.png',full_page=True)
 # Actual v33 closed-year encrypted export, staged browser restore and period lock.
 page.set_viewport_size({'width':1440,'height':950});page.locator('.settings-navigation').get_by_role('button',name='نسخة احتياطية مشفرة',exact=True).click();backup=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='نسخة احتياطية مشفرة'));fill('passphrase',phrase,backup);fill('repeat',phrase,backup)
 with page.expect_download() as fiscalfile:backup.get_by_role('button',name='تنزيل نسخة مشفرة').click()
 path=fiscalfile.value.path();page.locator('#logout').click();page.wait_for_url('**/login');login('browserfiscalrecover');recover=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='استعادة نسخة محفوظة'));recover.locator('input[name=archive]').set_input_files(path);fill('passphrase',phrase,recover);recover.get_by_role('button',name='استعادة والتحقق').click();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible();go('settings');page.locator('.settings-navigation').get_by_role('button',name='إدارة السنوات والفترات المالية',exact=True).click();expect(period.get_by_text('مقفلة محاسبيًا',exact=True)).to_be_visible();assert page.evaluate("async()=>{const s=await (await fetch('/api/state')).json();return s.documents.length===2&&s.ledger.reduce((n,x)=>n+x.debit-x.credit,0)===0}")

 assert not errors,errors
 print('CHROMIUM PASS: private login, circular launcher, quotation to sales order to invoice, real setup, parties/items, purchase/sale, print, receipt, supplier payment and voucher, ledger, logout/relogin, refresh, 390px mobile, encrypted export and recovery, wrong phrase rejected; no page errors')
 browser.close()
