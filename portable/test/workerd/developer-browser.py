import os,sys,datetime
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(ignore_https_errors=url.startswith('https://127.0.0.1:'),viewport={'width':1280,'height':900});p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url+'/developer');expect(p.locator('#developer-auth')).to_be_visible();expect(p.locator('#developer-owner')).to_have_count(0)
 p.locator('#developer-key').fill('c'*64);p.locator('#developer-auth button').click();expect(p.locator('#developer-owner')).to_be_visible()
 p.locator('#developer-owner input').fill('browsercustomer');p.locator('#developer-owner button').click();expect(p.locator('#developer-credential input')).to_be_visible();key=p.locator('#developer-credential input').input_value()
 plan=p.locator('#developer-plan')
 for n,v in [('code','BROWSER'),('nameAr','اختبار'),('nameEn','Browser'),('price','0'),('users','3'),('branches','1')]:plan.locator(f'input[name={n}]').fill(v)
 plan.locator('input[value=sales]').check();plan.locator('button').click();expect(p.locator('#developer-plans')).to_contain_text('اختبار')
 sub=p.locator('#developer-sub');sub.locator('select[name=tenant]').select_option(label='browsercustomer');sub.locator('select[name=plan]').select_option('BROWSER');today=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date().isoformat();sub.locator('input[name=starts]').fill(today);sub.locator('input[name=ends]').fill(today);sub.locator('input[name=reason]').fill('اختبار متصفح معزول');sub.locator('button').click();expect(p.locator('#developer-status')).to_contain_text('تم حفظ الاشتراك')
 p.set_viewport_size({'width':390,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),p.evaluate('Array.from(document.querySelectorAll("*")).filter(e=>e.getBoundingClientRect().left<0||e.getBoundingClientRect().right>innerWidth).slice(0,20).map(e=>[e.tagName,e.id,e.className,e.getBoundingClientRect().left,e.getBoundingClientRect().right])')
 p.locator('#developer-logout').click();expect(p.locator('#developer-auth')).to_be_visible();p.goto(url+'/login');p.locator('#login').fill('browsercustomer');p.locator('#key').fill(key);p.locator('#auth-submit').click();p.wait_for_url('**/desk');expect(p.get_by_role('heading',name='إعداد مساحة العمل')).to_be_visible();p.goto(url+'/developer');expect(p.locator('#developer-auth')).to_be_visible();expect(p.locator('#developer-owner')).to_have_count(0);assert not errors,errors
 browser.close()
 print('CHROMIUM PASS: separate developer login, create owner and plan, activate subscription, mobile, logout and subscriber cannot view platform administration')
