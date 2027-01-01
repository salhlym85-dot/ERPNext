import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(ignore_https_errors=True,viewport={'width':1440,'height':900})
 p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url+'/');p.wait_for_url('**/login')
 expect(p.locator('#auth-form')).to_be_visible();expect(p.locator('#developer-owner')).to_have_count(0)
 p.locator('#login').fill('platform-developer');p.locator('#key').fill(os.environ['NEXT_FIXTURE_DEVELOPER_KEY']);p.locator('#auth-submit').click()
 p.wait_for_url('**/desk');expect(p.locator('.private-lab-banner')).to_be_visible()
 expect(p.locator('#platform-management-entry')).to_be_visible()
 for width in [1440,390,320]:
  p.set_viewport_size({'width':width,'height':844})
  expect(p.locator('#platform-management-entry')).to_be_visible()
  assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
  assert p.locator('#platform-management-entry img').evaluate('(img)=>img.complete&&img.naturalWidth>0')
 p.set_viewport_size({'width':1440,'height':900})
 p.locator('#platform-management-entry').click();p.wait_for_url('**/developer');expect(p.locator('#developer-private-lab')).to_be_visible()
 p.locator('#developer-private-lab').click();p.wait_for_url('**/desk');expect(p.locator('#platform-management-entry')).to_be_visible()
 p.locator('#platform-management-entry').click();p.wait_for_url('**/developer');expect(p.locator('#developer-private-lab')).to_be_visible()
 p.locator('#developer-logout').click();p.wait_for_url('**/login');expect(p.locator('#auth-form')).to_be_visible()
 p.locator('#login').fill(os.environ['NEXT_FIXTURE_CUSTOMER_LOGIN']);p.locator('#key').fill(os.environ['NEXT_FIXTURE_CUSTOMER_KEY']);p.locator('#auth-submit').click()
 p.wait_for_url('**/desk');expect(p.get_by_role('heading',name='إعداد مساحة العمل')).to_be_visible()
 expect(p.locator('.private-lab-banner')).to_have_count(0)
 p.goto(url+'/developer');p.wait_for_url('**/desk');expect(p.locator('#platform-management-entry')).to_have_count(0);expect(p.locator('#developer-private-lab')).to_have_count(0)
 assert not errors,errors
 browser.close()
 print('CHROMIUM PASS: same root login for developer and customer; private lab, management, secure logout and role isolation')
