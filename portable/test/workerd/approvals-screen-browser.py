import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('approvalowner');page.locator('#key').fill(os.environ['NEXT_APPROVAL_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=approvals]').click();expect(page.get_by_role('heading',name='مركز الموافقات',exact=True)).to_be_visible()
 def nav(label):page.get_by_role('button',name=label).click()
 def form():return page.locator('.approval-compose form')
 def saved():expect(page.locator('#status')).to_have_text('تم الحفظ بنجاح',timeout=15000)
 filters=page.locator('form.documents-filters');filters.locator('[name=query]').fill('nonexistent');filters.get_by_role('button',name='تصفية').click();expect(page.get_by_role('row').filter(has_text='REF-1')).to_have_count(0);filters.locator('[name=query]').fill('REF-1');filters.get_by_role('button',name='تصفية').click();row=page.get_by_role('row').filter(has_text='REF-1');expect(row).to_have_count(1);row.get_by_role('button',name='معاينة',exact=True).click();expect(page.locator('.approval-preview')).to_contain_text('REF-1');expect(page.frame_locator('.approval-preview iframe').get_by_text('مطالبة مصروف موظف',exact=False)).to_be_visible();page.screenshot(path='/tmp/next-approval-review-desktop.png',full_page=True);page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');expect(page.frame_locator('.approval-preview iframe').get_by_text('مطالبة مصروف موظف',exact=False)).to_be_visible();page.locator('.approval-preview iframe').scroll_into_view_if_needed();page.locator('.approval-preview iframe').screenshot(path='/tmp/next-approval-mobile-frame.png');assert page.locator('.approval-preview-fields').evaluate('(e)=>getComputedStyle(e).gridTemplateColumns.split(" ").length===2');assert page.locator('.approval-queue .workspace-table').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1');page.screenshot(path='/tmp/next-approval-review-mobile.png',full_page=True);page.set_viewport_size({'width':1440,'height':950});page.get_by_role('button',name='إغلاق المعاينة').click();expect(page.locator('.approval-preview')).to_have_count(0);filters.get_by_role('button',name='إعادة ضبط').click()
 row=page.get_by_role('row').filter(has_text='REF-1');row.get_by_role('button',name='تفاصيل ومستندات').click();expect(page.locator('.expense-detail')).to_contain_text('REF-1');page.locator('.wordmark').click();page.locator('.modulegrid [data-view=approvals]').click();row=page.get_by_role('row').filter(has_text='REF-1');row.get_by_role('button',name='اعتماد',exact=True).click();f=form();f.locator('[name=date]').fill('2026-12-31');f.locator('[name=payableAccount]').select_option('2204');f.locator('[name=reason]').fill('Receipt reviewed');f.get_by_role('button',name='اعتماد المطالبة').click();saved();expect(row).to_have_count(0)
 nav('طلبات الإجازة (1)');page.get_by_role('row').filter(has_text='Leave test').get_by_role('button',name='اعتماد',exact=True).click();f=form();f.locator('[name=reason]').fill('Reviewed')
 lost=[False]
 def drop(route):
  if not lost[0]:
   lost[0]=True;r=route.fetch();assert r.status==200;route.abort()
  else:route.continue_()
 page.route('**/api/leave-decide',drop);f.get_by_role('button',name='اعتماد الإجازة').click();expect(page.get_by_role('button',name='التحقق من نفس العملية')).to_be_visible();page.get_by_role('button',name='التحقق من نفس العملية').click();saved();page.unroute('**/api/leave-decide',drop)
 nav('مسيرات الرواتب (1)');page.get_by_role('button',name='مراجعة المسير').click();expect(page.get_by_text('معاينة المسير قبل الاعتماد',exact=True)).to_be_visible();# payroll review stays in original protected workflow
 page.get_by_role('button',name='اعتماد وترحيل المسير').click();expect(page.get_by_role('heading',name='رواتب الموظفين')).to_be_visible(timeout=15000)
 page.locator('.wordmark').click();page.locator('.modulegrid [data-view=approvals]').click();expect(page.get_by_role('heading',name='مركز الموافقات',exact=True)).to_be_visible()
 for width in [320,360,390,768,1024,1440]:
  page.set_viewport_size({'width':width,'height':840});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),width
 assert not errors,errors;browser.close()
print('PASS: actual approvals queue, claim GL decision, leave lost-response safe replay, exact payroll review navigation, mobile')
