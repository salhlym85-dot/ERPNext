import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True)
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def login(page,login,key):
  page.goto(url+'/login');page.locator('#login').fill(login);page.locator('#key').fill(key);page.locator('#login-language').click();expect(page.locator('html')).to_have_attribute('lang','en');expect(page.locator('#login-heading')).to_have_text('Sign in');expect(page.locator('label[for=login]')).to_have_text('Username');expect(page.locator('label[for=key]')).to_have_text('Access key');expect(page.locator('#login')).to_have_value(login);expect(page.locator('#key')).to_have_value(key);assert page.evaluate('document.documentElement.scrollWidth===document.documentElement.clientWidth');page.locator('#toggle-key').click();expect(page.locator('#toggle-key')).to_have_attribute('aria-label','Hide access key');page.locator('#toggle-key').click();page.locator('#login-language').click();expect(page.locator('#login-heading')).to_have_text('تسجيل الدخول');page.locator('#auth-submit').click();page.wait_for_url('**/desk')
  expect(page.locator('.modulegrid')).to_be_visible()
 def language(page,target):
  toggle=page.locator('#language-toggle');expect(toggle).to_be_visible();toggle.click();expect(page.locator('html')).to_have_attribute('lang',target);expect(page.locator('html')).to_have_attribute('dir','ltr' if target=='en' else 'rtl');expect(toggle).to_be_enabled()
 login(page,'languageowner',os.environ['NEXT_LANGUAGE_KEY'])
 expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible()
 language(page,'en');expect(page.get_by_role('heading',name='Workspace',exact=True)).to_be_visible();expect(page.locator('.modulegrid [data-view=sales]')).to_contain_text('Sales');expect(page.locator('#logout')).to_have_text('Sign out');expect(page.locator('#global-search')).to_have_attribute('placeholder','Search for a module or document…');expect(page.locator('.launch-title p')).to_contain_text('شركة اللغة')
 page.locator('.modulegrid [data-view=sales]').click();expect(page.locator('.commercial-stages [data-stage=salesOverview]')).to_have_text('Overview');expect(page.locator('[data-stage=salesOverview]')).to_have_attribute('aria-current','page');expect(page.locator('.rail [data-rail-domain=commerce]')).to_contain_text('Commerce')
 page.locator('[data-stage=quotes]').click();expect(page.locator('[data-stage=quotes]')).to_have_attribute('aria-current','page');page.get_by_role('button',name='New quotation',exact=True).click();page.locator('[data-activity=MaterialSupply]').click();page.get_by_role('button',name='Add product',exact=True).click();expect(page.locator('#screen form')).to_be_visible()
 form=page.locator('#screen form');form.locator('input[name=quantity]').first.fill('7');language(page,'ar');expect(page.locator('#screen form input[name=quantity]').first).to_have_value('7');expect(page.locator('[data-stage=quotes]')).to_have_attribute('aria-current','page');language(page,'en');expect(page.locator('#screen form input[name=quantity]').first).to_have_value('7')
 page.on('dialog',lambda dialog:dialog.accept());page.reload();expect(page.locator('html')).to_have_attribute('lang','en');expect(page.get_by_role('heading',name='Workspace',exact=True)).to_be_visible()
 page.set_viewport_size({'width':320,'height':780});expect(page.locator('#language-toggle')).to_be_visible()
 assert page.evaluate('document.documentElement.scrollWidth===document.documentElement.clientWidth'),page.evaluate('({w:document.documentElement.scrollWidth,c:document.documentElement.clientWidth})')
 assert page.locator('#language-toggle').bounding_box()['x']>=0
 page.screenshot(path='/tmp/next-language-mobile-en.png',full_page=True)
 page.set_viewport_size({'width':820,'height':950});page.locator('.modulegrid [data-view=sales]').click();expect(page.locator('#menu')).to_be_visible();page.locator('#menu').click();expect(page.locator('.rail.expanded')).to_be_visible();assert page.locator('.rail').bounding_box()['x']<2
 page.locator('[data-rail-domain=commerce]').click();menu=page.locator('#domain-menu-commerce');expect(menu).to_be_visible();box=menu.bounding_box();assert box['x']>=0 and box['x']+box['width']<=820,box
 language(page,'ar');assert page.locator('.rail.expanded').bounding_box()['x']>0;language(page,'en');assert page.locator('.rail.expanded').bounding_box()['x']<2
 staffctx=browser.new_context(viewport={'width':390,'height':844});staff=staffctx.new_page();staff.on('pageerror',lambda e:errors.append(str(e)));login(staff,'languagestaff',os.environ['NEXT_LANGUAGE_STAFF']);expect(staff.locator('html')).to_have_attribute('lang','ar');language(staff,'en');expect(staff.locator('.modulegrid [data-view=sales]')).to_contain_text('Sales');expect(staff.locator('.modulegrid [data-view=accounting]')).to_have_count(0);language(staff,'ar');expect(staff.locator('.modulegrid [data-view=sales]')).to_contain_text('المبيعات')
 # Restricted local storage must not prevent startup, language switching,
 # or the authenticated server preference path.
 blocked=browser.new_context(viewport={'width':390,'height':844});blocked.add_init_script("Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new DOMException('Storage blocked','SecurityError')}})");blockedpage=blocked.new_page();blockedpage.on('pageerror',lambda e:errors.append(str(e)));login(blockedpage,'languagestaff',os.environ['NEXT_LANGUAGE_STAFF']);expect(blockedpage.locator('html')).to_have_attribute('lang','ar');language(blockedpage,'en');language(blockedpage,'ar')
 assert not errors,errors
 browser.close();print('CHROMIUM PASS: shell translated, Arabic/English directions, route/draft unchanged, persisted reload, 320px fit, restricted staff isolated')
