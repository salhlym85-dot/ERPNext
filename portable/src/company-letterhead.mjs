import {rasterDimensions} from '../app/web/letterhead-style.mjs';
// One A4/Letter sheet envelope, used by commercial, operational and report printers.
// Trusted server-generated HTML only. Original amounts, rows, warnings, dates,
// references and signatures are left unchanged. Legacy designs remain intact.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const color=(v,f)=>/^#[0-9a-f]{6}$/i.test(v??'')?v:f;
const image=v=>typeof v==='string'&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:'';
const marginImage=(data,w,h)=>'data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'mm" height="'+h+'mm" viewBox="0 0 '+w+' '+h+'"><image width="'+w+'" height="'+h+'" href="'+data+'" preserveAspectRatio="xMidYMid meet"/></svg>');
const tint=(v,white=.9)=>'#'+[1,3,5].map(i=>Math.round(parseInt(v.slice(i,i+2),16)*(1-white)+255*white).toString(16).padStart(2,'0')).join('');
export function applyCompanyLetterhead(html,profile,{taxIdentifiers=null,documentKind=''}={}){
 if(typeof html!=='string'||html.includes('data-next-a4-letterhead')||!/@page\s*\{[^}]*\bsize\s*:\s*A4\b/i.test(html))return html;
 const l=profile?.letterhead??{},header=image(l?.headerData),footer=image(l?.footerData),mark=['Sales Invoice','Purchase Invoice','Quotation'].includes(documentKind)?image(l.watermarkData||profile?.logoData):'';

 // Some original report generators return HTML without explicit head/body
 // tags. Normalize only their known generated document boundary.
 if(!/<body(?:\s[^>]*)?>/i.test(html)){
  const endStyle=html.lastIndexOf('</style>'),opening=/<html(?:\s[^>]*)?>/i.exec(html);
  if(!opening||endStyle<opening.index)return html;
  const after=endStyle+8;
  if(!/<head(?:\s[^>]*)?>/i.test(html))html=html.slice(0,opening.index+opening[0].length)+'<head>'+html.slice(opening.index+opening[0].length,after)+'</head><body>'+html.slice(after);
  else if(!/<\/head>/i.test(html))html=html.slice(0,after)+'</head><body>'+html.slice(after);
  else html=html.replace(/<\/head>/i,'</head><body>');
  html=html.replace(/<\/html>/i,'</body></html>');
 }
 if(!/<\/head>/i.test(html))return html;

 const accent=color(profile?.accent,'#825133'),secondary=color(l.secondary,accent),light=tint(accent,.91),line=tint(secondary,.66),landscape=/landscape/i.test([...html.matchAll(/@page\s*\{[^}]*?size\s*:\s*((?:A4|letter)[^;}]*)(?=;|})/gi)].at(-1)?.[1]??'');
 const paper=profile?.paperSize==='Letter'?'Letter':profile?.paperSize==='A4'?'A4':'';
 const orientation=landscape?'landscape':'portrait';
 const ids=taxIdentifiers?[
  ['السجل التجاري / CR',taxIdentifiers.commercialId],['الرقم الموحد / Unified No.',taxIdentifiers.unifiedNumber],['الرقم الضريبي / VAT',taxIdentifiers.vat]
 ].filter(x=>x[1]):[];
 // Margin boxes repeat outside the content rectangle. Use the narrower
 // physical width for automatic paper so neither A4 nor Letter can crop.
 const sheetWidth=(landscape?(paper==='A4'?297:279.4):(paper==='Letter'?215.9:210))-21;
 const imageHeight=(src,limit)=>{
  if(!src)return 0;
  try{
   const [width,height]=rasterDimensions(atob(src.split(',')[1]),src.startsWith('data:image/png'));
   return Math.min(limit,Math.ceil(sheetWidth*height/width));
  }catch{return limit;}
 };
 const headHeight=imageHeight(header,landscape?32:25),footHeight=imageHeight(footer,landscape?20:16);
 const hasHead=!!header||ids.length>0,idHeight=ids.length?7:0,top=header?headHeight+9:10,bottom=footer?footHeight+12:13;
 const logoMarkup=header?'<img class="next-sheet-header-image" src="'+esc(header)+'" alt="Company letterhead">':'';
 const idMarkup=ids.length?'<div class="next-sheet-tax-ids">'+ids.map(([label,v])=>'<span>'+esc(label)+' <b dir="ltr">'+esc(v)+'</b></span>').join('')+'</div>':'';
 const sheet='<div class="next-sheet-brand-header" aria-label="Company header">'+logoMarkup+idMarkup+'</div>'+(mark?'<img class="next-sheet-watermark" src="'+esc(mark)+'" alt="" aria-hidden="true">':'')+(footer?'<div class="next-sheet-brand-footer"><img src="'+esc(footer)+'" alt="Company footer"></div>':'');
 const css='<style data-next-a4-letterhead'+(footer?' data-next-printed-footer':'')+'>@page{size:'+paper+' '+orientation+';margin:'+top+'mm 10mm '+bottom+'mm;'+
 (header?'@top-center{content:url("'+marginImage(header,sheetWidth,headHeight)+'");vertical-align:middle;text-align:center;width:100%;line-height:0}':'')+
 (footer?'@bottom-center{content:url("'+marginImage(footer,sheetWidth,footHeight)+'") "\\A" /*next-sheet-reference*/ "صفحة ‎" counter(page) "‎ / ‎" counter(pages);text-align:center;white-space:pre;width:100%;vertical-align:top;padding-top:2mm;font:8pt Arial,sans-serif;line-height:1.8;direction:ltr;color:'+accent+'}':'')+'}'+
 'body{position:relative;isolation:isolate;print-color-adjust:exact;-webkit-print-color-adjust:exact}.next-sheet-brand-header,.next-sheet-brand-footer{display:block!important;width:100%;border:0!important;background:transparent!important;margin:0!important;padding:0!important;text-align:center;z-index:2}.next-sheet-header-image,.next-sheet-brand-footer img{display:block;width:100%;object-fit:contain;object-position:center;max-width:none;margin:0 auto}.next-sheet-header-image{height:'+headHeight+'mm}.next-sheet-brand-footer img{height:'+footHeight+'mm}.next-sheet-tax-ids{display:flex;flex-wrap:wrap;justify-content:center;gap:1mm 4mm;padding:1mm 0;font:8pt Arial,"Noto Sans Arabic",sans-serif;color:'+accent+';border-bottom:1px solid '+secondary+'}.next-sheet-tax-ids span{white-space:nowrap}.next-sheet-watermark{position:absolute;z-index:-1;top:50%;left:50%;transform:translate(-50%,-50%);width:53%;height:45%;object-fit:contain;opacity:.09;pointer-events:none}'+
 'h1,h2,h3,.company-name h1,.doc-name strong,.identity-heading strong,.next-report-letterhead strong{color:'+accent+'!important}header,.next-report-letterhead,.next-report-footer,.related-print-footer,.related-letterhead .identity-heading,.footer{border-color:'+secondary+'!important}table thead th,.repeat-banner,.totals th{background:'+light+'!important;color:'+accent+'!important;border-color:'+line+'!important}.grand th,.grand td{background:'+accent+'!important;color:white!important}.grand th span{color:white!important}.next-report-filters,.doc-meta,.party-box,.conditions,.signatures div,td,th{border-color:'+line+'!important}.doc-meta{background:'+light+'!important}'+
 (header?'.company-logo,.next-report-letterhead>img,.related-letterhead .identity-heading>img,.next-operational-identity>img{display:none!important}':'')+
 (footer?'.commercial-unit-items td,.commercial-unit-items th{padding:3px 4px!important}.commercial-unit-items .code{display:inline;margin-inline:4px}.footer-contact{font-size:7.5pt}.commercial-signoff{break-inside:avoid}':'')+
 '@media print{body{margin:0!important;padding:0!important;min-height:0!important;max-width:none!important;width:auto!important;zoom:1!important}.next-sheet-header-image,.next-sheet-brand-footer{display:none!important}.next-sheet-brand-header:empty{display:none!important}thead{display:table-header-group}tr{break-inside:avoid}table{max-width:100%}.next-sheet-brand-header{position:static!important;break-inside:avoid}.next-sheet-watermark{position:fixed;top:50%;left:50%;z-index:1;opacity:.065}}'+
 '@media screen{body{min-height:'+(landscape?'690':paper==='Letter'?'932':'1018')+'px!important;padding-top:'+(hasHead?'calc('+ (headHeight+idHeight+4)+'mm + 12px)':'21px')+'!important;padding-bottom:'+(footer?bottom+'mm':'21px')+'!important}.next-sheet-brand-header{position:absolute;top:6px;left:0;right:0;padding:0 4%!important}.next-sheet-brand-footer{position:absolute;bottom:10px;left:0;right:0;padding:0 4%!important}.next-sheet-watermark{position:absolute}}</style>';
 return html.replace(/<\/head>/i,()=>css+'</head>').replace(/<body(?:\s[^>]*)?>/i,m=>m+sheet);
}
