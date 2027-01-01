import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');key=os.environ['NEXT_PAYROLL_KEY'];month=os.environ['NEXT_PAYROLL_MONTH'];end=os.environ['NEXT_PAYROLL_TO']
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('payowner');page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=payroll]').click();expect(page.get_by_role('heading',name='الرواتب',exact=True)).to_be_visible()
 def prepare():
  page.get_by_role('button',name='إعداد مسير رواتب',exact=True).click()
  f=page.locator('form').filter(has=page.locator('[name=expense]'));expect(f).to_be_visible();f.locator('[name=month]').fill(month);f.locator('[name=expense]').select_option('5201');f.locator('[name=payable]').select_option('2201');f.locator('[name=rate]').fill('25');f.get_by_role('button',name='تطبيق الإعدادات').click()
  expect(page.get_by_text('Synthetic 1',exact=True)).to_be_visible();page.locator('tr').filter(has_text='Synthetic 1').get_by_role('button',name='تخصيص').click()
  f=page.locator('form').filter(has=page.locator('[name=bonus]'));f.locator('[name=bonus]').fill('100');f.get_by_role('button',name='إضافة استقطاع').click();f=page.locator('form').filter(has=page.locator('[name=bonus]'));f.locator('[name=account]').select_option('2202');f.locator('[name=amount]').fill('10');f.locator('[name=reason]').fill('Approved synthetic withholding');f.get_by_role('button',name='حفظ التخصيص').click()
  page.get_by_role('button',name='احتساب ومراجعة المسير').click();expect(page.get_by_role('heading',name='معاينة المسير قبل الاعتماد')).to_be_visible();expect(page.get_by_role('row').filter(has_text='صافي الرواتب').get_by_text('SAR 6,315.00',exact=True)).to_be_visible()
  page.get_by_role('button',name='التفاصيل',exact=True).first.click();expect(page.get_by_text('تفاصيل راتب Synthetic 1')).to_be_visible();page.get_by_role('button',name='إغلاق التفاصيل').click()
 prepare()
 page.get_by_role('button',name='بانتظار الاعتماد',exact=True).click();expect(page.get_by_role('heading',name='مسيرات بانتظار الاعتماد')).to_be_visible();page.get_by_role('button',name='مراجعة',exact=True).click();expect(page.get_by_role('heading',name='معاينة المسير قبل الاعتماد')).to_be_visible();expect(page.get_by_text('المُعد: payowner',exact=False)).to_be_visible()
 def lost(route):
  response=route.fetch();assert response.ok;route.abort()
 page.route('**/api/payroll-execute-command',lost,times=1)
 page.get_by_role('button',name='اعتماد وترحيل المسير').click();expect(page.get_by_role('heading',name='عملية رواتب تحتاج إلى تحقق')).to_be_visible()
 marker=page.evaluate("JSON.stringify(sessionStorage)");assert '310000' not in marker and 'Approved synthetic withholding' not in marker
 page.get_by_role('button',name='التحقق من نفس العملية').click();expect(page.get_by_role('heading',name='رواتب الموظفين')).to_be_visible()
 with ctx.expect_page() as pop: page.get_by_role('button',name='طباعة المسير').click()
 reg=pop.value;reg.wait_for_load_state();expect(reg.get_by_text('مسير الرواتب / Payroll register')).to_be_visible();pdf=reg.pdf(prefer_css_page_size=True);assert len(pdf)>1000 and len(re.findall(rb'/Type\s*/Page\b',pdf))==1;reg.close()
 with ctx.expect_page() as pop: page.get_by_role('button',name='طباعة الراتب').first.click()
 slip=pop.value;slip.wait_for_load_state();assert 'Salary Statement' in slip.content();slip.close()
 page.locator('tr').filter(has_text='Synthetic 1').get_by_role('button',name='اختيار للصرف').click();f=page.locator('form').filter(has=page.locator('[name=amount]'));f.locator('[name=amount]').fill('100');f.get_by_role('button',name='إضافة إلى سند الصرف').click();
 if page.get_by_role('button',name='عرض حسابات الصرف').count():page.get_by_role('button',name='عرض حسابات الصرف').click()
 f=page.locator('form').filter(has=page.locator('[name=account]'));f.locator('[name=date]').fill(end);f.locator('[name=account]').select_option('1105');f.get_by_role('button',name='اعتماد الصرف').click();expect(page.get_by_role('button',name='عكس الصرف',exact=True)).to_be_visible()
 page.get_by_role('button',name='عكس الصرف',exact=True).click();f=page.locator('form').filter(has=page.get_by_role('button',name='اعتماد العكس',exact=True)).first;f.locator('[name=date]').fill(end);f.locator('[name=reason]').fill('Test correction');f.get_by_role('button',name='اعتماد العكس').click();expect(page.get_by_role('button',name='طباعة العكس')).to_be_visible()
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة العكس').click()
 voucher=pop.value;voucher.wait_for_load_state();expect(voucher.get_by_text('سند عكس صرف الرواتب / Payroll payment reversal')).to_be_visible();pdf=voucher.pdf(prefer_css_page_size=True);assert len(pdf)>1000 and len(re.findall(rb'/Type\s*/Page\b',pdf))==1;voucher.close()
 f=page.locator('form').filter(has=page.get_by_role('button',name='اعتماد العكس',exact=True)).last;f.locator('[name=date]').fill(end);f.locator('[name=reason]').fill('Test reissue');f.get_by_role('button',name='اعتماد العكس').click();expect(page.get_by_text('معكوس بالسند',exact=False)).to_be_visible()
 prepare();page.get_by_role('button',name='اعتماد وترحيل المسير').click();expect(page.get_by_role('heading',name='رواتب الموظفين')).to_be_visible()
 f=page.locator('form').filter(has=page.locator('[name=query]'));f.locator('[name=query]').fill('Synthetic 2');f.get_by_role('button',name='بحث').click();expect(page.get_by_text('Synthetic 2',exact=True)).to_be_visible();expect(page.get_by_text('Synthetic 1',exact=True)).to_have_count(0);page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(200);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1');assert not errors,errors
 browser.close();print('PAYROLL BROWSER PASS: actual preparation, custom withholding/bonus, lost committed response, print, payment, reversal, void/reissue, mobile')
