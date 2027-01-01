import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');phrase='synthetic-backup-password-123456'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True);ctx.add_init_script("window.showDirectoryPicker=async()=>await navigator.storage.getDirectory()");page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def login(login,key):
  page.goto(url+'/login');page.locator('#login').fill(login);page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 login('backupbrowser',os.environ['NEXT_BACKUP_BROWSER']);page.locator('.modulegrid [data-view=settings]').click();page.locator('.settings-navigation').get_by_role('button',name='النسخ الاحتياطي الشهري',exact=True).click();panel=page.locator('#screen > .workspace-panel').filter(has=page.get_by_role('heading',name='النسخ الاحتياطي الشهري'))
 expect(panel.get_by_text('النسخ التلقائي غير مفعّل')).to_be_visible(timeout=10000)
 f=panel.locator('form').filter(has=page.get_by_role('button',name='إنشاء وتنزيل ملف المفتاح'));f.locator('[name=pass]').fill(phrase);f.locator('[name=confirmPass]').fill(phrase)
 with page.expect_download(timeout=30000) as dl:f.get_by_role('button',name='إنشاء وتنزيل ملف المفتاح').click()
 key=dl.value.path()
 f=panel.locator('form').filter(has=page.get_by_role('button',name='تفعيل النسخ التلقائي'));f.locator('[name=keyFile]').set_input_files(key);f.locator('[name=keyPass]').fill(phrase);f.locator('[name=ack]').check();f.get_by_role('button',name='تفعيل النسخ التلقائي').click();expect(panel.get_by_text('النسخ التلقائي مفعّل')).to_be_visible(timeout=30000)
 panel.get_by_role('button',name='إنشاء نسخة اختبار اليوم').click();expect(panel.get_by_text('نسخة اختبار ',exact=False)).to_be_visible(timeout=30000)
 with page.expect_download() as d:panel.get_by_role('link',name='تنزيل').click()
 backup=d.value.path()
 panel.get_by_role('button',name='اختيار مجلد الحفظ').click();expect(panel.get_by_text('تم التحقق من 1 ملف محلي.')).to_be_visible(timeout=30000)
 result=page.evaluate("""async()=>{const h=await navigator.storage.getDirectory();const files=[];for await(const [name,file] of h.entries())files.push({name,size:(await file.getFile()).size});return files}""")
 assert len(result)==1 and result[0]['name'].endswith('.nextbackup') and result[0]['size']>100
 # Corrupt the synthetic existing file; the application must refuse to overwrite it.
 page.evaluate("""async name=>{const h=await navigator.storage.getDirectory(),f=await h.getFileHandle(name),w=await f.createWritable();await w.write('DO NOT OVERWRITE');await w.close()}""",result[0]['name']);panel.get_by_role('button',name='مزامنة المجلد الآن').click();expect(panel.get_by_text('تعذر التحقق من النسخة المحلية. لم يُستبدل أي ملف موجود.')).to_be_visible(timeout=30000)
 assert page.evaluate("""async name=>(await (await (await navigator.storage.getDirectory()).getFileHandle(name)).getFile()).text()""",result[0]['name'])=='DO NOT OVERWRITE'
 
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.locator('#logout').click();page.wait_for_url('**/login');login('backupbrowserrecover',os.environ['NEXT_BACKUP_RECOVER']);recover=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='استعادة نسخة محفوظة'));recover.locator('[name=archive]').set_input_files(backup);recover.locator('[name=recoveryKey]').set_input_files(key);recover.locator('[name=passphrase]').fill(phrase);recover.get_by_role('button',name='استعادة والتحقق').click();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible(timeout=30000)
 assert page.evaluate("""async()=>{const s=await(await fetch('/api/state')).json();return s.documents.length===1&&s.documents[0].calculation.totalMinor===11500&&s.ledger.reduce((n,l)=>n+l.debit-l.credit,0)===0}""")
 assert not errors,errors
 browser.close()
print('PASS: browser generated encrypted recovery key, confirmed from file, enabled schedule, baseline download, decrypted real archive and staged restore, mobile')
