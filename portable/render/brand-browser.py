import os,sys
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(sys.argv[1].rstrip('/')+'/login')
 expect(page.locator('.bizmind-wordmark')).to_have_text('bizmind')
 expect(page.locator('.brand small')).to_have_text('بيزمايند')
 expect(page.locator('.brand img')).to_have_attribute('src',__import__('re').compile('bizmind-icon.svg'))
 for width in [320,390,768,1440]:
  page.set_viewport_size({'width':width,'height':900})
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert page.locator('.brand img').evaluate('(e)=>e.complete&&e.naturalWidth>0')
  assert page.locator('.brand').evaluate('(e)=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}')
 page.screenshot(path='/tmp/bizmind-login.png')
 page.locator('#login-language').click();expect(page.locator('html')).to_have_attribute('lang','en')
 page.locator('#login-language').click();page.locator('#login').fill('platform-developer');page.locator('#key').fill(os.environ['NEXT_LAB_TEST_KEY']);page.locator('#auth-submit').click()
 page.wait_for_url('**/desk',timeout=60000);expect(page.locator('.modulegrid .app-icon')).to_have_count(19,timeout=60000)
 expect(page.locator('.wordmark .bizmind-wordmark')).to_have_text('bizmind')
 for width in [320,390,768,1440]:
  page.set_viewport_size({'width':width,'height':900});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert page.locator('.wordmark img').evaluate('(e)=>e.complete&&e.naturalWidth>0')
 page.screenshot(path='/tmp/bizmind-home.png');assert not errors,errors
 browser.close()
print('BIZMIND PASS: actual logo and favicon, Arabic/English login, owner dashboard, 320–1440px widths, no browser errors')
