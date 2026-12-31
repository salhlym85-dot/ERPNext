/* Real browser acceptance on a NEW isolated NEXT visual site only.
 * Run with Playwright installed in the test host, not production.
 * Screenshots and detailed results are kept even on failure.
 * Route coverage is not financial workflow coverage.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:8082';
const out = path.resolve(process.env.NEXT_VISUAL_RESULTS || 'next-visual-results');
const password = process.env.NEXT_VISUAL_PASSWORD;
if (!password) throw Error('Set NEXT_VISUAL_PASSWORD to the isolated synthetic-site password');
fs.mkdirSync(out, {recursive:true});
const routes = {
  Selling: ['Customer','Opportunity','Quotation','Sales Order','Delivery Note','Sales Invoice','Payment Entry'],
  Buying: ['Supplier','Material Request','Request for Quotation','Supplier Quotation','Purchase Order','Purchase Receipt','Purchase Invoice'],
  Stock: ['Item','Warehouse','Stock Entry','Stock Reconciliation'],
  Accounting: ['Account','Journal Entry','Bank Transaction','Payment Entry','Sales Invoice','Purchase Invoice'],
  Assets: ['Asset','Asset Maintenance','Asset Repair','Asset Depreciation Schedule'],
  Projects: ['Project','Task','Timesheet'],
  Manufacturing: ['BOM','Work Order','Job Card','Subcontracting Order','Subcontracting Receipt'],
  Quality: ['Quality Inspection','Quality Procedure','Quality Goal','Quality Review','Quality Action'],
  Support: ['Issue','Service Level Agreement'],
  CRM: ['Lead','Contact'],
  Settings: ['Company','User','Role','Workflow','Notification','Print Format','Letter Head'],
  POS: ['POS Profile','POS Invoice','POS Opening Entry','POS Closing Entry']
};
const errors = [];
const results = [];
const safeName = s => s.replace(/[^a-zA-Z0-9-]/g,'-');
async function check(page, name, action) {
  const time = Date.now();
  const errorStart = errors.length;
  try {
    await action();
    assert.equal(errors.length,errorStart,'Browser page errors during action');
    results.push({name,status:'PASS',ms:Date.now()-time});
  } catch(e) {
    results.push({name,status:'FAIL',ms:Date.now()-time,error:String(e)});
    await page.screenshot({path:path.join(out,safeName(name)+'-error.png'),fullPage:false}).catch(()=>{});
  }
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,errors},null,2));
}
async function routeList(page,dt) {
  await page.evaluate(type=>frappe.set_route('List',type),dt);
  await page.waitForFunction(type=>frappe.get_route()[0]==='List' &&
    frappe.get_route()[1]===type && window.cur_list?.doctype===type &&
    window.cur_list?.page?.main?.is(':visible'),dt,{timeout:40000});
  await page.locator('.page-container:visible .page-head:visible').last().waitFor({timeout:10000});
  assert.equal(await page.locator('.sumou-native-flow:visible').count()<=1,true,'Duplicate workflow navigation');
}
async function login(page){
  await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
  await page.locator('#login_email').fill('Administrator');
  await page.locator('#login_password').fill(password);
  await page.screenshot({path:path.join(out,'login.png')});
  await page.locator('.form-login button[type=submit], .form-login .btn-login').first().click();
  await page.waitForFunction(()=>window.frappe?.boot?.user?.name==='Administrator',{},{timeout:60000});
  await page.locator('body.sumou-native-desk').waitFor({timeout:30000});
  // A native response verifies the isolated synthetic fixture; do not test live sites.
  const company=await page.evaluate(async()=> (await frappe.call('frappe.client.get_list',{
    doctype:'Company',fields:['name'],limit_page_length:20})).message.map(x=>x.name));
  assert.deepEqual(company,['NEXT Visual Test Company']);
}
(async()=>{
  const browser=await chromium.launch({headless:true, ...(process.env.NEXT_VISUAL_CHROME ? {executablePath:process.env.NEXT_VISUAL_CHROME} : {})});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  page.on('pageerror',e=>errors.push(String(e)));
  try {
    await login(page);
    await page.screenshot({path:path.join(out,'desk-en.png')});
    for(const [section,types] of Object.entries(routes)) for(const dt of types) {
      await check(page,'en-'+section+'-'+dt,async()=>{
        await routeList(page,dt);
        if(types[0]===dt) await page.screenshot({path:path.join(out,safeName('en-'+section)+'.png')});
      });
    }
    // Verify the real native list filter added by NEXT navigation (not a fake link).
    await check(page,'native-flow-quotation-to-sales-order',async()=>{
      await routeList(page,'Quotation');
      const button=page.locator('.sumou-native-flow:visible button').filter({hasText:'Sales Order'});
      await button.click();
      await page.waitForFunction(()=>frappe.get_route()[1]==='Sales Order'&&window.cur_list?.doctype==='Sales Order');
      assert.equal(await page.locator('.sumou-native-flow:visible').count(),1);
    });
    // Native form create navigation tests; no submit or fiscal assertion claimed here.
    for(const dt of ['Quotation','Purchase Order','Sales Invoice','Purchase Invoice','Stock Entry','Journal Entry','Payment Entry','Project','Task','POS Profile']) {
      await check(page,'native-new-form-'+dt,async()=>{
        await routeList(page,dt);
        const button=page.locator('.page-container:visible .primary-action:visible').last();
        await button.click();
        await page.waitForFunction(type=>frappe.get_route()[0]==='Form'&&window.cur_frm?.doctype===type&&window.cur_frm?.doc?.__islocal,dt,{timeout:30000});
        await page.screenshot({path:path.join(out,safeName('form-'+dt)+'.png')});
      });
    }
    await check(page,'native-language-change-arabic',async()=>{
      await page.evaluate(()=>frappe.call('frappe.client.set_value',{doctype:'User',name:'Administrator',fieldname:'language',value:'ar'}));
      await page.reload({waitUntil:'domcontentloaded'});
      await page.locator('body.sumou-native-desk').waitFor({timeout:40000});
      await page.waitForFunction(()=>document.documentElement.lang.startsWith('ar')||document.documentElement.dir==='rtl'||document.body.dir==='rtl',{},{timeout:30000});
    });
    for(const [section,types] of Object.entries(routes)) {
      await check(page,'ar-desktop-'+section,async()=>{
        await routeList(page,types[0]);
        await page.screenshot({path:path.join(out,safeName('ar-'+section)+'.png')});
      });
    }
    await page.setViewportSize({width:390,height:844});
    for(const [section,types] of Object.entries(routes)) {
      await check(page,'ar-mobile-'+section,async()=>{
        await routeList(page,types[0]);
        await page.screenshot({path:path.join(out,safeName('mobile-'+section)+'.png')});
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
        assert.ok(overflow<=3,'Page horizontally overflows mobile viewport: '+overflow);
      });
    }
  } catch(e){results.push({name:'setup',status:'FAIL',error:String(e)});}
  finally {
    fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,errors},null,2));
    await browser.close();
  }
  console.log(JSON.stringify({passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,errors:errors.length}));
  if(results.some(r=>r.status==='FAIL')||errors.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
