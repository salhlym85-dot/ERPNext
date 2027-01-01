import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('ledgerowner');page.locator('#key').fill(os.environ['NEXT_LEDGER_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=accounting]').click();page.get_by_role('button',name='الموازنات',exact=True).click();expect(page.get_by_role('heading',name='الموازنات المالية',exact=True)).to_be_visible()
 page.get_by_role('button',name='موازنة جديدة').click();f=page.locator('.budget-editor form');f.locator('select[name=account]').select_option('5200');f.locator('input[name=target]').fill('100');f.locator('input[name=note]').fill('Budget test');f.get_by_role('button',name='إنشاء الموازنة').click()
 row=page.locator('#screen tbody tr').filter(has_text='Rent');expect(row).to_be_visible();expect(row).to_contain_text('25.00');expect(row).to_contain_text('75.00')
 row.get_by_role('button',name='تعديل',exact=True).click();f.locator('input[name=target]').fill('120');f.get_by_role('button',name='حفظ المراجعة').click();expect(row).to_contain_text('95.00')
 with page.expect_download() as dl:page.get_by_role('button',name='تصدير Excel / CSV').click()
 assert dl.value.suggested_filename.endswith('.csv');page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path='/tmp/next-budget-mobile.png');assert not errors,errors;b.close()
 print('CHROMIUM PASS: actual budget create/revise, posted variance, export and mobile')
