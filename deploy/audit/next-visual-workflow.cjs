/* Native-browser transaction tests on the synthetic NEXT visual site.
 * Use only after the route/visual matrix has finished; not a production script.
 */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base='http://127.0.0.1:8082';
const out=path.resolve(process.env.NEXT_WORKFLOW_RESULTS||'next-workflow-results');
const password=process.env.NEXT_VISUAL_PASSWORD;
if(!password)throw Error('Synthetic password missing');
fs.mkdirSync(out,{recursive:true});
const company='NEXT Visual Test Company';
const customer='NEXT Visual Test Customer';
const supplier='NEXT Visual Test Supplier';
const item='NEXT-VISUAL-SERVICE';
const results=[];
let page, browser;
async function check(name,action){
 const start=Date.now();
 try{await action();results.push({name,status:'PASS',ms:Date.now()-start});}
 catch(e){results.push({name,status:'FAIL',error:String(e),ms:Date.now()-start});await page.screenshot({path:path.join(out,name+'-error.png')}).catch(()=>{});throw e;}
 finally{fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));}
}
async function newForm(dt){
 await page.evaluate(d=>frappe.set_route('List',d),dt);
 await page.waitForFunction(d=>frappe.get_route()[0]==='List'&&window.cur_list?.doctype===d&&cur_list.page?.main?.is(':visible'),dt,{timeout:40000});
 await page.locator('.page-container:visible .primary-action:visible').last().click();
 await page.waitForFunction(d=>window.cur_frm?.doctype===d&&cur_frm.doc?.__islocal,dt,{timeout:40000});
}
async function setFields(values){
 await page.evaluate(async v=>{await cur_frm.set_value(v);},values);
}
async function addItem(qty,rate){
 await page.evaluate(async ({item,qty,rate})=>{
   const row=(cur_frm.doc.items||[]).find(r=>!r.item_code&&!r.item_name)||cur_frm.add_child('items');
   await frappe.model.set_value(row.doctype,row.name,'item_code',item);
   await frappe.model.set_value(row.doctype,row.name,'qty',qty);
   await frappe.model.set_value(row.doctype,row.name,'rate',rate);
   cur_frm.refresh_field('items');
   cur_frm.cscript.calculate_taxes_and_totals();
 },{item,qty,rate});
 await page.waitForFunction(()=>!frappe.request.ajax_count,{},{timeout:20000});
}
async function save(){
 await page.locator('.page-container:visible .primary-action:visible').last().click();
 await page.waitForFunction(()=>cur_frm.doc&&!cur_frm.doc.__islocal&&!cur_frm.is_dirty(),{},{timeout:40000});
 return page.evaluate(()=>({doctype:cur_frm.doctype,name:cur_frm.doc.name,total:cur_frm.doc.grand_total,docstatus:cur_frm.doc.docstatus}));
}
async function submit(){
 await page.locator('.page-container:visible .primary-action:visible').last().click();
 const confirm=page.locator('.modal:visible').getByRole('button',{name:/^(Yes|نعم)$/});
 if(await confirm.waitFor({state:'visible',timeout:5000}).then(()=>true).catch(()=>false))await confirm.click();
 await page.waitForFunction(()=>cur_frm.doc.docstatus===1,{},{timeout:40000});
 return page.evaluate(()=>({doctype:cur_frm.doctype,name:cur_frm.doc.name,total:cur_frm.doc.grand_total,docstatus:cur_frm.doc.docstatus}));
}
async function nativeDoc(doctype,name){
 return page.evaluate(async ({doctype,name})=>(await frappe.call('frappe.client.get',{doctype,name})).message,{doctype,name});
}
(async()=>{
 browser=await chromium.launch({headless:true,...(process.env.NEXT_VISUAL_CHROME?{executablePath:process.env.NEXT_VISUAL_CHROME}:{})});
 page=await browser.newPage({viewport:{width:1440,height:1000}});
 const exceptions=[];
 page.on('pageerror',error=>exceptions.push(String(error)));
 try{
  await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
  await page.locator('#login_email').fill('Administrator');
  await page.locator('#login_password').fill(password);
  await page.locator('.form-login button[type=submit], .form-login .btn-login').first().click();
  await page.waitForFunction(()=>window.frappe?.boot?.user?.name==='Administrator',{},{timeout:60000});
  const companies=await page.evaluate(async()=> (await frappe.call('frappe.client.get_list',{doctype:'Company',fields:['name'],limit_page_length:20})).message.map(x=>x.name));
  assert.deepEqual(companies,[company]);
  // Use the actual native form controllers, native save/submit buttons, and server
  // readback. These are real document transactions, not mock posting responses.
  let quote, invoice, bill;
  await check('quotation-save-submit',async()=>{
    await newForm('Quotation');
    await setFields({company,quotation_to:'Customer',party_name:customer});
    await addItem(2,500);
    quote=await save();
    assert.equal(quote.total,1000);
    quote=await submit();
    const doc=await nativeDoc('Quotation',quote.name);
    assert.equal(doc.docstatus,1);assert.equal(doc.grand_total,1000);
    assert.equal(doc.items[0].qty,2);
    await page.screenshot({path:path.join(out,'quotation-submitted.png')});
  });

  await check('quotation-list-preview-open-history-print', async()=>{
    await page.evaluate(()=>frappe.set_route('List','Quotation'));
    await page.waitForFunction(()=>window.cur_list?.doctype==='Quotation'&&cur_list.page?.main?.is(':visible'),{},{timeout:30000});
    const checkbox=page.locator('.page-container:visible .list-row-checkbox').filter({visible:true});
    await page.waitForFunction(name=>[...document.querySelectorAll('.list-row-checkbox[data-name]')].some(x=>x.dataset.name===name&&x.getClientRects().length),quote.name);
    const target=page.locator('.page-container:visible .list-row-checkbox[data-name="'+quote.name+'"]');
    await target.check();
    const preview=page.locator('.next-record-preview:visible');
    await preview.click();
    const dialog=page.locator('.next-record-preview-dialog:visible');
    await dialog.locator('.next-preview-heading h3').waitFor({timeout:30000});
    assert.equal(await dialog.locator('.next-preview-heading h3').innerText(),quote.name);
    assert.match(await dialog.locator('.next-preview-grid').innerText(),/1[,.]?000/);
    assert.equal(await dialog.locator('.next-preview-items tbody tr').count(),1);
    await page.screenshot({path:path.join(out,'quotation-record-preview.png')});
    await dialog.locator('.next-preview-actions .btn-primary').click();
    await page.waitForFunction(name=>frappe.get_route()[0]==='Form'&&cur_frm?.doc?.name===name,quote.name,{timeout:30000});
    const linked=page.locator('[data-next-form-action=waypoints]:visible');
    await linked.click();
    await page.waitForFunction(()=>cur_frm.layout.tabs.some(t=>String(t.label||t.df?.label||'').toLowerCase()==='connections'&&t.is_active()),{},{timeout:20000});
    await page.screenshot({path:path.join(out,'quotation-linked.png')});
    await page.locator('[data-next-form-action=clock]:visible').click();
    await page.waitForFunction(()=>{const el=cur_frm.timeline.timeline_wrapper[0];const r=el.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0;});
    await page.screenshot({path:path.join(out,'quotation-history.png')});
    await page.locator('[data-next-form-action=printer]:visible').click();
    await page.waitForFunction(()=>String(frappe.get_route()[0]).toLowerCase()==='print',{},{timeout:30000});
    for(const format of ['Standard','Quotation Classic']){
      const params={doctype:'Quotation',name:quote.name,format,no_letterhead:1,...(format==='Quotation Classic'?{pdf_generator:'chrome',language:'ar'}:{})};
      const res=await page.request.get(base+'/api/method/frappe.utils.print_format.download_pdf',{params,timeout:90000});
      assert.equal(res.status(),200);
      const bytes=await res.body();
      assert.equal(bytes.subarray(0,4).toString(),'%PDF');
      assert.ok(bytes.length>10000);
      fs.writeFileSync(path.join(out,'quotation-'+format.replaceAll(' ','-')+'.pdf'),bytes);
    }
  });
  await check('sales-invoice-save-submit-ledger',async()=>{
    await newForm('Sales Invoice');
    await setFields({company,customer});
    await addItem(2,500);
    invoice=await save();assert.equal(invoice.total,1000);
    invoice=await submit();
    const doc=await nativeDoc('Sales Invoice',invoice.name);
    assert.equal(doc.docstatus,1);assert.equal(doc.grand_total,1000);
    const gl=await page.evaluate(async ({name})=>(await frappe.call('frappe.client.get_list',{doctype:'GL Entry',filters:{voucher_type:'Sales Invoice',voucher_no:name,is_cancelled:0},fields:['account','debit','credit'],limit_page_length:100})).message,invoice);
    assert.ok(gl.length>=2);assert.equal(gl.reduce((s,x)=>s+Math.round(x.debit*100)-Math.round(x.credit*100),0),0);
    assert.equal(gl.reduce((s,x)=>s+Math.round(x.debit*100),0),100000);
    await page.screenshot({path:path.join(out,'sales-invoice-submitted.png')});
  });
  await check('purchase-invoice-save-submit-ledger',async()=>{
    await newForm('Purchase Invoice');
    await setFields({company,supplier,bill_no:'NEXT-VISUAL-BILL-001'});
    await addItem(1,200);
    bill=await save();assert.equal(bill.total,200);
    bill=await submit();
    const doc=await nativeDoc('Purchase Invoice',bill.name);
    assert.equal(doc.docstatus,1);assert.equal(doc.grand_total,200);
    const gl=await page.evaluate(async ({name})=>(await frappe.call('frappe.client.get_list',{doctype:'GL Entry',filters:{voucher_type:'Purchase Invoice',voucher_no:name,is_cancelled:0},fields:['account','debit','credit'],limit_page_length:100})).message,bill);
    assert.ok(gl.length>=2);assert.equal(gl.reduce((s,x)=>s+Math.round(x.debit*100)-Math.round(x.credit*100),0),0);
    assert.equal(gl.reduce((s,x)=>s+Math.round(x.debit*100),0),20000);
    await page.screenshot({path:path.join(out,'purchase-invoice-submitted.png')});
  });
  assert.deepEqual(exceptions,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});