import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('rentalowner');page.locator('#key').fill(os.environ['NEXT_RENTAL_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=rental]').click();expect(page.get_by_role('heading',name='تأجير المعدات',exact=True)).to_be_visible()
 def form():return page.locator('.rental-compose form')
 def field(f,k,v):f.locator('[name="'+k+'"]').fill(v)
 def sel(f,k,v):expect(f.locator('[name="'+k+'"] option[value="'+v+'"]')).to_have_count(1);f.locator('[name="'+k+'"]').select_option(v)
 def saved():expect(page.locator('#status')).to_have_text('تم الحفظ بنجاح',timeout=15000)
 with ctx.expect_page() as pop:page.get_by_role('button',name='معاينة وطباعة السجل').click()
 r=pop.value;r.wait_for_load_state();expect(r.get_by_text('سجل عقود التأجير / Rental contracts')).to_be_visible();assert len(re.findall(rb'/Type\s*/Page\b',r.pdf(prefer_css_page_size=True)))>1;r.close()
 page.get_by_role('button',name='جدول التوفر',exact=True).click();f=page.locator('#screen form').first;field(f,'from','2026-12-01');field(f,'to','2026-12-10');field(f,'query','EQ1');f.get_by_role('button',name='عرض التوفر').click();expect(page.locator('.rental-calendar-scroll').locator('.rental-slot.Occupied')).to_have_count(6);expect(page.locator('.rental-calendar-scroll').locator('.rental-slot.Available')).to_have_count(4)
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة صفحة التوفر').click()
 cal=pop.value;cal.wait_for_load_state();expect(cal.get_by_text('جدول توفر المعدات / Rental availability')).to_be_visible();assert len(re.findall(rb'/Type\s*/Page\b',cal.pdf(prefer_css_page_size=True)))==1;cal.close()
 with page.expect_download() as dl:page.get_by_role('button',name='تصدير صفحة التوفر CSV').click()
 assert '2026-12-03' in open(dl.value.path(),encoding='utf-8-sig').read()
 page.evaluate('window.scrollTo(0,0)');page.screenshot(path='/tmp/next-rental-calendar-desktop.png',full_page=True);page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.screenshot(path='/tmp/next-rental-calendar-mobile.png',full_page=True);page.set_viewport_size({'width':1440,'height':950})
 page.get_by_role('button',name='المعدات',exact=True).click();page.get_by_role('button',name='معدات جديدة').click();f=form();field(f,'number','UI-EQ');field(f,'name','معدة اختبار الواجهة');sel(f,'serviceItem','RENT');f.get_by_role('button',name='حفظ المعدة').click();saved()
 page.locator('#screen form').first.locator('[name=query]').fill('UI-EQ');page.locator('#screen form').first.get_by_role('button',name='عرض النتائج').click();page.get_by_role('button',name='جدول التوفر',exact=True).click();f=page.locator('#screen form').first;field(f,'from','2026-12-01');field(f,'to','2026-12-10');field(f,'query','UI-EQ');f.get_by_role('button',name='عرض التوفر').click();expect(page.locator('.rental-calendar-scroll').get_by_role('columnheader',name='12-01',exact=True)).to_be_visible();book=page.locator('.rental-calendar-unit').filter(has_text='UI-EQ').get_by_role('button',name='حجز الفترة',exact=True);expect(book).to_be_visible();book.click();f=form();sel(f,'customer','C');expect(f.locator('[name=from]')).to_have_value('2026-12-01');expect(f.locator('[name=to]')).to_have_value('2026-12-10');field(f,'rate','123.45');f.get_by_role('button',name='حفظ الحجز').click();saved();page.get_by_role('button',name='UI-EQ',exact=True).click()
 page.locator('.rental-detail tbody tr').filter(has_text='عميل التأجير').get_by_role('button').first.click();expect(page.locator('.rental-detail')).to_contain_text('محجوز');page.get_by_role('button',name='تسليم المعدة').click();f=form();field(f,'date','2026-12-03');field(f,'reason','Delivered');f.get_by_role('button',name='اعتماد الإجراء').click();saved()
 page.locator('.rental-detail tbody tr').filter(has_text='Delivered').get_by_role('button').first.click();expect(page.frame_locator('.rental-evidence-preview iframe').locator('body')).to_contain_text('Equipment handover receipt')
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة المستند',exact=True).click()
 receipt=pop.value;receipt.wait_for_load_state();assert 'UI-EQ' in receipt.content();assert 'Delivered' not in receipt.locator('body').inner_text();assert len(re.findall(rb'/Type\s*/Page\b',receipt.pdf(prefer_css_page_size=True)))==1;receipt.close();page.get_by_role('button',name='إغلاق المعاينة').click()
 page.get_by_role('button',name='استرجاع المعدة').click();f=form();field(f,'date','2026-12-08');field(f,'reason','Returned');f.get_by_role('button',name='اعتماد الإجراء').click();saved();page.get_by_role('button',name='إصدار فاتورة التأجير').click();f=form();field(f,'date','2026-12-08')
 lost=[False]
 def drop(route):
  if not lost[0]:
   lost[0]=True;r=route.fetch();assert r.status==200;route.abort()
  else:route.continue_()
 page.route('**/api/rental-invoice',drop);f.get_by_role('button',name='إصدار الفاتورة',exact=True).click();expect(page.get_by_role('button',name='التحقق من نفس العملية')).to_be_visible();page.get_by_role('button',name='التحقق من نفس العملية').click();saved();page.unroute('**/api/rental-invoice',drop)
 expect(page.locator('.rental-detail')).to_contain_text('مفوتر')
 page.get_by_role('button',name='معاينة فاتورة التأجير').click();expect(page.frame_locator('.rental-evidence-preview iframe').locator('body')).to_contain_text('851.81');page.get_by_role('button',name='إغلاق المعاينة').click()
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة فاتورة التأجير').click()
 r=pop.value;r.wait_for_load_state();assert r.url.endswith('') and 'rental-invoice-print' in r.url;assert '851.81' in r.locator('body').inner_text();r.close()
 for width in [320,360,390,768,1024,1440]:
  page.set_viewport_size({'width':width,'height':840});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),width
 assert not errors,errors;browser.close()
print('PASS: actual rental unit and booking, dispatch/return, lost invoice response idempotency, official internal invoice amounts, register PDF and mobile widths')
