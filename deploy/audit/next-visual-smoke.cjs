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
    if(await page.locator('.modal.show').count()) await page.keyboard.press('Escape').catch(()=>{});
  }
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,errors},null,2));
}
async function routeList(page,dt) {
  const tree=['Account','Warehouse'].includes(dt);
  await page.evaluate(({type,tree})=>frappe.set_route(tree?'Tree':'List',type),{type:dt,tree});
  if(tree){
    await page.waitForFunction(type=>frappe.get_route()[0]==='Tree'&&frappe.get_route()[1]===type&&
      frappe.views.trees?.[type]?.tree&&frappe.views.trees[type].page?.main?.is(':visible'),dt,{timeout:40000});
  }else{
    await page.waitForFunction(type=>frappe.get_route()[0]==='List' &&
      frappe.get_route()[1]===type && window.cur_list?.doctype===type &&
      window.cur_list?.page?.main?.is(':visible'),dt,{timeout:40000});
  }
  await page.waitForFunction(()=>!frappe.request?.ajax_count,{},{timeout:15000});
  const fixture={'Customer':'NEXT Visual Test Customer','Supplier':'NEXT Visual Test Supplier','Item':'NEXT-VISUAL-SERVICE'};
  if(fixture[dt]) {const label=dt==='Item'&&page.viewportSize()?.width<576?'NEXT Visual Test Service':fixture[dt];await page.getByText(label,{exact:true}).filter({visible:true}).first().waitFor({timeout:15000});}
  await page.locator('.page-container:visible .page-head:visible').last().waitFor({timeout:10000});
  assert.equal(await page.locator('.sumou-native-flow:visible').count()<=1,true,'Duplicate workflow navigation');
}
async function login(page){
  await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
  // Verify the actual native rendered login template before entering credentials.
  await page.locator('body.next-login-split .next-login-brand-panel').waitFor({timeout:20000});
  const presentation=await page.evaluate(()=>({
    brandCount:document.querySelectorAll('.next-login-brand-panel').length,
    nativeForm:!!document.querySelector('.for-login .form-login #login_email')&&!!document.querySelector('.for-login .form-login #login_password'),
    horizontalOverflow:document.documentElement.scrollWidth-innerWidth,
    split:getComputedStyle(document.querySelector('.page-content-wrapper'),'::before').clipPath,
    frosted:getComputedStyle(document.querySelector('.for-login .page-card')).backdropFilter,
  }));
  if(presentation.brandCount!==1||!presentation.nativeForm||presentation.horizontalOverflow>3||!presentation.split.includes('polygon')||presentation.frosted==='none')throw Error('NEXT login presentation verification failed: '+JSON.stringify(presentation));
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
    await check(page,'native-module-launcher',async()=>{
      await page.locator('.next-module-launcher:visible').waitFor({timeout:20000});
      const got=await page.locator('.next-module-tile:visible').evaluateAll(els=>els.map(e=>e.dataset.nextShell).sort());
      const expected=await page.evaluate(()=>Object.entries(frappe.boot.module_sidebars).filter(([shell,m])=>
        ['erpnext','hrms'].includes(m.app)&&m.items?.length&&frappe.app.sidebar.module_landing_route(shell)).map(([shell])=>shell).sort());
      assert.deepEqual(got,expected);
      assert.ok(got.length>5,'Expected real business modules');
      const rail=await page.locator('.next-home-rail [data-next-rail-shell]:visible').evaluateAll(els=>els.map(e=>e.dataset.nextRailShell).sort());
      assert.deepEqual(rail,expected);
      await page.waitForFunction(()=>[...document.querySelectorAll('.next-module-icon img')].every(i=>i.complete&&i.naturalWidth>0),{},{timeout:15000});
      const layout=await page.evaluate(()=>({
        nav:document.querySelector('.next-reference-navbar').getBoundingClientRect().height,
        rail:document.querySelector('.next-home-rail').getBoundingClientRect().width,
        columns:getComputedStyle(document.querySelector('.next-module-grid')).gridTemplateColumns.split(' ').length,
        icons:document.querySelectorAll('.next-module-icon img').length,
        overflow:document.documentElement.scrollWidth-innerWidth,
        logo:document.querySelector('.next-reference-navbar #brand-logo').getAttribute('src')
      }));
      assert.equal(Math.round(layout.nav),70);assert.equal(Math.round(layout.rail),230);assert.equal(layout.columns,4);assert.ok(layout.icons>=5);assert.ok(layout.overflow<=2);assert.match(layout.logo,/next-mark\.svg$/);
      await page.locator('#search-widget-button:visible').click();await page.keyboard.press('Escape');
      await page.screenshot({path:path.join(out,'reference-home-en.png')});
      const first=page.locator('.next-module-tile:visible').first();
      const shell=await first.getAttribute('data-next-shell');
      await first.click();
      await page.waitForFunction(s=>frappe.app.sidebar.current_module===s&&!['','desktop'].includes(String(frappe.get_route()[0]).toLowerCase()),shell,{timeout:20000});
      await page.evaluate(()=>frappe.set_route(''));
      await page.locator('.next-module-launcher:visible').waitFor({timeout:20000});
    });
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

    await check(page,'internal-context-toolbar',async()=>{
      await routeList(page,'Customer');
      const toolbar=page.locator('.next-context-band:visible');
      await toolbar.waitFor({timeout:15000});
      assert.equal(await toolbar.count(),1);
      const sizes=await page.evaluate(()=>({band:document.querySelector('.next-context-band').getBoundingClientRect().height,page:document.querySelector('.page-head:has(.next-context-band)').getBoundingClientRect().height,overflow:document.documentElement.scrollWidth-innerWidth}));
      assert.equal(Math.round(sizes.band),60);assert.ok(sizes.page>=116&&sizes.page<=119);assert.ok(sizes.overflow<=3);
      await toolbar.locator('.next-context-search').click();
      await page.locator('#navbar-search:visible').waitFor({timeout:5000});
      await page.keyboard.press('Escape');
      const bell=toolbar.locator('.next-context-icon');
      await bell.click();await page.locator('.sidebar-panel-notifications:visible').waitFor({timeout:5000});
      await bell.click();await page.locator('.sidebar-panel-notifications').waitFor({state:'hidden',timeout:5000});
      const avatar=toolbar.locator('.next-context-avatar');
      await avatar.click();await page.waitForFunction(()=>document.querySelector('.next-context-avatar')?.classList.contains('user-menu-active'),{},{timeout:5000});
      await page.keyboard.press('Escape');
      await routeList(page,'Item');
      assert.equal(await page.locator('.next-context-band:visible').count(),1);
      await page.screenshot({path:path.join(out,'internal-context-toolbar-en.png')});
    });
    // Native form create navigation tests; no submit or fiscal assertion claimed here.
    for(const dt of ['Quotation','Purchase Order','Sales Invoice','Purchase Invoice','Stock Entry','Journal Entry','Payment Entry','Project','Task','POS Profile']) {
      await check(page,'native-new-form-'+dt,async()=>{
        await routeList(page,dt);
        const button=page.locator('.page-container:visible .primary-action:visible').last();
        await button.click();
        // Some native modules open a valid Quick Entry dialog first.
        await page.waitForFunction(type=>(frappe.get_route()[0]==='Form'&&window.cur_frm?.doctype===type&&window.cur_frm?.doc?.__islocal)||
          [...document.querySelectorAll('.modal.show')].some(el=>el.querySelector('.modal-title')?.textContent.includes(type)),dt,{timeout:30000});
        const full=page.locator('.modal.show').getByText('Edit Full Form',{exact:true});
        if(await full.isVisible()) await full.click();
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
    await check(page,'reference-home-arabic',async()=>{
      await page.evaluate(()=>frappe.set_route(''));
      await page.locator('.next-module-launcher:visible').waitFor({timeout:20000});
      await page.locator('.next-home-pagehead h1').getByText('مساحة العمل',{exact:true}).waitFor({timeout:10000});
      assert.ok(await page.locator('.next-home-rail:visible').isVisible());
      await page.waitForFunction(()=>[...document.querySelectorAll('.next-module-icon img')].every(i=>i.complete&&i.naturalWidth>0));
      await page.screenshot({path:path.join(out,'reference-home-ar.png')});
    });
    for(const [section,types] of Object.entries(routes)) {
      await check(page,'ar-desktop-'+section,async()=>{
        await routeList(page,types[0]);
        await page.screenshot({path:path.join(out,safeName('ar-'+section)+'.png')});
      });
    }
    await page.setViewportSize({width:390,height:844});
    await check(page,'reference-home-mobile',async()=>{
      await page.evaluate(()=>frappe.set_route(''));
      await page.locator('.next-module-launcher:visible').waitFor({timeout:20000});
      const dimensions=await page.evaluate(()=>({columns:getComputedStyle(document.querySelector('.next-module-grid')).gridTemplateColumns.split(' ').length,rail:getComputedStyle(document.querySelector('.next-home-rail')).display,width:document.documentElement.scrollWidth,viewport:innerWidth,nav:document.querySelector('.next-reference-navbar').getBoundingClientRect().height}));
      assert.equal(dimensions.columns,2);assert.equal(dimensions.rail,'none');assert.ok(dimensions.width<=dimensions.viewport+2);assert.equal(Math.round(dimensions.nav),64);
      await page.screenshot({path:path.join(out,'reference-home-mobile.png')});
    });
    for(const [section,types] of Object.entries(routes)) {
      await check(page,'ar-mobile-'+section,async()=>{
        await routeList(page,types[0]);
        await page.screenshot({path:path.join(out,safeName('mobile-'+section)+'.png')});
        assert.equal(await page.locator('.next-context-band:visible').count(),0);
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
