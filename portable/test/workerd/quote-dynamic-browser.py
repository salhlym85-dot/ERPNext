import os,sys,pathlib
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');out=pathlib.Path(os.environ.get('NEXT_QUOTE_OUTPUT','/tmp/next-quote-dynamic'));out.mkdir(exist_ok=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);page=browser.new_page(viewport={'width':1440,'height':950});errs=[];page.on('pageerror',lambda e:(errs.append(str(e)),print('PAGE ERROR:',str(e),flush=True)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('quoteowner');page.locator('#key').fill(os.environ['NEXT_QUOTE_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=quotes]').click();page.get_by_role('button',name='عرض سعر جديد',exact=True).click();page.locator('[data-activity=EquipmentRental]').click();f=page.locator('#screen form')
 expect(f.locator('[name=item]')).to_have_count(0);expect(f.locator('[name=equipment]')).to_have_count(0);expect(f.get_by_role('button',name='حفظ المستند')).to_be_disabled();page.screenshot(path=str(out/'empty-ar.png'),full_page=True)
 f.locator('[name=party]').select_option('C')
 f.get_by_role('button',name='إضافة رسم تأجير').click();f.locator('[name=item]').select_option('PRODUCT');f.locator('[name=quantity]').fill('2');f.locator('[name=unitPrice]').fill('100')
 f.get_by_role('button',name='إضافة قسم').click();f.locator('.quote-layout-section input').fill('Equipment package')
 f.get_by_role('button',name='إضافة معدة').click();f.locator('[name=equipment]').select_option(os.environ['NEXT_QUOTE_EQUIPMENT']);f.locator('[name=billingUnit]').nth(1).select_option('day');f.locator('[name=quantity]').nth(1).fill('3');f.locator('[name=unitPrice]').nth(1).fill('50')
 f.get_by_role('button',name='إضافة ملاحظة').click();f.locator('.quote-layout-note textarea').fill('Customer approved display note')
 f.locator('.quote-layout-section').get_by_role('button',name='نقل لأعلى').click();expect(f.locator('.quote-layout-table tbody tr').first).to_have_class('quote-layout-section')
 for w in [1440,1024,390,320]:
  page.set_viewport_size({'width':w,'height':950});page.evaluate('window.scrollTo(0,0)');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w;page.screenshot(path=str(out/f'form-ar-{w}.png'),full_page=True)
 page.locator('#language-toggle').click();expect(f.get_by_role('button',name='Add rental charge')).to_be_visible();expect(f.get_by_role('button',name='Add equipment')).to_be_visible();expect(f.locator('.quote-layout-section input')).to_have_value('Equipment package')
 for w in [1440,390,320]:
  page.set_viewport_size({'width':w,'height':950});page.evaluate('window.scrollTo(0,0)');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w;page.screenshot(path=str(out/f'form-en-{w}.png'),full_page=True)
 page.set_viewport_size({'width':1440,'height':950});page.locator('#language-toggle').click();f.get_by_role('button',name='حفظ المستند').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible();assert not errs,errs
 for activity,button,fieldname,item,expected in [
  ('MaterialSupply','إضافة منتج',None,'GOODS',['GOODS']),
  ('Services','إضافة خدمة','activity_scope','PRODUCT',['PRODUCT','RENT']),
  ('Projects','إضافة بند مشروع','activity_projectName','PRODUCT',['PRODUCT','RENT','GOODS'])]:
  page.get_by_role('button',name='عرض سعر جديد',exact=True).click()
  expect(page.locator('.sales-activity-card')).to_have_count(4)
  for w in [1440,390,320]:
   page.set_viewport_size({'width':w,'height':950});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w
  page.set_viewport_size({'width':1440,'height':950});page.locator('[data-activity='+activity+']').click()
  f=page.locator('#screen form');expect(f.locator('.sales-activity-banner')).to_be_visible()
  expect(f.get_by_role('button',name='إضافة معدة',exact=True)).to_have_count(0)
  if fieldname:f.locator('[name='+fieldname+']').fill('Synthetic contract scope')
  f.locator('[name=party]').select_option('C')
  f.get_by_role('button',name=button,exact=True).click()
  expect(f.locator('select[name=item] option')).to_have_count(len(expected)+1)
  assert sorted(f.locator('select[name=item] option').evaluate_all('(o)=>o.map(x=>x.value)'))==sorted(['']+expected)
  f.locator('[name=item]').select_option(item);f.locator('[name=unitPrice]').fill('100')
  assert f.locator('[name=warehouse]').count()==(1 if activity!='Services' else 0)
  if activity=='Projects':
   f.locator('[name=activity_billing]').select_option('milestone')
   f.get_by_role('button',name='إضافة بند مشروع',exact=True).click()
   f.locator('[name=item]').nth(1).select_option('GOODS');f.locator('[name=unitPrice]').nth(1).fill('100')
  expect(f.locator('[name=activity_plannedFrom]')).to_have_count(0)
  expect(f.locator('[name=activity_acceptance]')).to_have_count(1 if activity=='Services' else 0)
  page.screenshot(path=str(out/f'{activity}-ar-1440.png'),full_page=True)
  page.locator('#language-toggle').click()
  for w in [1440,390,320]:
   page.set_viewport_size({'width':w,'height':950});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(activity,w);page.screenshot(path=str(out/f'{activity}-en-{w}.png'),full_page=True)
  page.set_viewport_size({'width':1440,'height':950});page.locator('#language-toggle').click()
  f.get_by_role('button',name='حفظ المستند').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
  row=page.locator('.commercial-register-table tbody tr').first;row.locator('.sales-doc-link').click()
  expect(page.locator('.document-workbench')).to_be_visible()
  expect(page.locator('.document-workbench')).to_contain_text({'MaterialSupply':'توريد المواد','Services':'الخدمات','Projects':'المشاريع والمقاولات'}[activity])
  expect(page.frame_locator('.document-preview-area iframe').get_by_text('نوع النشاط / Activity',exact=True)).to_be_visible()
  # Move through the actual activity-specific order and billing controls.
  page.get_by_role('button',name='تحويل إلى أمر بيع',exact=True).click()
  linked=page.locator('.document-related tbody tr').filter(has_text='أمر بيع');expect(linked).to_have_count(1)
  linked.get_by_role('button',name='فتح',exact=True).click()
  expect(page.locator('[data-stage=salesOrders]')).to_have_attribute('aria-current','page')
  expect(page.get_by_role('button',name='ترحيل فاتورة كاملة',exact=True)).to_have_count(0)
  def action(label,fields):
   b=page.get_by_role('button',name=label,exact=True);expect(b).to_be_visible();form=page.locator('form').filter(has=b)
   for name,value in fields.items():form.locator('[name='+name+']').fill(value)
   b.click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
  if activity=='MaterialSupply':
   expect(page.get_by_role('button',name='فوترة الكميات المسلّمة',exact=True)).to_have_count(0)
   action('ترحيل إذن تسليم جزئي',{'qty0':'1'});action('فوترة الكميات المسلّمة',{'qty0':'1'})
   expect(page.locator('.document-related tbody tr').filter(has_text='إذن تسليم')).to_have_count(1)
  elif activity=='Services':
   expect(page.get_by_role('button',name='ترحيل إذن تسليم جزئي',exact=True)).to_have_count(0)
   expect(page.locator('[name=amount0]')).to_have_value('100.00')
   assert page.locator('[name=amount0]').evaluate('(e)=>e.readOnly')
   action('ترحيل فاتورة الخدمة',{'reference':'Signed synthetic acceptance'})
  else:
   action('ترحيل فاتورة المستخلص',{'reference':'Accepted milestone A','amount0':'40'})
   action('ترحيل فاتورة المستخلص',{'reference':'Accepted milestone B','amount0':'60'})
   action('ترحيل إذن تسليم جزئي',{'qty1':'1'});action('فوترة الكميات المسلّمة',{'qty1':'1'})
  expect(page.locator('.document-related tbody tr').filter(has_text='فاتورة مبيعات')).to_have_count(3 if activity=='Projects' else 1)
  page.locator('[data-stage=quotes]').click();expect(page.locator('.commercial-register-table')).to_be_visible()
 filter_select=page.locator('.sales-filters select[name=activity]')
 filter_select.select_option('Projects');expect(page.locator('.commercial-register-table tbody tr')).to_have_count(1)
 expect(page.locator('.commercial-register-table tbody tr')).to_contain_text('المشاريع والمقاولات')
 filter_select.select_option('Services');expect(page.locator('.commercial-register-table tbody tr')).to_have_count(1)
 expect(page.locator('.commercial-register-table tbody tr')).to_contain_text('الخدمات')
 filter_select.select_option('All');expect(page.locator('.commercial-register-table tbody tr')).to_have_count(4)
 assert not errs,errs
 browser.close();print('ALL FOUR ACTIVITY FORMS AND PRINT PASS; actual material handover/invoice, service completion and mixed project milestones/delivery/invoices');print('CHROMIUM PASS: empty quote, actual product/equipment and display rows, row ordering, bilingual responsive view, posting')
