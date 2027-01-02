"""Real isolated Worker localization inventory. No production credentials/data.
Use IDs for navigation and never submit a document or click destructive actions."""
from ui_nav import open_rail_module
import os,sys,json,re,time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
out=Path(os.environ.get('NEXT_LOCALIZATION_OUTPUT','/tmp/next-localization-coverage'));out.mkdir(parents=True,exist_ok=True)
views=['home','salesOverview','sales','pos','quotes','salesOrders','purchaseOverview','purchases','purchaseOrders','inventory','contacts','payments','accounting','expenses','hr','payroll','projects','assets','rental','manufacturing','approvals','documents','reports','settings']
results=[];errors=[]
script=r"""()=>{const ar=/[\u0621-\u063a\u0641-\u064a\u066e-\u06d3]/u,visible=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none',out=new Map(),add=(type,s,el)=>{s=(s??'').replace(/\s+/g,' ').trim();if(s&&ar.test(s)&&!s.includes('اسم عميل محفوظ')){const key=type+'|'+s;if(!out.has(key))out.set(key,{type,text:s,tag:el.tagName,cls:String(el.className??'').slice(0,80)})}};
 for(const el of document.querySelectorAll('button,label,th,summary,legend,h1,h2,h3,h4,nav a,[role=tab],option,input,select,textarea,[aria-label],[title]')){
  const option=el.tagName==='OPTION';if(!(option?visible(el.closest('select')):visible(el)))continue;
  if(option)add('option',el.textContent,el);
  else if(el.matches('button,label,th,summary,legend,h1,h2,h3,h4,nav a,[role=tab]')){const direct=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.nodeValue).join(' ');add('control',direct||el.innerText,el)}
  for(const a of ['aria-label','title','placeholder','data-label'])add(a,el.getAttribute(a),el);
 }
 const root=document.querySelector('#screen')??document.body,walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const t=walker.currentNode,e=t.parentElement;if(!visible(e)||e.closest('script,style,input,textarea,select,button,label,th,summary,legend,h1,h2,h3,h4,nav,td,[aria-hidden=true]'))continue;add('copy',t.nodeValue,e);}
 return {residual:[...out.values()],heading:document.querySelector('#screen h1')?.textContent||document.title,width:innerWidth,scrollWidth:document.documentElement.scrollWidth};}"""
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(ignore_https_errors=True,viewport={'width':1440,'height':900});page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 def settle():
  expect(page.locator('#screen')).to_have_attribute('aria-busy','false',timeout=15000)
  page.wait_for_timeout(180)
 def capture(section):
  row=page.evaluate(script);row['section']=section;results.append(row)
  print(section,'controls',sum(v['type']!='copy' for v in row['residual']),'copy',sum(v['type']=='copy' for v in row['residual']),'width',row['scrollWidth'],flush=True)
  # Save incremental evidence so one unexpected UI can't hide other findings.
  (out/'coverage.json').write_text(json.dumps({'views':results,'errors':errors},ensure_ascii=False,indent=2))
  assert row['width']>=row['scrollWidth'],(section,row['width'],row['scrollWidth'])
 def go(v):
  page.set_viewport_size({'width':1440,'height':900})
  parent={'quotes':'sales','salesOrders':'sales','purchaseOrders':'purchases','salesOverview':'sales','purchaseOverview':'purchases'}.get(v,v)
  if v=='home':page.locator('.wordmark').click()
  elif page.locator('body.launcher').count():
   page.locator('.modulegrid [data-view="'+parent+'"]').click()
   if v==parent and parent in ('sales','purchases'):page.locator('[data-stage="'+parent+'"]').click()
  else:open_rail_module(page,parent,overview=v in ('salesOverview','purchaseOverview'))
  if v!=parent and v not in ('salesOverview','purchaseOverview'):page.locator('[data-stage="'+v+'"]').click()
  settle()
 page.goto(url+'/login');page.locator('#login-language').click();expect(page.locator('html')).to_have_attribute('dir','ltr');capture('login')
 page.locator('#login').fill('visualowner');page.locator('#key').fill(os.environ['NEXT_VISUAL_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 expect(page.locator('.modulegrid .orb')).to_have_count(18,timeout=15000)
 if page.locator('html').get_attribute('lang')!='en':page.locator('#language-toggle').click()
 expect(page.locator('html')).to_have_attribute('dir','ltr');expect(page.locator('#language-toggle')).to_be_enabled()
 for v in views:
  if v!='home':go(v)
  capture(v)
  if v not in ('salesOverview','sales','quotes','salesOrders','purchaseOverview','purchases','purchaseOrders'):
   nav=page.locator('#screen nav.sales-workflow button, #screen .settings-navigation button, #screen .report-category-nav button')
   n=nav.count()
   for i in range(n):
    target=nav.nth(i)
    if not target.is_visible() or not target.is_enabled():continue
    label=target.inner_text().strip()
    target.click();settle();capture(f'{v}/{i}:{label}')
  if v=='settings':
   # Letterhead settings terms and guarded form fields are internal UI only.
   for selector in ['#screen .print-default-terms summary']:
    if page.locator(selector).count() and page.locator(selector).is_visible():page.locator(selector).click();capture(v+'/expanded')
 # Open seeded fiscal and commercial records, audit actual workbench and
 # verify switching language never reissues or alters the displayed identity.
 for v in ('quotes','sales','purchases'):
  go(v);page.locator('.commercial-quick-actions').get_by_role('button',name='Open record').click();expect(page.locator('.document-workbench')).to_be_visible()
  record=page.locator('.document-context-id').inner_text();expect(page.locator('.document-context-id')).to_have_text(record);capture(v+'/record')
  page.locator('#language-toggle').click();expect(page.locator('html')).to_have_attribute('dir','rtl');expect(page.locator('.document-context-id')).to_have_text(record);expect(page.locator('.document-progress')).to_be_visible()
  page.locator('#language-toggle').click();expect(page.locator('html')).to_have_attribute('dir','ltr');expect(page.locator('.document-context-id')).to_have_text(record)
 go('payments');page.get_by_role('button',name='Voucher register').click();settle()
 if page.locator('.payment-register-table .record-open-link').count():
  page.locator('.payment-register-table .record-open-link').first.click();expect(page.locator('.payment-detail')).to_be_visible();capture('payments/posted-voucher')
  record=page.locator('.inventory-document-id').inner_text();page.locator('#language-toggle').click();expect(page.locator('html')).to_have_attribute('dir','rtl');expect(page.locator('.inventory-document-id')).to_have_text(record);page.locator('#language-toggle').click();expect(page.locator('html')).to_have_attribute('dir','ltr')
 # Stored business name must remain exact after an English navigation.
 go('contacts');assert 'اسم عميل محفوظ' in page.locator('#screen').inner_text()
 # Toggle language in place; route and records must not be lost.
 heading=page.locator('#screen h1').inner_text();page.locator('#language-toggle').click();expect(page.locator('html')).to_have_attribute('dir','rtl');assert 'اسم عميل محفوظ' in page.locator('#screen').inner_text()
 print('AUDIT: captured',len(results),'English states; Arabic business name preserved; JS errors',len(errors),flush=True)
 (out/'coverage.json').write_text(json.dumps({'views':results,'errors':errors},ensure_ascii=False,indent=2))
 assert not errors,errors
 browser.close()
