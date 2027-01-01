import os,sys,json
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);source=browser.new_context(ignore_https_errors=True);target=browser.new_context(ignore_https_errors=True);a=source.new_page();b=target.new_page();errors=[]
 for page,login,key in [(a,'roundsource',os.environ['NEXT_ROUND_SOURCE_KEY']),(b,'roundtarget',os.environ['NEXT_ROUND_TARGET_KEY'])]:
  page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url+'/login');page.locator('#login').fill(login);page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk',timeout=30000)
 pack=a.evaluate("""async()=>{const stamp=(await (await fetch('/api/version')).json()).commit.slice(0,16),url='/archive-crypto.mjs?build='+stamp,mod=await import(url),raw=await (await fetch('/api/export')).text();if(JSON.parse(raw).payload.schemaVersion!==74)throw Error('archive version');const encrypted=await mod.encryptWorkspaceArchive(raw,'isolated-v74-passphrase');return {encrypted,stamp}}""")
 result=b.evaluate("""async pack=>{const c=await import('/archive-crypto.mjs?build='+pack.stamp),client=await import('/restore-client.mjs?build='+pack.stamp),raw=await c.decryptWorkspaceArchive(pack.encrypted,'isolated-v74-passphrase');const post=async(path,input)=>{const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});const body=await r.json();if(!r.ok)throw Error(JSON.stringify(body));return body};return await client.uploadRecoveryArchive(raw,post)}""",pack);assert result['result']['restored']==2,result
 b.reload();expect(b.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible(timeout=30000);assert not errors,errors;print('BROWSER PASS: v74 encrypted backup decoded and restored using exact release-versioned static modules');browser.close()
