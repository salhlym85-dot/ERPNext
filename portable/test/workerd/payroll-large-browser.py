import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');key=os.environ['NEXT_PAYROLL_KEY'];end=os.environ['NEXT_PAYROLL_TO']
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('paylarge');page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=payroll]').click();page.get_by_role('button',name='فتح المسير').click();expect(page.get_by_role('heading',name='رواتب الموظفين')).to_be_visible()
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة المسير').click()
 reg=pop.value;reg.wait_for_load_state();expect(reg.get_by_text('Synthetic 101',exact=True)).to_be_visible();pdf=reg.pdf(prefer_css_page_size=True);assert len(re.findall(rb'/Type\s*/Page\b',pdf))>1;reg.close()
 page.get_by_role('button',name='اختيار كل الأرصدة غير المسددة').click();expect(page.get_by_text('عدد الموظفين 101 · الإجمالي',exact=False)).to_be_visible(timeout=20000)
 page.get_by_role('button',name='عرض حسابات الصرف').click();f=page.locator('form').filter(has=page.locator('[name=account]'));f.locator('[name=date]').fill(end);f.locator('[name=account]').select_option('1105');f.get_by_role('button',name='اعتماد الصرف').click();expect(page.get_by_role('button',name='عكس الصرف',exact=True)).to_be_visible(timeout=20000)
 with ctx.expect_page() as pop:page.locator('tr').filter(has=page.get_by_role('button',name='عكس الصرف',exact=True)).get_by_role('button',name='طباعة',exact=True).click()
 voucher=pop.value;voucher.wait_for_load_state();expect(voucher.get_by_text('Synthetic 101',exact=True)).to_be_visible();assert len(re.findall(rb'/Type\s*/Page\b',voucher.pdf(prefer_css_page_size=True)))>1;voucher.close()
 page.get_by_role('button',name='عكس الصرف',exact=True).click();f=page.locator('form').filter(has=page.get_by_role('button',name='اعتماد العكس',exact=True)).first;f.locator('[name=date]').fill(end);f.locator('[name=reason]').fill('Synthetic bulk correction');f.get_by_role('button',name='اعتماد العكس').click();expect(page.get_by_role('button',name='طباعة العكس')).to_be_visible()
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(100);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1');assert not errors,errors
 browser.close();print('PAYROLL LARGE BROWSER PASS: 101 salary slips and voucher multi-page, select across pages, atomic full settlement and reversal, mobile')
