import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('posowner');page.locator('#key').fill(os.environ['NEXT_POS_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=pos]').click();page.locator('.pos-table.available').filter(has_text='TB1').click();page.locator('.pos-product').filter(has_text='وجبة').click();expect(page.locator('.pos-table.occupied').filter(has_text='TB1')).to_be_visible()
 with ctx.expect_page() as pop:page.get_by_role('button',name='إرسال التغييرات للمطبخ',exact=True).click()
 kp=pop.value;kp.wait_for_load_state();expect(kp.locator('body')).to_contain_text('TB1');old_url=kp.url;kp.close()
 page.locator('select[name=destination]').select_option(os.environ['NEXT_TRANSFER_DEST']);page.once('dialog',lambda d:d.accept())
 with ctx.expect_page() as move:page.get_by_role('button',name='نقل الطلب',exact=True).click()
 mp=move.value;mp.wait_for_load_state();expect(mp.locator('body')).to_contain_text('TB1');expect(mp.locator('body')).to_contain_text('TB3');mp.close()
 expect(page.locator('.pos-table.available').filter(has_text='TB1')).to_be_visible();expect(page.locator('.pos-table.occupied').filter(has_text='TB3')).to_be_visible()
 old=ctx.new_page();old.goto(old_url);expect(old.locator('body')).to_contain_text('TB1');expect(old.locator('body')).not_to_contain_text('TB3');old.close();assert not errors,errors;b.close()
 print('CHROMIUM PASS: physical table transfer, historical kitchen print retained and real new transfer ticket')
