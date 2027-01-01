import os,sys
from datetime import date,timedelta
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(ignore_https_errors=True,viewport={'width':1366,'height':900})
 page.set_default_timeout(8000)
 page.on('pageerror',lambda e:print(str(e),flush=True))
 page.goto(sys.argv[1].rstrip('/')+'/login')
 page.locator('#login').fill('visualowner')
 page.locator('#key').fill(os.environ['NEXT_VISUAL_KEY'])
 page.locator('#auth-submit').click()
 page.locator('.modulegrid [data-view=quotes]').click()
 page.get_by_role('button',name='عرض سعر جديد').click()
 f=page.locator('#screen form')
 def el(k):return f.locator('[name='+k+']').last
 el('party').select_option('C001')
 for k,v in dict(subject='تأجير رافعة متنقلة لأعمال التركيب',validUntil=(date.fromisoformat(el('date').input_value())+timedelta(days=30)).isoformat(),reference='RFQ-104',attention='أحمد سالم',payment='45 يومًا من تاريخ الفاتورة',phone='0500000000',agent='عمر خالد',email='buyer@example.com',sellerAddress='حي العليا، شارع الأمير سلطان',sellerEmail='sales@example.com',sellerPhone='0130000000',customerAddress='المنطقة الصناعية',site='الدمام، البوابة الثالثة',delivery='التسليم خلال يومين من استلام أمر الشراء.',terms='يشمل السعر المشغل والصيانة الدورية.\nيوفر العميل الوقود وتصاريح الدخول.',quantity='10',unitPrice='280',description='حمولة ٥٠ طن مع مشغل').items():el(k).fill(v)
 el('item').select_option('SRV-001')
 el('basis').select_option('hour')
 page.get_by_role('button',name='إضافة نقل إلى الموقع').click()
 el('item').select_option('SHIP')
 el('unitPrice').fill('300')
 for w in [390,1366]:
  page.set_viewport_size({'width':w,'height':900})
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
 f.locator('button[type=submit]').click()
 row=page.locator('#screen tbody tr').filter(has_text='3,565.00').first
 row.get_by_role('button',name='فتح',exact=True).click()
 with page.expect_popup() as popup:page.get_by_role('button',name='معاينة وطباعة').click()
 p=popup.value;p.wait_for_load_state();p.evaluate('document.fonts.ready')
 t=p.locator('body').inner_text()
 assert all(x in t for x in ['45 يوم','أحمد سالم','ساعة','نقل إلى الموقع','3,565.00','يوفر العميل']) and 'INTERNAL' not in t,t
 p.pdf(path='/tmp/quote-sample.pdf',format='A4',print_background=True)
 page.get_by_role('button',name='عرض جديد من هذا العرض').click()
 expect(el('payment')).to_have_value('45 يومًا من تاريخ الفاتورة')
 expect(el('basis')).to_have_value('delivery')
 page.get_by_role('button',name='إلغاء',exact=True).click()
 row.get_by_role('button',name='فتح',exact=True).click()
 page.once('dialog',lambda d:d.accept())
 page.get_by_role('button',name='تحويل إلى أمر بيع').click()
 expect(page.locator('#screen tbody tr').first).to_contain_text('3,565.00')
 print('PASS quote, print, conversion')
 b.close()
