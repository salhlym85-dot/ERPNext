const {chromium}=require('playwright');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const root=path.resolve(__dirname,'..');
 const {renderReferencePrintPreview}=await import(pathToFileURL(path.join(root,'src','reference-print-preview.mjs')));
 const docs=JSON.parse(fs.readFileSync(path.join(root,'test','native-print-data.json')));
 const output=process.env.NEXT_PRINT_OUT;
 assert.ok(output&&fs.existsSync(output));
 const auth={tenant:'reference-synthetic',capabilities:['print:preview']};
 const stress=structuredClone(docs[0]);
 stress.id='NEXT-SYNTHETIC-STRESS-80';
 stress.lines=Array.from({length:80},(_,i)=>({code:'NEXT-STRESS-'+String(i+1).padStart(3,'0'),name:'Synthetic row '+String(i+1).padStart(3,'0'),qty:'1',uom:'Nos',unitMinor:10000,amountMinor:10000,netMinor:10000}));
 stress.subtotalMinor=800000;stress.discountMinor=0;stress.netMinor=800000;stress.taxMinor=0;stress.totalMinor=800000;
 const browser=await chromium.launch({headless:true,executablePath:process.env.NEXT_VISUAL_CHROME});
 try{
  const context=await browser.newContext({offline:true,viewport:{width:794,height:1123}});
  const page=await context.newPage();
  let external=0;page.on('request',r=>{if(!r.url().startsWith('data:')&&!r.url().startsWith('about:'))external++;});
  for(const d of [...docs,stress]){
   await page.setContent(renderReferencePrintPreview(d,auth),{waitUntil:'load'});
   await page.emulateMedia({media:'print'});
   const width=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
   assert.ok(width.scroll<=width.viewport,'Horizontal overflow');
   const name=d.id.replace(/[^A-Za-z0-9_.-]/g,'_')+'.pdf';
   await page.pdf({path:path.join(output,name),printBackground:true,preferCSSPageSize:true});
  }
  assert.equal(external,0);
  fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify([...docs,stress].map(d=>({id:d.id,totalMinor:d.totalMinor,lines:d.lines.map(l=>l.code),file:d.id.replace(/[^A-Za-z0-9_.-]/g,'_')+'.pdf',stress:d.id===stress.id})),null,2));
  console.log('Actual browser PDF preview rendered: 8 native data cases + 80-line synthetic stress, no external requests.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
