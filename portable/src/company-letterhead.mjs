// One A4 sheet envelope, used by commercial, operational and report printers.
// Trusted server-generated HTML only. Original amounts, rows, warnings, dates,
// references and signatures are left unchanged. Legacy designs remain intact.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const color=(v,f)=>/^#[0-9a-f]{6}$/i.test(v??'')?v:f;
const image=v=>typeof v==='string'&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:'';
// CSS generated image content prints even when the browser's "background
// graphics" preference is disabled. The SVG is entirely generated here, is
// inert, and embeds only a validated raster data URI; no markup from a user.
const marginImage=(data,w,h)=>'data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'mm" height="'+h+'mm" viewBox="0 0 '+w+' '+h+'"><image width="'+w+'" height="'+h+'" href="'+data+'" preserveAspectRatio="xMidYMid meet"/></svg>');
const tint=(v,white=.9)=>'#'+[1,3,5].map(i=>Math.round(parseInt(v.slice(i,i+2),16)*(1-white)+255*white).toString(16).padStart(2,'0')).join('');
export function applyCompanyLetterhead(html,profile,{taxIdentifiers=null}={}){
 if(typeof html!=='string'||html.includes('data-next-a4-letterhead')||!/@page\s*\{[^}]*\bsize\s*:\s*A4\b/i.test(html))return html;
 const l=profile?.letterhead,header=image(l?.headerData),footer=image(l?.footerData),mark=image(l?.watermarkData);
 if(!header&&!footer&&!mark)return html;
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

 const accent=color(profile.accent,'#825133'),secondary=color(l.secondary,accent),light=tint(accent,.91),line=tint(secondary,.66),landscape=/@page\s*\{[^}]*size\s*:\s*A4\s+landscape/i.test(html);
 const ids=taxIdentifiers?[
  ['السجل التجاري / CR',taxIdentifiers.commercialId],['الرقم الموحد / Unified No.',taxIdentifiers.unifiedNumber],['الرقم الضريبي / VAT',taxIdentifiers.vat]
 ].filter(x=>x[1]):[];
 const hasHead=!!header||ids.length>0,headHeight=header?22:0,idHeight=ids.length?7:0,top=header?31:11,bottom=footer?24:14;
 const logoMarkup=header?'<img class="next-sheet-header-image" src="'+esc(header)+'" alt="Company letterhead">':'';
 const idMarkup=ids.length?'<div class="next-sheet-tax-ids">'+ids.map(([label,v])=>'<span>'+esc(label)+' <b dir="ltr">'+esc(v)+'</b></span>').join('')+'</div>':'';
 const sheet='<div class="next-sheet-brand-header" aria-label="Company header">'+logoMarkup+idMarkup+'</div>'+(mark?'<img class="next-sheet-watermark" src="'+esc(mark)+'" alt="" aria-hidden="true">':'')+(footer?'<div class="next-sheet-brand-footer"><img src="'+esc(footer)+'" alt="Company footer"></div>':'');
 const sheetWidth=landscape?275:188;
 const css='<style data-next-a4-letterhead'+(footer?' data-next-printed-footer':'')+'>@page{size:A4 '+(landscape?'landscape':'portrait')+';margin:'+top+'mm 11mm '+bottom+'mm;'+(header?'@top-center{content:url("'+marginImage(header,sheetWidth,21)+'");width:100%;vertical-align:middle}':'')+'@bottom-center{vertical-align:top;color:'+accent+';'+(footer?'content:url("'+marginImage(footer,sheetWidth,13)+'") "\\A" /*next-sheet-reference*/ "صفحة " counter(page) " / " counter(pages);white-space:pre;width:100%;font:9px NextPageArabic,NextReportArabic,Segoe UI,Arial,sans-serif;line-height:1.3;padding-top:1mm':'')+'}@bottom-left{vertical-align:bottom;padding-bottom:2mm;color:'+accent+';white-space:nowrap}}'+
 'body{position:relative;isolation:isolate;print-color-adjust:exact;-webkit-print-color-adjust:exact}.next-sheet-brand-header,.next-sheet-brand-footer{display:block!important;width:100%;border:0!important;background:transparent!important;margin:0!important;padding:0!important;text-align:center;z-index:2}.next-sheet-header-image,.next-sheet-brand-footer img{display:block;width:100%;object-fit:contain;object-position:center;max-width:none;margin:0 auto}.next-sheet-header-image{height:21mm}.next-sheet-brand-footer img{height:13mm}.next-sheet-tax-ids{display:flex;flex-wrap:wrap;justify-content:center;gap:1mm 4mm;padding:1mm 0;font:8pt Arial,"Noto Sans Arabic",sans-serif;color:'+accent+';border-bottom:1px solid '+secondary+'}.next-sheet-tax-ids span{white-space:nowrap}.next-sheet-watermark{position:absolute;z-index:-1;top:50%;left:50%;transform:translate(-50%,-50%);width:53%;height:45%;object-fit:contain;opacity:.09;pointer-events:none}'+
 'h1,h2,h3,.company-name h1,.doc-name strong,.identity-heading strong,.next-report-letterhead strong{color:'+accent+'!important}header,.next-report-letterhead,.next-report-footer,.related-print-footer,.related-letterhead .identity-heading,.footer{border-color:'+secondary+'!important}table thead th,.repeat-banner,.totals th{background:'+light+'!important;color:'+accent+'!important;border-color:'+line+'!important}.grand th,.grand td{background:'+accent+'!important;color:white!important}.grand th span{color:white!important}.next-report-filters,.doc-meta,.party-box,.conditions,.signatures div,td,th{border-color:'+line+'!important}.doc-meta{background:'+light+'!important}'+
 (header?'.company-logo,.next-report-letterhead>img,.related-letterhead .identity-heading>img,.next-operational-identity>img{display:none!important}':'')+
 (footer?'.commercial-unit-items td,.commercial-unit-items th{padding:3px 4px!important}.commercial-unit-items .code{display:inline;margin-inline:4px}.footer-contact{font-size:7.5pt}.commercial-signoff{break-inside:avoid}':'')+
 '@media print{body{margin:0!important;padding:0!important;min-height:0!important;max-width:none!important;width:auto!important;zoom:1!important}.next-sheet-header-image,.next-sheet-brand-footer{display:none!important}.next-sheet-brand-header{position:static!important;break-inside:avoid}.next-sheet-watermark{position:fixed;top:50%;left:50%}}'+
 '@media screen{body{min-height:'+(landscape?'690':'1018')+'px!important;padding-top:'+(hasHead?'calc('+ (headHeight+idHeight+4)+'mm + 12px)':'21px')+'!important;padding-bottom:'+(footer?'24mm':'21px')+'!important}.next-sheet-brand-header{position:absolute;top:6px;left:0;right:0;padding:0 4%!important}.next-sheet-brand-footer{position:absolute;bottom:10px;left:0;right:0;padding:0 4%!important}.next-sheet-watermark{position:absolute}}</style>';
 return html.replace(/<\/head>/i,()=>css+'</head>').replace(/<body(?:\s[^>]*)?>/i,m=>m+sheet);
}
