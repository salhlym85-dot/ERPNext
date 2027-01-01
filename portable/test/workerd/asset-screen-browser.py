import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
 ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True)
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 def login(name,key):
  page.goto(url+'/login');page.locator('#login').fill(name);page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=assets]').click();expect(page.get_by_role('heading',name='الأصول الثابتة',exact=True)).to_be_visible()
 def field(f,name,value):f.locator('[name="'+name+'"]').fill(value)
 def sel(f,name,value):f.locator('[name="'+name+'"]').select_option(value)
 def form():return page.locator('.asset-compose form')
 def saved():expect(page.locator('#status')).to_have_text('تم الحفظ بنجاح',timeout=15000)
 def tab(t):page.locator('.project-tabs').get_by_role('button',name=t,exact=True).click()
 login('assetowner',os.environ['NEXT_ASSET_KEY'])
 with ctx.expect_page() as popup:page.get_by_role('button',name='معاينة وطباعة',exact=True).click()
 report=popup.value;report.wait_for_load_state();expect(report.get_by_text('سجل الأصول الثابتة / Fixed assets register')).to_be_visible();assert len(re.findall(rb'/Type\s*/Page\b',report.pdf(prefer_css_page_size=True)))>1;report.close()
 page.get_by_role('button',name='اقتناء أصل',exact=True).click();f=form();field(f,'number','UI-ASSET');field(f,'name','آلة اختبار الواجهة');field(f,'date','2026-01-01');field(f,'startMonth','2026-01');field(f,'months','12');field(f,'cost','1200');field(f,'residual','0');sel(f,'costAccount','1501');sel(f,'accumulatedAccount','1502');sel(f,'expenseAccount','5301');sel(f,'paymentAccount','1105');field(f,'payee','Test supplier');field(f,'reference','UI-ASSET')
 lost=[False]
 def drop(route):
  if not lost[0]:
   lost[0]=True;r=route.fetch();assert r.status==200;route.abort()
  else:route.continue_()
 page.route('**/api/asset-register',drop);f.get_by_role('button',name='ترحيل الاقتناء').click();expect(page.get_by_role('button',name='التحقق من نفس العملية')).to_be_visible(timeout=10000);page.get_by_role('button',name='التحقق من نفس العملية').click();saved();page.unroute('**/api/asset-register',drop)
 f=page.locator('#screen form').first;field(f,'query','UI-ASSET');f.get_by_role('button',name='عرض النتائج').click();page.get_by_role('button',name='UI-ASSET',exact=True).click();expect(page.get_by_role('heading',name='UI-ASSET · آلة اختبار الواجهة')).to_be_visible()
 page.get_by_role('button',name='معاينة سند الاقتناء',exact=True).click();expect(page.locator('.asset-evidence-preview iframe')).to_be_visible();expect(page.frame_locator('.asset-evidence-preview iframe').locator('body')).to_contain_text('UI-ASSET')
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة المستند',exact=True).click()
 voucher=pop.value;voucher.wait_for_load_state();assert 'UI-ASSET' in voucher.content();voucher.close();page.get_by_role('button',name='إغلاق المعاينة').click()
 page.get_by_role('button',name='ترحيل الإهلاك المستحق').click();expect(page.locator('.asset-compose')).to_contain_text('2026-01-31');form().get_by_role('button',name='اعتماد وترحيل').click();saved()
 tab('جدول الإهلاك');expect(page.locator('.asset-detail tbody tr').first).to_contain_text('مرحّل');expect(page.locator('.asset-detail tbody tr').nth(1)).to_contain_text('إهلاك مستحق')
 page.get_by_role('button',name='استبعاد الأصل').click();f=form();field(f,'date','2026-01-31');field(f,'proceeds','1000');sel(f,'paymentAccount','1105');sel(f,'gainAccount','4301');sel(f,'lossAccount','5302');field(f,'reason','Sale approved');f.get_by_role('button',name='اعتماد الاستبعاد').click();saved()
 tab('نظرة عامة');expect(page.locator('.asset-detail')).to_contain_text('مستبعد');expect(page.locator('.asset-detail')).to_contain_text('Sale approved')
 tab('سجل العمليات');expect(page.locator('.asset-detail tbody tr')).to_have_count(3)
 tab('القيود المحاسبية');expect(page.locator('.asset-detail tbody tr')).to_have_count(8)
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.evaluate('window.scrollTo(0,0)');page.screenshot(path='/tmp/next-asset-mobile.png',full_page=True);assert page.locator('.asset-metrics strong').first.evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
 page.set_viewport_size({'width':1440,'height':950});page.get_by_role('button',name='سجل الأصول',exact=True).click();f=page.locator('#screen form').first;field(f,'query','SYN-');f.get_by_role('button',name='عرض النتائج').click()
 page.get_by_role('button',name='ترحيل الإهلاك الجماعي',exact=True).click();f=form();field(f,'cutoff','2026-01-31');f.get_by_role('button',name='عرض المستحق').click();expect(page.locator('.asset-compose')).to_contain_text('61 أصل مستحق')
 f.get_by_role('checkbox',name='اختيار SYN-000',exact=True).check();f.get_by_role('button',name='التالي',exact=True).click();expect(f.get_by_role('checkbox',name='اختيار SYN-025',exact=True)).to_be_visible();f.get_by_role('checkbox',name='اختيار SYN-025',exact=True).check();expect(page.locator('.asset-compose')).to_contain_text('المحدد: 2 أصل');f.get_by_role('button',name='ترحيل الدفعة').click();saved()
 page.locator('#logout').click();page.wait_for_url('**/login');login('assetviewer',os.environ['NEXT_ASSET_VIEWER']);expect(page.get_by_role('button',name='اقتناء أصل',exact=True)).to_have_count(0);expect(page.get_by_role('button',name='تصدير Excel / CSV',exact=True)).to_have_count(0)
 page.locator('#logout').click();page.wait_for_url('**/login');login('assetopening',os.environ['NEXT_ASSET_OPENING'])
 for i,cost,acc in [(1,'10000','2000'),(2,'5000','1000')]:
  page.get_by_role('button',name='توزيع رصيد افتتاحي مجمع',exact=True).click();f=form();field(f,'number','OPEN-'+str(i));field(f,'name','أصل افتتاحي '+str(i));expect(f.locator('[name=sourceJournal] option[value="'+os.environ['NEXT_ASSET_OPENING_JOURNAL']+'"]')).to_have_count(1);sel(f,'sourceJournal',os.environ['NEXT_ASSET_OPENING_JOURNAL']);expect(f.locator('[name=date]')).to_have_value('2026-01-01');field(f,'months','40');field(f,'cost',cost);field(f,'accumulated',acc);sel(f,'costAccount','1501');sel(f,'accumulatedAccount','1502');sel(f,'expenseAccount','5301');sel(f,'openingCostAccount','1541');sel(f,'openingAccumulatedAccount','1542');f.get_by_role('button',name='ترحيل توزيع الأصل').click();saved()
 expect(page.get_by_role('button',name='OPEN-1',exact=True)).to_be_visible();expect(page.get_by_role('button',name='OPEN-2',exact=True)).to_be_visible()
 page.get_by_role('button',name='ترحيل الإهلاك الجماعي',exact=True).click();f=form();field(f,'cutoff','2026-01-31');f.get_by_role('button',name='عرض المستحق').click();expect(page.locator('.asset-compose')).to_contain_text('2 أصل مستحق');f.get_by_role('button',name='اختيار الصفحة').click();expect(page.locator('.asset-compose')).to_contain_text('المحدد: 2 أصل');f.get_by_role('button',name='ترحيل الدفعة').click();saved()
 assert not errors,errors
 browser.close()
print('PASS: actual acquisition with lost HTTP acknowledgment, depreciation/disposal, grouped opening allocation and atomic batch depreciation, journals, PDF, mobile and read-only access')
