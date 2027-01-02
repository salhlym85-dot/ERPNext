import os,sys,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');out=Path(os.environ['NEXT_VISUAL_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 errors=[]
 def login(name,key,width=1440):
  ctx=browser.new_context(ignore_https_errors=True,viewport={'width':width,'height':900});p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(url+'/login');p.locator('#login').fill(name);p.locator('#key').fill(key);p.locator('#auth-submit').click();p.wait_for_url('**/desk');return ctx,p
 def open_tab(p,name):
  if not p.locator('#notice-panel').is_visible():p.locator('#notice-button').click()
  p.locator('#notice-panel').get_by_role('button',name=name,exact=True).click()
 def read(p,path):
  return p.evaluate("""async path=>{const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({includeArchived:true,limit:100})});if(!r.ok)throw Error(r.status);return r.json()}""",path)
 oc,o=login('visualowner',os.environ['NEXT_VISUAL_KEY']);expect(o.locator('.modulegrid')).to_be_visible()
 open_tab(o,'الرسائل');panel=o.locator('#notice-panel');panel.get_by_role('button',name='رسالة جديدة').click();panel.locator('[name=recipient]').select_option('visualstaff');panel.locator('[name=subject]').fill('مراجعة فاتورة');panel.locator('[name=body]').fill('يرجى مراجعة الفاتورة المرتبطة بالعملية.\nالبيانات تجريبية فقط.');open_tab(o,'الإشعارات');open_tab(o,'الرسائل');expect(panel.locator('[name=body]')).to_have_value('يرجى مراجعة الفاتورة المرتبطة بالعملية.\nالبيانات تجريبية فقط.')
 # The server commits first; the browser loses the HTTP response. Verify the same request, not a duplicate.
 def lost(route):
  real=route.fetch();assert real.status==200;route.abort()
 o.route('**/api/message-send',lost);panel.get_by_role('button',name='إرسال الرسالة').click();expect(panel.get_by_text('توجد عملية مراسلة أو ملاحظة لم تتأكد نتيجتها.')).to_be_visible();o.unroute('**/api/message-send');panel.get_by_role('button',name='التحقق من نفس العملية').click();expect(panel.get_by_text('مراجعة فاتورة',exact=True)).to_be_visible();assert len(read(o,'messages')['messages'])==1
 o.screenshot(path=str(out/'messages-desktop.png'))
 sc,s=login('visualstaff',os.environ['NEXT_VISUAL_STAFF'],390);expect(s.locator('#notice-count')).to_have_text('1');s.locator('#notice-button').click();s.locator('#notice-panel').get_by_role('button',name='فتح الرسالة').click();sp=s.locator('#notice-panel');expect(sp.get_by_text('مراجعة فاتورة',exact=True)).to_be_visible();sp.get_by_role('button',name='تحديد كمقروء').click();expect(s.locator('#notice-count')).to_be_hidden();sp.get_by_role('button',name='رد',exact=True).click();sp.locator('[name=body]').fill('تمت المراجعة.');sp.get_by_role('button',name='إرسال الرد').click();expect(sp.get_by_text('تمت المراجعة.',exact=True)).to_be_visible();assert len(read(s,'messages')['messages'])==2
 s.set_viewport_size({'width':320,'height':844});assert s.evaluate('document.documentElement.scrollWidth<=innerWidth');s.screenshot(path=str(out/'messages-mobile.png'))
 open_tab(o,'الإشعارات');open_tab(o,'الرسائل');expect(panel.get_by_text('تمت المراجعة.',exact=True)).to_be_visible()
 open_tab(o,'الملاحظات')
 def create_note(title,visibility):
  panel.get_by_role('button',name='ملاحظة جديدة').click();panel.locator('[name=title]').fill(title);panel.locator('[name=body]').fill('محتوى اختباري محفوظ دون كشفه لمستخدم غير مصرح.');panel.locator('[name=visibility]').select_option(visibility);panel.get_by_role('button',name='حفظ الملاحظة').click();expect(panel.get_by_text(title,exact=True)).to_be_visible()
 create_note('ملاحظة خاصة','Private');create_note('ملاحظة الفريق','Team')
 open_tab(s,'الملاحظات');expect(sp.get_by_text('ملاحظة الفريق',exact=True)).to_be_visible();expect(sp.get_by_text('ملاحظة خاصة',exact=True)).to_have_count(0)
 team=panel.locator('.collaboration-record').filter(has_text='ملاحظة الفريق');team.get_by_role('button',name='تعديل الملاحظة').click();panel.locator('[name=title]').fill('ملاحظة الفريق المحدثة');panel.get_by_role('button',name='حفظ الملاحظة').click();expect(panel.get_by_text('ملاحظة الفريق المحدثة',exact=True)).to_be_visible()
 team=panel.locator('.collaboration-record').filter(has_text='ملاحظة الفريق المحدثة');team.get_by_role('button',name='أرشفة الملاحظة').click();expect(panel.get_by_text('ملاحظة الفريق المحدثة',exact=True)).to_have_count(0);panel.get_by_text('إظهار المؤرشفة').click();expect(panel.get_by_text('ملاحظة الفريق المحدثة',exact=True)).to_be_visible()
 # Real posted document context, not a manually guessed ID.
 panel.get_by_role('button',name='إغلاق').click();o.locator('.modulegrid [data-view=sales]').click();o.locator('[data-stage=sales]').click();invoice=os.environ['NEXT_VISUAL_INVOICE'];row=o.locator('#screen tbody tr').filter(has_text=invoice);row.get_by_role('button',name='فتح',exact=True).click();o.get_by_role('button',name='ملاحظة على المستند').click();expect(panel.get_by_text('المستند المرتبط: '+invoice,exact=True)).to_be_visible();panel.locator('[name=title]').fill('متابعة المستند');panel.locator('[name=body]').fill('مراجعة بيانات المستند.');panel.get_by_role('button',name='حفظ الملاحظة').click();expect(panel.get_by_text('متابعة المستند',exact=True)).to_be_visible()
 o.screenshot(path=str(out/'notes-desktop.png'))
 o.set_viewport_size({'width':390,'height':844});assert o.evaluate('document.documentElement.scrollWidth<=innerWidth');o.screenshot(path=str(out/'notes-mobile.png'))
 related=panel.locator('.collaboration-record').filter(has_text='متابعة المستند');related.get_by_role('button',name='فتح المستند المرتبط').click();expect(o.get_by_role('heading',name=invoice,exact=True)).to_be_visible();expect(panel).to_be_hidden()
 # Foreign tenant has no rights to any current user's records or message references.
 fc,f=login('visualforeign',os.environ['NEXT_VISUAL_FOREIGN'],390);expect(f.get_by_role('heading',name='إعداد مساحة العمل')).to_be_visible();assert read(f,'messages')['messages']==[];assert read(f,'notes')==[]
 assert not errors,errors
 browser.close()
print('PASS: real message compose, lost response retry without duplicates, notification source, read/reply, private/team notes, revision/archive, linked document, tenant isolation, responsive browser')
