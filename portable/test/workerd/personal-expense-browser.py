import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1280,'height':800})
 errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('expensestaff');page.locator('#key').fill(os.environ['NEXT_PERSONAL_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.get_by_text('مطالباتي الشخصية',exact=True).click();page.wait_for_url('**/my-expenses');expect(page.get_by_role('heading',name='مطالباتي الشخصية')).to_be_visible()
 page.get_by_role('button',name='مطالبة جديدة').click()
 page.locator('[name=payee]').fill('Self Store');page.locator('[name=reference]').fill('SELF-1');page.locator('[name=memo]').fill('Travel');page.locator('form select').select_option('5202');page.locator('[name=amount]').fill('15')
 page.get_by_role('button',name='EN',exact=True).click();expect(page.get_by_role('button',name='Submit for review')).to_be_visible();expect(page.locator('[name=reference]')).to_have_value('SELF-1');expect(page.locator('[name=amount]')).to_have_value('15');expect(page.locator('form select')).to_have_value('5202')
 page.get_by_role('button',name='العربية',exact=True).click();expect(page.get_by_role('button',name='إرسال للمراجعة')).to_be_visible();expect(page.locator('[name=reference]')).to_have_value('SELF-1')
 page.get_by_role('button',name='إرسال للمراجعة').click();expect(page.get_by_text('SELF-1',exact=False)).to_be_visible();expect(page.get_by_text('بانتظار المراجعة',exact=True)).to_be_visible()
 page.get_by_role('button',name='العودة للسجل').click();expect(page.get_by_text('SELF-1',exact=True)).to_be_visible();page.locator('tbody tr').filter(has_text='SELF-1').click();expect(page.get_by_text('SELF-1',exact=False)).to_be_visible()
 payload=('%PDF-1.4\n'+'y'*100000+'\n%%EOF').encode()
 page.locator('input[type=file]').set_input_files({'name':'browser-self-proof.pdf','mimeType':'application/pdf','buffer':payload})
 page.get_by_role('button',name='EN',exact=True).click();expect(page.get_by_role('heading',name='My expense claims')).to_be_visible();assert page.locator('input[type=file]').evaluate('(x)=>x.files[0].name')=='browser-self-proof.pdf'
 page.get_by_role('button',name='Upload receipt').click();expect(page.get_by_role('link',name='browser-self-proof.pdf')).to_be_visible()
 with page.expect_download() as d:page.get_by_role('link',name='browser-self-proof.pdf').click()
 assert open(d.value.path(),'rb').read()==payload
 page.screenshot(path='/tmp/next-personal-expense-screen.png',full_page=True);assert not errs,errs
 browser.close();print('CHROMIUM PASS: staff login, own portal, submit and open own claim, bilingual display')
