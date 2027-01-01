import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');phrase='synthetic-browser-stream-password-2027'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True);ctx.add_init_script("window.showDirectoryPicker=async()=>await navigator.storage.getDirectory()");page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def login(name,key):
  page.goto(url+'/login');page.locator('#login').fill(name);page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 login('streamowner',os.environ['NEXT_SCALE_OWNER']);page.locator('.modulegrid [data-view=settings]').click();page.locator('.settings-navigation').get_by_role('button',name='نسخة احتياطية مشفرة',exact=True).click()
 panel=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='نسخة احتياطية مشفرة',exact=True))
 expect(panel).to_be_visible();panel.locator('[name=passphrase]').fill(phrase);panel.locator('[name=repeat]').fill(phrase)
 try:
  with page.expect_download(timeout=120000) as d:panel.get_by_role('button',name='تنزيل نسخة مشفرة').click()
 except Exception:
  print('BACKUP STATUS',panel.locator('.workspace-status').all_text_contents(),'PAGE ERRORS',errors,flush=True);raise
 file=d.value.path();assert os.path.getsize(file)>16*1024*1024;assert b'NEXT-chunked-workspace-v2' in open(file,'rb').read(1024)
 page.locator('.settings-navigation').get_by_role('button',name='النسخ الاحتياطي الشهري',exact=True).click()
 monthly=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='النسخ الاحتياطي الشهري',exact=True))
 expect(monthly.get_by_role('button',name='اختيار مجلد الحفظ')).to_be_visible(timeout=30000);monthly.get_by_role('button',name='اختيار مجلد الحفظ').click();expect(monthly.get_by_text('تم التحقق من 1 ملف محلي.')).to_be_visible(timeout=120000)
 saved=page.evaluate("async()=>{const h=await navigator.storage.getDirectory(),files=[];for await(const [n,f] of h.entries())files.push({name:n,size:(await f.getFile()).size});return files}")
 assert len(saved)==1 and saved[0]['size']>16*1024*1024
 page.locator('#logout').click();page.wait_for_url('**/login');login('streambrowserrecover',os.environ['NEXT_SCALE_RECOVER'])
 restore=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='استعادة نسخة محفوظة'));expect(restore).to_be_visible();restore.locator('[name=archive]').set_input_files(file);restore.locator('[name=passphrase]').fill(phrase);restore.get_by_role('button',name='استعادة والتحقق').click()
 # Measure the full 8k-document semantic replay instead of ending at a two-minute UI timeout.
 import time
 started=time.monotonic()
 expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible(timeout=420000)
 print('LARGE BROWSER RESTORE SECONDS',round(time.monotonic()-started,2),flush=True)
 assert not errors,errors
 browser.close()
print('PASS: actual browser automatic large-format download, encrypted manifest, upload, validated recovery and restart')
