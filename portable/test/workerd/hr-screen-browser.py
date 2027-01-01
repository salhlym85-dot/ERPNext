import os,sys,datetime
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');key=os.environ['NEXT_HR_KEY'];now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date();day1=now.isoformat();day2=(now+datetime.timedelta(days=1)).isoformat();day3=(now+datetime.timedelta(days=2)).isoformat()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('hrowner');page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=hr]').click();expect(page.get_by_role('heading',name='الموارد البشرية',exact=True)).to_be_visible()
 page.get_by_role('button',name='موظف جديد').click();f=page.locator('.hr-detail form');f.locator('[name=number]').fill('EMP-BROWSER');f.locator('[name=name]').fill('أحمد الاختبار');f.locator('[name=department]').fill('الموارد البشرية');f.locator('[name=designation]').fill('محاسب');f.locator('[name=joined]').fill(day1)
 # Simulate a committed response being lost. The browser stores request IDs,
 # not the employee name or private compensation payload.
 def lost(route):
  resp=route.fetch();assert resp.ok;route.abort()
 page.route('**/api/hr-hire',lost,times=1);f.get_by_role('button',name='حفظ ملف الموظف').click();expect(page.get_by_role('heading',name='عملية غير محسومة')).to_be_visible();page.get_by_role('button',name='التحقق من النتيجة').click();expect(page.get_by_text('العملية محفوظة وتم التحقق من نتيجتها.',exact=True)).to_be_visible()
 row=page.locator('tbody tr').filter(has_text='EMP-BROWSER');expect(row).to_have_count(1);row.get_by_role('button',name='فتح الملف').click()
 f=page.get_by_role('button',name='حفظ التعويضات').locator('..');f.locator('[name=effective]').fill(day1);f.locator('[name=base]').fill('4000');f.locator('[name=allowance]').fill('500');f.get_by_role('button',name='حفظ التعويضات').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible();expect(page.get_by_text('SAR 4,000.00',exact=True)).to_be_visible()
 f=page.get_by_role('button',name='حفظ تحديث الملف').locator('..');f.locator('[name=effective]').fill(day2);f.locator('[name=designation]').fill('محاسب أول');f.get_by_role('button',name='حفظ تحديث الملف').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible();expect(page.get_by_text('محاسب أول',exact=False)).to_be_visible()
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة ملف الموظف').click()
 printpage=pop.value;printpage.wait_for_load_state();expect(printpage.get_by_text('Employee profile',exact=False)).to_be_visible();printpage.pdf(path='/tmp/next-hr-profile.pdf',prefer_css_page_size=True);printpage.close()
 f=page.get_by_role('button',name='حفظ بيانات الموظف الخاصة').locator('..');f.locator('[name=nationality]').fill('Saudi');f.locator('[name=identifierType]').select_option('National ID');f.locator('[name=identifier]').fill('1000000001');f.locator('[name=identifierExpiry]').fill(day3);f.locator('[name=contractType]').select_option('Fixed');f.locator('[name=contractFrom]').fill(day1);f.locator('[name=contractTo]').fill(day3);f.get_by_role('button',name='حفظ بيانات الموظف الخاصة').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.locator('.expense-upload input[type=file]').set_input_files('/tmp/next-hr-profile.pdf');assert page.locator('.expense-upload input[type=file]').evaluate('(e)=>e.files.length')==1;assert page.locator('.expense-upload').evaluate('(f)=>f.checkValidity()');
 with page.expect_response(lambda r: '/api/hr-file-save' in r.url,timeout=15000) as saved:page.get_by_role('button',name='حفظ مستند الموظف').click()
 assert saved.value.ok,saved.value.text();expect(page.get_by_text('تم حفظ مستند الموظف بنجاح',exact=True)).to_be_visible()
 with page.expect_download() as dl:page.get_by_role('link',name='تنزيل').click()
 assert open(dl.value.path(),'rb').read()==open('/tmp/next-hr-profile.pdf','rb').read()
 page.get_by_role('button',name='سجل الحضور').click();expect(page.get_by_role('heading',name='سجل الحضور والإجازات')).to_be_visible()
 f=page.get_by_role('button',name='حفظ اليوم').locator('..');f.locator('[name=date]').fill(day1);f.locator('[name=work]').fill('480');f.locator('[name=overtime]').fill('30');f.get_by_role('button',name='حفظ اليوم').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.get_by_role('button',name='تاريخ وتصحيح').first.click();f=page.get_by_role('button',name='حفظ تصحيح اليوم').locator('..');f.locator('[name=work]').fill('540');f.locator('[name=overtime]').fill('90');f.locator('[name=reason]').fill('Corrected hours');f.get_by_role('button',name='حفظ تصحيح اليوم').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 if day1[:7]==day3[:7]:
  f=page.get_by_role('button',name='حفظ الدفعة').locator('..');f.locator('[name=from]').fill(day2);f.locator('[name=to]').fill(day3);f.locator('[name=status]').select_option('Paid Leave');f.locator('[name=reason]').fill('Approved leave');f.get_by_role('button',name='حفظ الدفعة').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
  expect(page.locator('tbody td').filter(has_text='إجازة مدفوعة')).to_have_count(2)
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة الحضور').click()
 printpage=pop.value;printpage.wait_for_load_state();expect(printpage.get_by_text('Attendance register',exact=False)).to_be_visible();printpage.pdf(path='/tmp/next-hr-attendance.pdf',prefer_css_page_size=True);printpage.close()
 page.screenshot(path='/tmp/next-hr-desktop.png',full_page=True);page.set_viewport_size({'width':390,'height':844});page.screenshot(path='/tmp/next-hr-mobile.png',full_page=True);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert not errors,errors
 browser.close();print('CHROMIUM PASS: HR profile and future revision, salary, lost response confirmation, attendance revision, leave batch, real print/mobile')
