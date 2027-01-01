import os,sys,datetime
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(ignore_https_errors=url.startswith('https://127.0.0.1:'),viewport={'width':1280,'height':900});p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url+'/');expect(p.locator('#auth-form')).to_be_visible();expect(p.locator('#developer-owner')).to_have_count(0)
 p.locator('#login').fill('platform-developer');p.locator('#key').fill('c'*64);p.locator('#auth-submit').click();p.wait_for_url('**/desk');expect(p.locator('#platform-management-entry')).to_be_visible();p.locator('#platform-management-entry').click();expect(p.locator('#developer-create-toggle')).to_be_visible();p.locator('#developer-create-toggle').click();expect(p.locator('#developer-owner')).to_be_visible()
 p.locator('#developer-owner input').fill('browsercustomer');p.locator('#developer-owner button').click();expect(p.locator('#developer-credential input')).to_be_visible();key=p.locator('#developer-credential input').input_value();expect(p.locator('#developer-status')).to_contain_text('تم إنشاء الحساب')
 p.locator('[data-platform-tab=plans]').click();p.locator('#developer-plan-new').click();plan=p.locator('#developer-plan')
 for n,v in [('code','BROWSER'),('nameAr','اختبار'),('nameEn','Browser'),('price','0'),('users','3'),('branches','1')]:plan.locator(f'input[name={n}]').fill(v)
 plan.locator('input[value=sales]').check();plan.locator('button[type=submit]').click();expect(p.locator('#developer-plans')).to_contain_text('اختبار')
 p.locator('[data-platform-tab=subscription]').click();sub=p.locator('#developer-sub');sub.locator('select[name=tenant]').select_option(label='browsercustomer');sub.locator('select[name=plan]').select_option('BROWSER|1');today=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date().isoformat();sub.locator('input[name=starts]').fill(today);sub.locator('input[name=ends]').fill(today);sub.locator('input[name=reason]').fill('اختبار متصفح معزول');p.once('dialog',lambda d:d.accept());sub.locator('button[type=submit]').click();expect(p.locator('#developer-status')).to_contain_text('تم حفظ الاشتراك')
 p.locator('#developer-renew').click();assert sub.locator('input[name=starts]').input_value()==today;assert sub.locator('input[name=ends]').input_value()>today;p.once('dialog',lambda d:d.accept());sub.locator('button[type=submit]').click();expect(p.locator('#developer-status')).to_contain_text('تم حفظ الاشتراك')
 p.locator('[data-platform-tab=plans]').click();p.locator('#developer-plans').get_by_role('button',name='تعديل').click();plan.locator('input[name=price]').fill('120.55');plan.locator('button[type=submit]').click();expect(p.locator('#developer-plan-detail')).to_contain_text('120.55 SAR');p.locator('[data-platform-tab=subscription]').click();assert sub.locator('select[name=plan]').input_value()=='BROWSER|1'
 p.locator('[data-platform-tab=security]').click();kf=p.locator('#developer-owner-key');kf.locator('input[name=reason]').fill('اختبار إعادة إصدار');p.once('dialog',lambda d:d.accept());kf.locator('button[type=submit]').click();expect(p.locator('#developer-key-output input')).to_be_visible();newkey=p.locator('#developer-key-output input').input_value();assert key!=newkey;expect(p.locator('#developer-credential input')).to_have_count(0);expect(p.locator('#developer-key-history')).to_contain_text('اختبار إعادة إصدار')
 p.locator('#developer-key-output').get_by_role('button',name='تم حفظ المفتاح').click();expect(p.locator('#developer-key-output input')).to_have_count(0)
 for w in [320,390,768,1100,1440]:
  p.set_viewport_size({'width':w,'height':844})
  for name in ['tenants','plans','subscription','security']:
   p.locator(f'[data-platform-tab={name}]').click();assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),(w,name)
 if os.environ.get('NEXT_DEVELOPER_SCREENSHOTS'):
  for w,h,label in [(1440,900,'desktop'),(390,844,'mobile')]:
   p.set_viewport_size({'width':w,'height':h});p.locator('[data-platform-tab=tenants]').click();p.screenshot(path=os.path.join(os.environ['NEXT_DEVELOPER_SCREENSHOTS'],'developer-'+label+'.png'),full_page=True)
 p.set_viewport_size({'width':390,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),p.evaluate('Array.from(document.querySelectorAll("*")).filter(e=>e.getBoundingClientRect().left<0||e.getBoundingClientRect().right>innerWidth).slice(0,20).map(e=>[e.tagName,e.id,e.className,e.getBoundingClientRect().left,e.getBoundingClientRect().right])')
 p.locator('#developer-logout').click();p.wait_for_url('**/login');expect(p.locator('#auth-form')).to_be_visible();p.locator('#login').fill('browsercustomer');p.locator('#key').fill(newkey);p.locator('#auth-submit').click();p.wait_for_url('**/desk');expect(p.get_by_role('heading',name='إعداد مساحة العمل')).to_be_visible();p.goto(url+'/developer');p.wait_for_url('**/desk');expect(p.locator('#platform-management-entry')).to_have_count(0);expect(p.locator('#developer-owner')).to_have_count(0);assert not errors,errors
 browser.close()
 print('CHROMIUM PASS: separate developer login, create owner and plan, activate and renew without interruption, pinned plan, secure owner-key reissue, responsive at 320–1440, logout and subscriber cannot view platform administration')
