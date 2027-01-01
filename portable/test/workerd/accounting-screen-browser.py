import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':1440,'height':960});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('ledgerowner');page.locator('#key').fill(os.environ['NEXT_ACCOUNTING_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=accounting]').click();expect(page.get_by_role('heading',name='المحاسبة',exact=True)).to_be_visible();expect(page.get_by_role('heading',name='الملخص الدفتري')).to_be_visible()
 page.get_by_role('button',name='دليل الحسابات',exact=True).first.click();expect(page.get_by_role('heading',name='دليل الحسابات حسب التصنيف')).to_be_visible()
 af=page.get_by_role('button',name='إضافة حساب',exact=True).locator('xpath=ancestor::form');af.locator('input[name=code]').fill('5300');af.locator('input[name=name]').fill('مصروف اختبار');af.locator('select[name=root]').select_option('Expense');af.get_by_role('button',name='إضافة حساب',exact=True).click();expect(page.get_by_text('مصروف اختبار',exact=True)).to_be_visible()
 gf=page.get_by_role('button',name='حفظ المجموعة').locator('xpath=ancestor::form');gf.locator('select[name=root]').select_option('Expense');gf.locator('input[name=name]').fill('مجموعة مصروفات');gf.get_by_role('button',name='حفظ المجموعة').click();expect(page.locator('summary').filter(has_text='مجموعة مصروفات')).to_have_count(1)
 ass=page.get_by_role('button',name='ربط الحساب بالمجموعة').locator('xpath=ancestor::form');ass.locator('select[name=account]').select_option('5300');ass.locator('select[name=target]').select_option(label='مجموعة مصروفات');ass.get_by_role('button',name='ربط الحساب بالمجموعة').click();expect(page.locator('tr').filter(has_text='مصروف اختبار').get_by_text('مجموعة مصروفات',exact=True)).to_be_visible()
 page.get_by_role('button',name='القيود اليومية',exact=True).click();expect(page.get_by_role('heading',name='القيود المرحلة')).to_be_visible();page.get_by_role('button',name='قيد يومية جديد',exact=True).click()
 f=page.locator('.accounting-journal-form');f.locator('input[name=memo]').fill('Browser expense');f.locator('.accounting-line').nth(0).locator('select[name=account]').select_option('5300');f.locator('.accounting-line').nth(0).locator('input[name=debit]').fill('25');f.locator('.accounting-line').nth(1).locator('select[name=account]').select_option('1105');f.locator('.accounting-line').nth(1).locator('input[name=credit]').fill('25')
 expect(f.get_by_role('button',name='ترحيل القيد')).to_be_enabled();f.get_by_role('button',name='ترحيل القيد').click();expect(page.locator('.accounting-journal-form')).to_have_count(0)
 row=page.locator('tr').filter(has_text='Browser expense');row.get_by_role('button',name='فتح القيد').click();expect(page.get_by_role('heading',name='القيد · JV-',exact=False)).to_be_visible()
 with ctx.expect_page() as popup:page.get_by_role('button',name='طباعة القيد').click()
 print_page=popup.value;print_page.wait_for_url('**/api/accounting-journal-print?*');print_page.pdf(path='/tmp/next-accounting-journal.pdf',prefer_css_page_size=True);print_page.close()
 page.get_by_role('button',name='معاينة القيد',exact=True).click();frame=page.frame_locator('.accounting-preview-card iframe');expect(frame.locator('.next-report-letterhead')).to_be_visible();expect(page.get_by_role('heading',name='السجل والتتبع')).to_be_visible()
 page.get_by_role('button',name='توسيع',exact=True).click();expect(page.locator('.accounting-preview-card.preview-expanded')).to_be_visible();page.get_by_role('button',name='إغلاق التوسيع',exact=True).press('Escape')
 page.get_by_role('button',name='إغلاق المعاينة').click();page.get_by_role('button',name='رجوع',exact=True).click()

 page.get_by_role('button',name='دفتر الأستاذ',exact=True).click();page.locator('select[name=account]').select_option('1105');page.get_by_role('button',name='عرض',exact=True).click();expect(page.get_by_role('heading',name='1105 - البنك')).to_be_visible();expect(page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='1105 - البنك')).get_by_text('SAR 590.00',exact=True)).to_have_count(2)
 page.get_by_role('button',name='التقارير المالية',exact=True).click();page.locator('select[name=report]').select_option('income');page.get_by_role('button',name='عرض',exact=True).click();expect(page.get_by_role('heading',name='قائمة الدخل')).to_be_visible();expect(page.get_by_role('row').filter(has_text='صافي الربح / الخسارة').get_by_text('SAR 75.00',exact=True)).to_be_visible()
 with ctx.expect_page() as popup:page.get_by_role('button',name='معاينة وطباعة').click()
 print_page=popup.value;print_page.wait_for_url('**/api/accounting-print?*');print_page.pdf(path='/tmp/next-accounting-report.pdf',prefer_css_page_size=True);print_page.close()
 page.get_by_role('button',name='سياسة العرض',exact=True).first.click();expect(page.get_by_role('heading',name='أساس العرض المالي للفترة')).to_be_visible()
 pf=page.get_by_role('button',name='حفظ سياسة العرض').locator('xpath=ancestor::form');pf.locator('select[name=basis]').select_option('IFRS-SME-2025');pf.locator('input[name=note]').fill('Browser reporting review');pf.get_by_role('button',name='حفظ سياسة العرض').click();expect(page.get_by_text('IFRS للمنشآت الصغيرة والمتوسطة - 2025',exact=False).filter(has_text='مراجعة 1')).to_be_visible()
 mf=page.get_by_role('button',name='حفظ تصنيف الحساب').locator('xpath=ancestor::form');mf.locator('select[name=account]').select_option('4101');mf.locator('select[name=classification]').select_option('Operating');mf.get_by_role('button',name='حفظ تصنيف الحساب').click();expect(page.locator('tr').filter(has_text='4101').get_by_text('تشغيلي',exact=True)).to_be_visible()
 page.get_by_role('button',name='التقارير المالية',exact=True).click();page.locator('select[name=report]').select_option('cash');page.get_by_role('button',name='عرض',exact=True).click();expect(page.get_by_role('heading',name='تصنيف التدفقات النقدية')).to_be_visible()
 rr=page.locator('tr').filter(has_text='Browser expense');rr.get_by_role('button',name='تصنيف',exact=True).click();cf=page.get_by_role('button',name='تأكيد تصنيف الحركة').locator('xpath=ancestor::form');cf.locator('input[name=OperatingP]').fill('25');cf.locator('input[name=note]').fill('Expense classification');cf.get_by_role('button',name='تأكيد تصنيف الحركة').click();expect(page.locator('tr').filter(has_text='Browser expense').get_by_text('مصنف',exact=True)).to_be_visible()
 page.get_by_role('button',name='المطابقة البنكية',exact=True).click();expect(page.get_by_role('heading',name='حركات كشف البنك')).to_be_visible()
 page.get_by_role('button',name='فتح المطابقة').first.click();expect(page.get_by_text('مطابقة مرجع ومبلغ',exact=True)).to_be_visible();candidate=page.locator('tr').filter(has_text='مطابقة مرجع ومبلغ');candidate.get_by_role('button',name='معاينة القيد').click();expect(page.frame_locator('.bank-preview-card iframe').locator('.next-report-letterhead')).to_be_visible();page.get_by_role('button',name='إغلاق المعاينة').click();candidate.locator('input[type=checkbox]').check();candidate.locator('input[aria-label^="مبلغ مطابقة"]').fill('999999');expect(page.get_by_role('button',name='اعتماد المطابقة')).to_be_disabled();candidate.locator('input[aria-label^="مبلغ مطابقة"]').fill('115');page.get_by_role('button',name='اعتماد المطابقة').click();expect(page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='حركات كشف البنك',exact=True)).locator('tr').filter(has_text='115.00').get_by_text('مطابق',exact=True)).to_be_visible()
 page.get_by_role('button',name='تسوية الأرصدة',exact=True).click()
 bf=page.get_by_role('button',name='حفظ دليل رصيد البنك').locator('xpath=ancestor::form');bf.locator('input[name=openingMinor]').fill('0');bf.locator('input[name=closingMinor]').fill('115');bf.locator('input[name=reference]').fill('Browser bank evidence');bf.get_by_role('button',name='حفظ دليل رصيد البنك').click();expect(page.get_by_text('متوازن حسابيًا مع بنود معلقة',exact=True)).to_be_visible()
 with ctx.expect_page() as popup:page.get_by_role('button',name='طباعة كشف المطابقة').click()
 print_page=popup.value;print_page.wait_for_url('**/api/bank-print?*');print_page.pdf(path='/tmp/next-bank-evidence.pdf',prefer_css_page_size=True);print_page.close()
 # Real second-page allocation: selections must survive filtering and paging, and must not post money.
 from datetime import datetime,timezone,timedelta
 start=str(datetime.now(timezone(timedelta(hours=3))).year)+'-01-01'
 def post(path,body):
  r=page.evaluate('''async ([path,body])=>{const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}}''',[path,body]);assert r['status']==200,r;return r['data']
 for i in range(31):
  post('journal',{'requestId':'bank-page-journal-'+str(i),'kind':'Cash Transfer','date':start,'memo':'Bank paging candidate '+str(i),'lines':[{'account':'1105','debit':1000,'credit':0},{'account':'1102','debit':0,'credit':1000}],'original':None})
 st=post('bank-import-batch',{'requestId':'bank-page-statement','account':'1105','rows':[{'date':start,'direction':'Deposit','reference':'PAGED-ALLOCATION','description':'Two separate ledger legs','amountMinor':2000}]})['result']['ids'][0]
 before=post('accounting-view',{'tab':'overview'})['accounting']['metrics']
 page.get_by_role('button',name='المطابقة البنكية',exact=True).click()
 page.get_by_role('button',name='حركات كشف البنك',exact=True).click()
 row=page.locator('tr').filter(has_text='PAGED-ALLOCATION');row.click();expect(page.get_by_role('heading',name='مطابقة · PAGED-ALLOCATION')).to_be_visible()
 first=page.locator('.bank-allocation-form tr').filter(has_text='Bank paging candidate').first;first.locator('input[type=checkbox]').check()
 page.get_by_role('button',name='التالي',exact=True).click();expect(page.get_by_text('2 / 2',exact=True)).to_be_visible();expect(page.get_by_text('التخصيصات المختارة من جميع الصفحات',exact=True)).to_be_visible()
 second=page.locator('.bank-allocation-form tr').filter(has_text='Bank paging candidate').first;second.locator('input[type=checkbox]').check();expect(page.get_by_role('button',name='اعتماد المطابقة')).to_be_enabled();page.get_by_role('button',name='اعتماد المطابقة').click()
 expect(page.locator('tr').filter(has_text='PAGED-ALLOCATION').get_by_text('مطابق',exact=True)).to_be_visible()
 d=post('bank-detail',{'id':st});assert d['statement']['remainingMinor']==0;assert len(__import__('json').loads(d['events'][0]['result'])['allocations'])==2
 after=post('accounting-view',{'tab':'overview'})['accounting']['metrics'];assert before==after
 page.evaluate('scrollTo(0,0)');page.screenshot(path='/tmp/next-accounting-desktop.png',full_page=True)
 page.set_viewport_size({'width':390,'height':844});page.evaluate('scrollTo(0,0)');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path='/tmp/next-accounting-mobile.png',full_page=True)
 assert not errors,errors;b.close();print('CHROMIUM PASS: chart creation, real manual journal, detail print, ledger and income report, policy mapping, cash split, bank match and balance evidence, responsive layout')
