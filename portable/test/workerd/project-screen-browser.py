import os,sys,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');start=os.environ['NEXT_PROJECT_FROM'];end=os.environ['NEXT_PROJECT_TO'];date=os.environ['NEXT_PROJECT_DATE'];sale=os.environ['NEXT_PROJECT_SALE'];purchase=os.environ['NEXT_PROJECT_PURCHASE']
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 def login(login,key):
  page.goto(url+'/login');page.locator('#login').fill(login);page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=projects]').click();expect(page.get_by_role('heading',name='المشاريع',exact=True)).to_be_visible()
 def compose():return page.locator('.project-compose')
 def field(f,k,v):f.locator('[name="'+k+'"]').fill(v)
 def status():return page.locator('#status')
 def open_tab(label):page.locator('.project-tabs').get_by_role('button',name=label,exact=True).click()
 login('projectowner',os.environ['NEXT_PROJECT_KEY'])
 # Printing the complete 62-project register uses multiple A4 pages.
 with ctx.expect_page() as pop:page.get_by_role('button',name='معاينة وطباعة',exact=True).click()
 reg=pop.value;reg.wait_for_load_state();expect(reg.get_by_text('سجل المشاريع / Project register')).to_be_visible();assert len(re.findall(rb'/Type\s*/Page\b',reg.pdf(prefer_css_page_size=True)))>1;reg.close()
 page.get_by_role('button',name='مشروع جديد').click();f=compose().locator('form');field(f,'number','UI-PROJECT');field(f,'name','مشروع اختبار الواجهة');expect(f.locator('[name=customers] option[value=C]')).to_have_count(1);f.locator('[name=customers]').select_option('C');field(f,'start',start);field(f,'end',end);field(f,'budget','500')
 lost=[False]
 def drop(route):
  if not lost[0]:
   lost[0]=True;r=route.fetch();assert r.status==200;route.abort()
  else:route.continue_()
 page.route('**/api/project-create',drop);f.get_by_role('button',name='حفظ المشروع').click();expect(page.get_by_role('button',name='التحقق من نفس العملية')).to_be_visible(timeout=10000);page.get_by_role('button',name='التحقق من نفس العملية').click();expect(status()).to_have_text('تم الحفظ بنجاح',timeout=10000);page.unroute('**/api/project-create',drop)
 filt=page.locator('#screen form').first;field(filt,'query','UI-PROJECT');filt.get_by_role('button',name='عرض النتائج').click();page.get_by_role('row').filter(has_text='UI-PROJECT').get_by_role('button',name='فتح المشروع').click();expect(page.get_by_role('heading',name='UI-PROJECT · مشروع اختبار الواجهة')).to_be_visible()
 page.get_by_role('button',name='تعديل خطة المشروع').click();f=compose().locator('form');field(f,'name','مشروع محدث');field(f,'budget','750');field(f,'reason','Approved budget revision');f.get_by_role('button',name='حفظ التعديل').click();expect(page.get_by_role('heading',name='UI-PROJECT · مشروع محدث')).to_be_visible()
 # Slow only the first date-filter detail read; a subsequent real tab click
 # must be retained while the filter is in flight.
 page.evaluate("() => {const original=window.fetch;let slow=true;window.fetch=async (...args)=>{const u=String(args[0]);if(slow&&u.includes('/api/project-detail')){slow=false;await new Promise(r=>setTimeout(r,700));}return original(...args);};}")
 page.locator('#screen form').first.locator('[name=from]').fill(date);page.locator('#screen form').first.locator('[name=to]').fill(date);page.locator('#screen form').first.get_by_role('button',name='عرض النتائج').click();expect(page.get_by_role('heading',name='UI-PROJECT · مشروع محدث')).to_be_visible()

 open_tab('المهام');page.get_by_role('button',name='مهمة جديدة').click();f=compose().locator('form');field(f,'name','مهمة تركيب');field(f,'dueDate',end);field(f,'estimateMinutes','480');f.get_by_role('button',name='حفظ المهمة').click();row=page.locator('.project-detail tbody tr').filter(has_text='مهمة تركيب');expect(row).to_be_visible()
 row.get_by_role('button',name='تعديل',exact=True).click();f=compose().locator('form');field(f,'name','مهمة معدلة');field(f,'estimateMinutes','540');field(f,'reason','Approved scope');f.get_by_role('button',name='حفظ المهمة').click();row=page.locator('.project-detail tbody tr').filter(has_text='مهمة معدلة');expect(row).to_be_visible()
 page.get_by_role('button',name='لوحة المهام',exact=True).click()
 card=page.locator('.project-kanban-column[data-stage="Open"]').filter(has_text='مهمة معدلة').locator('[draggable=true]').filter(has_text='مهمة معدلة');expect(card).to_be_visible()
 card.drag_to(page.locator('.project-kanban-column[data-stage="In Progress"]'))
 f=compose().locator('form');expect(f.locator('[name=status]')).to_have_value('In Progress');field(f,'reason','Started from board');f.get_by_role('button',name='اعتماد الحالة').click()
 expect(page.locator('.project-kanban-column[data-stage="In Progress"]').get_by_text('مهمة معدلة',exact=True)).to_be_visible()
 page.get_by_role('button',name='قائمة المهام',exact=True).click()
 # Closing with an incomplete task must be refused.
 page.get_by_role('button',name='إغلاق المشروع').click();f=compose().locator('form');field(f,'reason','Not ready');f.get_by_role('button',name='اعتماد الحالة').click();expect(status()).to_contain_text('أكمل جميع مهام المشروع',timeout=10000);compose().get_by_role('button',name='إلغاء').click()
 open_tab('ساعات العمل');page.get_by_role('button',name='تسجيل ساعات عمل').click();f=compose().locator('form');field(f,'workDate',date);expect(f.locator('[name=employees] option').filter(has_text='موظف المشروع')).to_have_count(1);expect(f.locator('[name=tasks] option').filter(has_text='مهمة معدلة')).to_have_count(1);f.locator('[name=employees]').select_option(index=1);f.locator('[name=tasks]').select_option(index=1);field(f,'startTime','08:00');field(f,'endTime','10:00');field(f,'billableMinutes','90');field(f,'rate','100');field(f,'memo','تقرير عمل');f.get_by_role('button',name='حفظ الساعات').click();
 expect(page.locator('.project-detail tbody tr').filter(has_text='موظف المشروع')).to_be_visible()
 # An overlapping timesheet is rejected, with no duplicated time.
 page.get_by_role('button',name='تسجيل ساعات عمل').click();f=compose().locator('form');f.locator('[name=employees]').select_option(index=1);f.locator('[name=tasks]').select_option(index=1);field(f,'startTime','09:00');field(f,'endTime','11:00');field(f,'memo','Overlap');f.get_by_role('button',name='حفظ الساعات').click();expect(status()).to_contain_text('تتداخل',timeout=10000);compose().get_by_role('button',name='إلغاء').click()
 row=page.locator('.project-detail tbody tr').filter(has_text='موظف المشروع');row.get_by_role('button',name='إلغاء السجل',exact=True).click();f=compose().locator('form');field(f,'reason','Correct time evidence');f.get_by_role('button',name='اعتماد الإلغاء').click();expect(row.get_by_text('ملغى',exact=False)).to_be_visible()
 page.get_by_role('button',name='تسجيل ساعات عمل').click();f=compose().locator('form');f.locator('[name=employees]').select_option(index=1);f.locator('[name=tasks]').select_option(index=1);field(f,'startTime','08:00');field(f,'endTime','10:00');field(f,'billableMinutes','90');field(f,'rate','100');field(f,'memo','Corrected time');f.get_by_role('button',name='حفظ الساعات').click();expect(page.locator('.project-detail tbody tr').filter(has_text='موظف المشروع')).to_have_count(2)

 open_tab('التحليل المالي');page.get_by_role('button',name='ربط قيد فعلي بالمشروع').click();f=compose().locator('form');field(f,'query',sale);f.get_by_role('button',name='بحث').click();row=compose().locator('tbody tr').filter(has_text=sale);expect(row).to_have_count(1);row.get_by_role('button',name='ربط مبلغ').click();f=compose().locator('form');field(f,'amount','500');field(f,'reason','Actual revenue');f.get_by_role('button',name='اعتماد الربط').click();expect(page.locator('.project-detail tbody tr').filter(has_text=sale)).to_be_visible()
 with ctx.expect_page() as pop:page.locator('.project-detail tbody tr').filter(has_text=sale).get_by_role('button',name='معاينة',exact=True).click()
 source=pop.value;source.wait_for_load_state();assert sale in source.content();source.close()

 page.get_by_role('button',name='ربط قيد فعلي بالمشروع').click();f=compose().locator('form');field(f,'query',purchase);f.get_by_role('button',name='بحث').click();row=compose().locator('tbody tr').filter(has_text=purchase);expect(row).to_have_count(1);row.get_by_role('button',name='ربط مبلغ').click();f=compose().locator('form');field(f,'amount','200');field(f,'reason','Actual cost');f.get_by_role('button',name='اعتماد الربط').click();expect(page.locator('.project-detail tbody tr').filter(has_text=purchase)).to_be_visible()
 # Actual printed source and project PDF, not an estimate-as-revenue.
 with ctx.expect_page() as pop:page.get_by_role('button',name='معاينة وطباعة',exact=True).click()
 pr=pop.value;pr.wait_for_load_state();expect(pr.get_by_text('التحليل المالي للمشروع / Project ledger')).to_be_visible();assert '300.00 SAR' in pr.content();pdf=pr.pdf(prefer_css_page_size=True);assert len(re.findall(rb'/Type\s*/Page\b',pdf))==1;pr.close()
 with page.expect_download() as dl:page.get_by_role('button',name='تصدير Excel / CSV').click()
 assert sale in open(dl.value.path(),encoding='utf-8-sig').read()
 row=page.locator('.project-detail tbody tr').filter(has_text=purchase);row.get_by_role('button',name='تحرير الربط').click();f=compose().locator('form');field(f,'reason','Correct attribution');f.get_by_role('button',name='تحرير الربط').click();expect(page.locator('.project-detail tbody tr').filter(has_text=purchase).get_by_text('ربط محرر',exact=True)).to_be_visible()
 open_tab('المهام');row=page.locator('.project-detail tbody tr').filter(has_text='مهمة معدلة');row.get_by_role('button',name='تغيير الحالة').click();f=compose().locator('form');f.locator('[name=status]').select_option('Complete');field(f,'reason','Done');f.get_by_role('button',name='اعتماد الحالة').click();expect(row.get_by_text('مكتملة',exact=True)).to_be_visible();page.get_by_role('button',name='إغلاق المشروع').click();f=compose().locator('form');field(f,'reason','Completed');f.get_by_role('button',name='اعتماد الحالة').click();expect(page.get_by_text('إعادة فتح المشروع',exact=True)).to_be_visible()
 page.get_by_role('button',name='إعادة فتح المشروع').click();f=compose().locator('form');field(f,'reason','Approved reopening');f.get_by_role('button',name='اعتماد الحالة').click();expect(page.get_by_role('button',name='إغلاق المشروع',exact=True)).to_be_visible();page.get_by_role('button',name='إغلاق المشروع',exact=True).click();f=compose().locator('form');field(f,'reason','Finished after review');f.get_by_role('button',name='اعتماد الحالة').click();expect(page.get_by_text('إعادة فتح المشروع',exact=True)).to_be_visible()

 open_tab('السجل');expect(page.get_by_text('تعديل خطة المشروع',exact=True)).to_be_visible();expect(page.get_by_text('تحرير ربط',exact=True)).to_be_visible()
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');page.screenshot(path='/tmp/next-project-mobile.png',full_page=True)
 page.locator('#logout').click();page.wait_for_url('**/login');login('projecttasks',os.environ['NEXT_PROJECT_STAFF']);filt=page.locator('#screen form').first;field(filt,'query','UI-PROJECT');filt.get_by_role('button',name='عرض النتائج').click();page.get_by_role('row').filter(has_text='UI-PROJECT').get_by_role('button',name='فتح المشروع').click();expect(page.locator('.project-tabs').get_by_role('button',name='التحليل المالي')).to_have_count(0);expect(page.locator('.project-tabs').get_by_role('button',name='ساعات العمل')).to_have_count(0);expect(page.locator('.project-tabs').get_by_role('button',name='المهام')).to_be_visible();expect(page.get_by_text('ميزانية التكلفة',exact=True)).to_have_count(0);assert not errors,errors
 browser.close()
print('PASS: actual project UI, lost commit replay, versioned project/task updates, hours overlap denial, exact sourced revenue/cost and released allocation, A4/CSV, close task guards, role-scoped screen, mobile')
