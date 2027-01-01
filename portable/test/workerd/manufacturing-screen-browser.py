import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('manufactureowner');page.locator('#key').fill(os.environ['NEXT_MFG_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=manufacturing]').click();expect(page.get_by_role('heading',name='التصنيع والإنتاج',exact=True)).to_be_visible()
 def form():return page.locator('.manufacturing-compose form')
 def field(f,k,v):f.locator('[name="'+k+'"]').fill(v)
 def sel(f,k,v):expect(f.locator('[name="'+k+'"] option[value="'+v+'"]')).to_have_count(1);f.locator('[name="'+k+'"]').select_option(v)
 def saved():expect(page.locator('#status')).to_have_text('تم الحفظ بنجاح',timeout=15000)
 with ctx.expect_page() as pop:page.get_by_role('button',name='معاينة وطباعة السجل').click()
 r=pop.value;r.wait_for_load_state();expect(r.get_by_text('سجل أوامر الإنتاج / Production orders')).to_be_visible();assert len(re.findall(rb'/Type\s*/Page\b',r.pdf(prefer_css_page_size=True)))>1;r.close()
 page.get_by_role('button',name='جاهزية الإنتاج',exact=True).click();f=page.locator('#screen form').first;field(f,'from','2026-12-01');f.locator('[name=status]').select_option('Waiting');f.get_by_role('button',name='فحص المواد').click();expect(page.locator('.production-readiness.Waiting')).to_have_count(25);expect(page.get_by_text('أوامر سابقة داخلة في الأولوية',exact=True)).to_be_visible()
 page.locator('details summary',has_text='تفاصيل المواد').first.click();expect(page.locator('details[open]').first).to_contain_text('RAW');expect(page.locator('details[open]').first).to_contain_text('متاح بعد الأولوية')
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة خطة التوفر').click()
 rr=pop.value;rr.wait_for_load_state();expect(rr.get_by_text('جاهزية الإنتاج / Manufacturing readiness')).to_be_visible();assert len(re.findall(rb'/Type\s*/Page\b',rr.pdf(prefer_css_page_size=True)))>1;rr.close()
 with page.expect_download() as dl:page.get_by_role('button',name='تصدير خطة التوفر CSV').click()
 assert 'بانتظار المواد' in open(dl.value.path(),encoding='utf-8-sig').read()
 page.evaluate('window.scrollTo(0,0)');page.screenshot(path='/tmp/next-mfg-readiness-desktop.png',full_page=True);page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert page.locator('.manufacturing-readiness-table details[open]').first.evaluate('(e)=>e.closest("td").clientWidth>=e.closest("tr").clientWidth-30');page.screenshot(path='/tmp/next-mfg-readiness-mobile.png',full_page=True);page.set_viewport_size({'width':1440,'height':950})
 page.get_by_role('button',name='قوائم المواد',exact=True).click();page.get_by_role('button',name='قائمة مواد جديدة').click();f=form();field(f,'number','UI-BOM');field(f,'name','وصفة اختبار الواجهة');sel(f,'output','FG');field(f,'batchSize','2');sel(f,'mat_0','RAW');field(f,'qty_0','2');f.get_by_role('button',name='إضافة مادة').click();sel(f,'mat_1','PART');field(f,'qty_1','2');f.get_by_role('button',name='حفظ الوصفة').click();saved()
 page.locator('#screen form').first.locator('[name=query]').fill('UI-BOM');page.locator('#screen form').first.get_by_role('button',name='عرض النتائج').click();page.get_by_role('button',name='UI-BOM',exact=True).click();page.get_by_role('button',name='أمر إنتاج من هذه الوصفة').click();f=form();field(f,'quantity','4');sel(f,'sourceWarehouse','MAIN');sel(f,'targetWarehouse','MAIN');field(f,'date','2026-12-01');f.get_by_role('button',name='حفظ الأمر').click();saved()
 page.locator('.manufacturing-detail tbody tr').filter(has_text='UI-BOM').get_by_role('button').first.click();expect(page.locator('.manufacturing-detail')).to_contain_text('مفتوح');page.get_by_role('button',name='إنتاج دفعة').click();f=form();field(f,'quantity','2');field(f,'date','2026-12-01');sel(f,'differenceAccount','5209');f.get_by_role('button',name='التحقق من المواد').click();expect(f.get_by_role('button',name='ترحيل الإنتاج')).to_be_enabled()
 lost=[False]
 def drop(route):
  if not lost[0]:
   lost[0]=True;r=route.fetch();assert r.status==200;route.abort()
  else:route.continue_()
 page.route('**/api/manufacturing-complete',drop);f.get_by_role('button',name='ترحيل الإنتاج').click();expect(page.get_by_role('button',name='التحقق من نفس العملية')).to_be_visible();page.get_by_role('button',name='التحقق من نفس العملية').click();saved();page.unroute('**/api/manufacturing-complete',drop)
 expect(page.locator('.manufacturing-detail')).to_contain_text('قيد التنفيذ');r=page.locator('.manufacturing-detail tbody tr').filter(has_text='MC-').first;r.get_by_role('button').first.click();expect(page.locator('.manufacturing-source')).to_contain_text('سند صرف مواد الإنتاج');expect(page.frame_locator('.manufacturing-evidence-preview iframe').locator('body')).to_contain_text('مصنع اختبار')
 with ctx.expect_page() as pop:page.get_by_role('button',name='طباعة السند المخزني').click()
 r=pop.value;r.wait_for_load_state();expect(r.get_by_text('مصنع اختبار')).to_be_visible();r.close()
 page.locator('.manufacturing-source').get_by_role('button',name='إغلاق').click();page.get_by_role('button',name='إلغاء المتبقي').click();f=form();field(f,'date','2026-12-02');field(f,'reason','Demand changed');f.get_by_role('button',name='إلغاء المتبقي',exact=True).click();saved();expect(page.locator('.manufacturing-detail')).to_contain_text('ملغى')
 for width in [320,360,390,768,1024,1440]:
  page.set_viewport_size({'width':width,'height':840});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),width
 page.set_viewport_size({'width':390,'height':844});page.evaluate('window.scrollTo(0,0)');page.screenshot(path='/tmp/next-manufacturing-mobile.png',full_page=True)
 assert not errors,errors;browser.close()
print('PASS: real manufacturing BOM, order, material preview, lost posting reply, actual stock source PDF, cancellation and mobile widths')
