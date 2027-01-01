import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
 ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True)
 page=ctx.new_page();requests=[];page.on('request',lambda r: requests.append(r.url));errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 def login(login,key):
  page.goto(url+'/login');page.locator('#login').fill(login);page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
  requests.clear();page.locator('[data-view=settings]').first.click();expect(page.get_by_role('heading',name='الإعدادات',exact=True)).to_be_visible(timeout=10000)
 def panel(name):
  panel=page.locator('#screen > .workspace-panel').filter(has=page.get_by_role('heading',name=name,exact=True))
  if not panel.is_visible():
   nav=page.locator('.settings-navigation')
   quick=nav.get_by_role('combobox',name='انتقل إلى قسم الإعدادات')
   if quick.is_visible():quick.select_option(label=name)
   else:nav.get_by_role('button',name=name,exact=True).click()
  expect(panel).to_be_visible();return panel
 def fill_editor(f,vals):
  for name,val in vals.items():f.locator('input[name="'+name+'"]').fill(val)
 def post(path,data):return page.evaluate("""async ([p,v])=>{const r=await fetch('/api/'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});return {status:r.status,result:await r.json()}}""",[path,data])
 login('settingsowner',os.environ['NEXT_SETTINGS_KEY'])
 assert page.locator('#screen > .workspace-panel').count()==1,'settings should mount only one panel on entry';expect(page.get_by_role('heading',name='بيانات المنشأة',exact=True)).to_be_visible();initial_routes=[r.split('/api/')[-1] for r in requests if '/api/' in r];assert not any(r.startswith(('branches','roles','member/','backup-challenge')) for r in initial_routes),initial_routes;assert 'settings-source' in initial_routes and 'state' not in initial_routes,initial_routes;print('initial settings API calls',initial_routes)
 company=panel('بيانات المنشأة');old_name=company.locator('[name=name]').input_value();company.locator('[name=name]').fill('غير محفوظ');br=panel('الفروع والمستودعات');expect(br.get_by_text('الفرع الرئيسي',exact=False)).to_be_visible();expect(panel('بيانات المنشأة').locator('[name=name]')).to_have_value(old_name);br=panel('الفروع والمستودعات');page.screenshot(path='/tmp/next-settings-lazy-desktop.png',full_page=True)
 br.get_by_role('button',name='إضافة فرع').click();f=br.locator('.settings-editor form');fill_editor(f,{'code':'EAST','nameAr':'فرع الشرق','nameEn':'East','city':'الخبر'})
 lost=[False]
 def lose(route):
  if not lost[0]:
   lost[0]=True;r=route.fetch();assert r.status==200;route.abort()
  else:route.continue_()
 page.route('**/api/branch-create',lose);f.get_by_role('button',name='حفظ الفرع').click();expect(br.get_by_role('button',name='التحقق من نفس الطلب')).to_be_visible();page.reload();page.locator('[data-view=settings]').first.click();expect(br.get_by_role('button',name='التحقق من نفس الطلب')).to_be_visible();br.get_by_role('button',name='التحقق من نفس الطلب').click();expect(br.get_by_text('فرع الشرق / East')).to_be_visible();page.unroute('**/api/branch-create',lose)
 row=br.locator('tbody tr').filter(has_text='EAST');row.get_by_role('button',name='تعديل').click();f=br.locator('.settings-editor form');f.locator('[name=city]').fill('الدمام');f.get_by_role('button',name='حفظ الفرع').click();expect(row.get_by_text('الدمام',exact=True)).to_be_visible()
 row.get_by_role('button',name='عرض المستودعات').click();f=br.locator('form').filter(has=page.get_by_role('button',name='إضافة مستودع للفرع'));fill_editor(f,{'warehouse':'EAST-W','name':'مستودع الشرق'});f.get_by_role('button',name='إضافة مستودع للفرع').click();expect(row.get_by_text('1',exact=True)).to_be_visible();row.get_by_role('button',name='عرض المستودعات').click();expect(br.get_by_text('EAST-W',exact=True)).to_be_visible()
 row.get_by_role('button',name='تعديل').click();f=br.locator('.settings-editor form');f.locator('[name=active]').uncheck();f.get_by_role('button',name='حفظ الفرع').click();expect(br.get_by_text('لا يمكن إيقاف فرع له مستودعات مرتبطة وسجل تاريخي.')).to_be_visible()
 roles=panel('الأدوار والصلاحيات التفصيلية');roles.get_by_role('button',name='إنشاء دور').click();f=roles.locator('.settings-editor form');fill_editor(f,{'code':'LIMITED','nameAr':'مبيعات الشرق','nameEn':'East sales'});f.locator('[name=baseRole]').select_option('accountant');f.locator('[name="module:sales"]').check();f.locator('[name="op:invoice"]').check();f.locator('[name="op:settings-read"]').check();f.locator('[name="op:settings-save"]').check();f.locator('[name="op:settings-history"]').check();f.locator('[name=scoped]').check();f.locator('[name="branch:EAST"]').check();f.get_by_role('button',name='حفظ إصدار الدور').click();expect(roles.get_by_text('LIMITED',exact=True)).to_be_visible()
 def assign():
  roles.locator('tbody tr').filter(has_text='settingsstaff').get_by_role('button',name='تعيين').click();f=roles.locator('.settings-editor form');f.locator('[name=profile]').select_option('LIMITED');f.get_by_role('button',name='تعيين الدور').click()
 assign();expect(roles.get_by_text('LIMITED · 1')).to_be_visible()
 def toggle(enabled):
  roles.locator('tbody tr').filter(has=page.get_by_text('LIMITED',exact=True)).get_by_role('button',name='تعديل').click();f=roles.locator('.settings-editor form');f.locator('[name=enabled]').set_checked(enabled);f.get_by_role('button',name='حفظ إصدار الدور').click()
 toggle(False);expect(roles.get_by_text('موقوف',exact=True)).to_be_visible()
 toggle(True);expect(roles.locator('tbody tr').filter(has=page.get_by_text('LIMITED',exact=True)).get_by_text('3',exact=True)).to_be_visible();assign();expect(roles.get_by_text('LIMITED · 3')).to_be_visible()
 pref=panel('التنبيهات والتفضيلات');comp=pref.locator('.settings-preference-block').filter(has=page.get_by_role('heading',name='سياسة تنبيهات المنشأة'));comp.locator('[name=stockLow]').check();comp.locator('[name=stockThreshold]').fill('12');comp.locator('[name=density]').select_option('compact');comp.locator('[name=pageSize]').select_option('50');comp.get_by_role('button',name='حفظ التفضيلات').click();expect(comp.get_by_text('الإصدار الحالي: 1')).to_be_visible();comp.get_by_role('button',name='سجل التعديلات').click();expect(comp.get_by_role('cell',name='settingsowner')).to_be_visible();expect(page.locator('body')).to_have_attribute('data-density','compact')
 members=panel('المستخدمون');f=members.locator('form');f.locator('[name=login]').fill('settingsnew');f.locator('[name=role]').select_option('sales');f.get_by_role('button',name='إنشاء مستخدم').click();expect(members.locator('.settings-member-secret code')).to_be_visible();first_key=members.locator('.settings-member-secret code').inner_text();newctx=browser.new_context(ignore_https_errors=True);other=newctx.new_page();other.goto(url+'/login');other.locator('#login').fill('settingsnew');other.locator('#key').fill(first_key);other.locator('#auth-submit').click();other.wait_for_url('**/desk')
 row=members.locator('tbody tr').filter(has_text='settingsnew');row.get_by_role('button',name='إعادة تعيين المفتاح').click();expect(members.locator('.settings-member-secret code')).not_to_have_text(first_key);new_key=members.locator('.settings-member-secret code').inner_text();assert new_key.startswith('nxk_');assert other.request.get(url+'/api/state').status==401
 row.get_by_role('button',name='إيقاف',exact=True).click();expect(row.get_by_text('موقوف',exact=True)).to_be_visible();row.get_by_role('button',name='إعادة تفعيل').click();expect(row.get_by_text('نشط',exact=True)).to_be_visible();expect(members.locator('.settings-member-secret code')).to_be_visible();assert members.locator('.settings-member-secret code').inner_text()!=new_key;members.get_by_role('button',name='إخفاء المفتاح').click();expect(members.locator('.settings-member-secret code')).to_have_count(0);newctx.close()
 members.get_by_role('button',name='سجل إدارة المستخدمين').click();expect(members.get_by_role('cell',name='إعادة تفعيل',exact=True)).to_be_visible()
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');nav=page.get_by_role('combobox',name='انتقل إلى قسم الإعدادات');expect(nav).to_be_visible();nav.select_option(label='التنبيهات والتفضيلات');page.screenshot(path='/tmp/next-settings-lazy-mobile.png',full_page=True);expect(pref.get_by_role('heading',name='التنبيهات والتفضيلات')).to_be_in_viewport();page.screenshot(path='/tmp/next-settings-mobile.png',full_page=True)
 page.locator('#logout').click();page.wait_for_url('**/login');login('settingsstaff',os.environ['NEXT_SETTINGS_STAFF']);expect(page.get_by_role('heading',name='الأدوار والصلاحيات التفصيلية')).to_have_count(0);expect(page.get_by_role('heading',name='الفروع والمستودعات')).to_have_count(0);pref=panel('التنبيهات والتفضيلات');expect(pref.get_by_role('heading',name='سياسة تنبيهات المنشأة')).to_have_count(0);pref.locator('[name=messages]').check();pref.locator('[name=density]').select_option('comfortable');pref.get_by_role('button',name='حفظ التفضيلات').click();expect(pref.get_by_text('الإصدار الحالي: 1')).to_be_visible();expect(page.locator('body')).to_have_attribute('data-density','comfortable');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not errors,errors
 browser.close()
print('PASS: actual settings UI branch, warehouse, lost committed response and reload, granular role revocation/regrant, private notifications, mobile')
