import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');year=os.environ['NEXT_EXPENSE_YEAR']
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('expenseowner');page.locator('#key').fill(os.environ['NEXT_EXPENSE_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=expenses]').click();expect(page.get_by_role('heading',name='المصروفات',exact=True)).to_be_visible()
 def new(mode,ref,amount):
  page.get_by_role('button',name='مصروف مباشر جديد').click();f=page.locator('.expense-operation')
  f.locator('[name=date]').fill(year+'-01-02');f.locator('[name=payee]').fill('Company cost');f.locator('[name=reference]').fill(ref);f.locator('[name=memo]').fill('Synthetic cost');f.locator('[name=mode]').select_option(mode);f.locator('[name=lineAccount]').select_option('5201');f.locator('[name=lineAmount]').fill(str(amount));return f
 f=new('Accrued','ACCRUE-UI',30);
 capture=os.environ.get('NEXT_EXPENSE_POLISH_OUTPUT','/tmp/next-expense-polish');os.makedirs(capture,exist_ok=True)
 expect(f.locator('[name=employee]')).not_to_be_visible();expect(f.locator('[data-expense-category=Operating]')).to_have_attribute('aria-pressed','true')
 f.locator('[data-expense-category=Employees]').click();expect(f.locator('[name=employee]')).to_be_visible();f.locator('[data-expense-category=Government]').click();expect(f.locator('[name=employee]')).not_to_be_visible();f.locator('[data-expense-category=Operating]').click();expect(f.locator('[name=employee]')).not_to_be_visible()
 for w in [1440,1024,390,320]:
  page.set_viewport_size({'width':w,'height':950});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w;page.evaluate('window.scrollTo(0,0)');page.screenshot(path=os.path.join(capture,f'form-ar-{w}.png'),full_page=True)
 page.locator('#language-toggle').click()
 for w in [1440,1024,390,320]:
  page.set_viewport_size({'width':w,'height':950});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w;page.evaluate('window.scrollTo(0,0)');page.screenshot(path=os.path.join(capture,f'form-en-{w}.png'),full_page=True)
 page.locator('#language-toggle').click();page.set_viewport_size({'width':1440,'height':950})
 expect(f.locator('[name=account]')).not_to_be_visible();f.locator('[name=liabilityAccount]').select_option('2204')
 page.locator('#language-toggle').click();expect(f.get_by_role('button',name='Review expense')).to_be_visible();expect(f.locator('[name=liabilityAccount]')).to_have_value('2204');page.locator('#language-toggle').click()
 f.get_by_role('button',name='مراجعة المصروف').click();expect(page.get_by_role('heading',name='مراجعة قبل الترحيل')).to_be_visible();expect(page.get_by_text('Accrued expense',exact=True)).to_be_visible();page.get_by_role('button',name='اعتماد وترحيل المصروف').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.locator('tbody tr[tabindex]').first.click();expect(page.get_by_text('المستحق المتبقي:',exact=False)).to_contain_text('SAR 30.00')
 action=page.get_by_role('button',name='سداد مصروف مستحق').locator('..');action.locator('[name=date]').fill(year+'-01-03');action.locator('[name=account]').select_option('1105');action.locator('[name=amount]').fill('10');action.locator('[name=reason]').fill('Settlement');action.get_by_role('button',name='سداد مصروف مستحق').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.locator('tbody tr[tabindex]').first.click();expect(page.get_by_text('المستحق المتبقي:',exact=False)).to_contain_text('SAR 20.00');page.get_by_role('button',name='إغلاق التفاصيل').click()
 f=new('Prepaid','PREPAID-UI',120);f.locator('[name=account]').select_option('1105');f.locator('[name=prepaidAccount]').select_option('1401');f.locator('[name=months]').fill('12');f.locator('[name=startMonth]').fill(year+'-01');f.get_by_role('button',name='مراجعة المصروف').click();expect(page.get_by_text('Prepaid asset',exact=True)).to_be_visible();page.get_by_role('button',name='اعتماد وترحيل المصروف').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.get_by_role('button',name='المدفوعة مقدمًا',exact=True).click();expect(page.locator('tbody tr[tabindex]')).to_have_count(1);page.locator('tbody tr[tabindex]').first.click();expect(page.get_by_role('heading',name='جدول الاعتراف الشهري')).to_be_visible();expect(page.get_by_text('رصيد المصروف المقدم:',exact=False)).to_contain_text('SAR 120.00')
 action=page.get_by_role('button',name='اعتماد مصروف الشهر '+year+'-01').locator('..');action.locator('[name=reason]').fill('Coverage January');action.get_by_role('button').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.locator('tbody tr[tabindex]').first.click();expect(page.get_by_text('رصيد المصروف المقدم:',exact=False)).to_contain_text('SAR 110.00');page.locator('#language-toggle').click();expect(page.get_by_role('heading',name='Monthly recognition schedule')).to_be_visible();expect(page.get_by_text('Remaining prepaid asset:',exact=False)).to_contain_text('SAR 110.00')
 page.evaluate('window.scrollTo(0,0)');page.screenshot(path='/tmp/next-expense-prepaid-lifecycle.png',full_page=True);page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert not errs,errs
 browser.close();print('CHROMIUM PASS: actual accrued creation/partial payment and prepaid creation/recognition, balanced review, bilingual and mobile layout')
