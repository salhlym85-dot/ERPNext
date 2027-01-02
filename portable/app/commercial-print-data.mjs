import {LETTERHEAD_LIMITS,rasterDimensions} from './web/letterhead-style.mjs';
import {ROLE_POLICY,acceptsDocumentTerms,documentTerms,linkedInvoiceTerms,quotationDefaults,blankPrintDetails} from './web/commercial-roles.mjs';
// Tenant-owned print identity and actual commercial terms. No credentials,
// externally loaded logos, copied sample company data, or invented terms.
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const plain=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)&&v===v.trim();
const date=v=>v===''||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export const PRINT_PROFILE_FIELDS=Object.freeze({nameAr:120,nameEn:120,commercialId:64,address:300,phone:40,email:160,website:160,contactName:120,contactTitle:100,contactPhone:40,contactEmail:160,footer:300});
export const PRINT_TERM_FIELDS=Object.freeze({attention:120,reference:100,intro:600,paymentTerms:600,deliveryTerms:600,conditions:2500});
export const emptyPrintDetails=blankPrintDetails;
export const emptyPrintProfile=()=>({...Object.fromEntries(Object.keys(PRINT_PROFILE_FIELDS).map(k=>[k,''])),logoData:'',accent:'#825133',quoteValidityDays:0,quotation:emptyPrintDetails(),salesOrder:emptyPrintDetails(),purchaseOrder:emptyPrintDetails(),invoice:emptyPrintDetails()});
export function validatePrintDetails(v,issuedDate=null,kind=null){
 ok(exact(v,['validUntil',...Object.keys(PRINT_TERM_FIELDS),...(v&&Object.hasOwn(v,'paymentDays')?['paymentDays']:[]),...(v&&Object.hasOwn(v,'rolePolicy')?['rolePolicy']:[]),...['invoiceAddress','deliveryAddress'].filter(k=>v&&Object.hasOwn(v,k))])&&date(v.validUntil)&&Object.entries(PRINT_TERM_FIELDS).every(([k,n])=>plain(v[k],n)),'Invalid commercial print details');
 for(const k of ['invoiceAddress','deliveryAddress'])if(Object.hasOwn(v,k))ok(v.rolePolicy===ROLE_POLICY&&plain(v[k],500)&&kind&&['Quotation','Sales Order','Sales Invoice'].includes(kind),'Invalid commercial address');
 if(Object.hasOwn(v,'rolePolicy'))ok(v.rolePolicy===ROLE_POLICY&&(!kind||acceptsDocumentTerms(kind,v)),'Commercial terms do not match the document role');
 if(Object.hasOwn(v,'paymentDays'))ok(v.paymentDays===null||Number.isSafeInteger(v.paymentDays)&&v.paymentDays>=0&&v.paymentDays<=3650,'Invalid payment days');
 if(issuedDate&&v.validUntil)ok(v.validUntil>=issuedDate,'Quotation validity precedes document date');
 return v;
}
const optionalPrintFields={bankName:120,bankAccountName:160,bankAccountNumber:40,iban:34,invoiceNoteAr:800,invoiceNoteEn:800,paperSize:8};
export function validatePrintProfile(v){
 const extra=Object.keys(optionalPrintFields).filter(k=>v&&Object.hasOwn(v,k));
 ok(extra.every(k=>plain(v[k],optionalPrintFields[k])),'Invalid print field');
 if(v?.paperSize)ok(['A4','Letter','Auto'].includes(v.paperSize),'Invalid print paper');
 if(v?.iban)ok(/^SA[0-9]{2}[A-Z0-9]{20}$/.test(v.iban)&&validIban(v.iban),'Invalid IBAN');

 ok(exact(v,[...extra,...Object.keys(PRINT_PROFILE_FIELDS),'logoData','accent','quoteValidityDays','quotation','salesOrder','purchaseOrder','invoice',...(v&&Object.hasOwn(v,'letterhead')?['letterhead']:[])])&&Object.entries(PRINT_PROFILE_FIELDS).every(([k,n])=>plain(v[k],n)),'Invalid company print profile');
 ok(/^#[0-9a-fA-F]{6}$/.test(v.accent)&&Number.isSafeInteger(v.quoteValidityDays)&&v.quoteValidityDays>=0&&v.quoteValidityDays<=366,'Invalid company print style or quotation validity');
 if(v.logoData){ok(typeof v.logoData==='string'&&v.logoData.length<=24000&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v.logoData),'Invalid printable company logo');const [meta,encoded]=v.logoData.split(',');let bytes;try{bytes=atob(encoded);}catch{throw Error('Invalid printable company logo');}ok(bytes.length>16&&(meta.includes('/png')?bytes.startsWith('\x89PNG\r\n\x1a\n'):bytes.startsWith('\xff\xd8\xff')&&bytes.endsWith('\xff\xd9')),'Invalid printable company logo');const d=rasterDimensions(bytes,meta.includes('/png'));ok(d&&d[0]>0&&d[0]<=512&&d[1]>0&&d[1]<=256,'Invalid printable company logo dimensions');}
 else ok(v.logoData==='','Invalid printable company logo');
 if(Object.hasOwn(v,'letterhead')){
  const l=v.letterhead;ok(exact(l,[...Object.keys(LETTERHEAD_LIMITS),'secondary','unifiedNumber'])&&/^#[0-9a-fA-F]{6}$/.test(l.secondary)&&typeof l.unifiedNumber==='string'&&/^(?:[0-9]{10})?$/.test(l.unifiedNumber),'Invalid company letterhead');
  for(const [k,limit] of Object.entries(LETTERHEAD_LIMITS)){
   const x=l[k];ok(typeof x==='string'&&x.length<=limit.max,'Invalid letterhead image size');
   if(!x)continue;ok(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(x),'Invalid letterhead image');
   const [meta,encoded]=x.split(',');let bytes;try{bytes=atob(encoded);}catch{throw Error('Invalid letterhead image');}
   const png=meta.includes('/png');ok(bytes.length>32&&(png?bytes.startsWith('\x89PNG\r\n\x1a\n'):bytes.startsWith('\xff\xd8\xff')&&bytes.endsWith('\xff\xd9')),'Invalid letterhead image');
   const dims=rasterDimensions(bytes,png);ok(dims&&dims[0]>0&&dims[0]<=limit.width&&dims[1]>0&&dims[1]<=limit.height,'Invalid letterhead image dimensions');
  }
 }

 for(const k of ['quotation','salesOrder','purchaseOrder','invoice']){validatePrintDetails(v[k]);ok(!v[k].rolePolicy,'Document role policy is not a default');ok(!v[k].validUntil,'Default terms must not carry a fixed expiry date');}
 return v;
}
export function commercialPrintDefaults(profile){return profile?{quoteValidityDays:profile.quoteValidityDays,quotation:quotationDefaults(profile.quotation),salesOrder:emptyPrintDetails(),purchaseOrder:emptyPrintDetails(),invoice:emptyPrintDetails()}:null;}
export function companyPrintProfile(db,tenant,created=null,beforeSeq=null){
 const row=beforeSeq===null?db.rows("SELECT input FROM z_setting WHERE tenant=? AND scope='company' AND subject='COMPANY'"+(created?' AND created<=?':'')+' ORDER BY revision DESC LIMIT 1',tenant,...(created?[created]:[]))[0]:
 db.rows("SELECT s.input FROM z_setting s JOIN w_audit e ON e.tenant=s.tenant AND e.action='settings.save' AND e.entity=s.id WHERE s.tenant=? AND s.scope='company' AND s.subject='COMPANY' AND e.seq<? ORDER BY s.revision DESC LIMIT 1",tenant,beforeSeq)[0];
 const value=row&&JSON.parse(row.input).value.printing;
 return value?validatePrintProfile(value):null;
}
const asOfContact=(db,tenant,party,created,beforeSeq)=>{
 if(!party?.code||!['Customer','Supplier'].includes(party.kind))return null;
 const r=beforeSeq===null?db.rows('SELECT fields FROM w_party_profile WHERE tenant=? AND code=? AND kind=? AND created<=? ORDER BY revision DESC LIMIT 1',tenant,party.code,party.kind,created)[0]:
 db.rows("SELECT p.fields FROM w_party_profile p JOIN w_audit e ON e.tenant=p.tenant AND e.action='party.profile' AND e.entity=p.kind||':'||p.code||':'||p.revision WHERE p.tenant=? AND p.code=? AND p.kind=? AND e.seq<? ORDER BY p.revision DESC LIMIT 1",tenant,party.code,party.kind,beforeSeq)[0];
 return r?JSON.parse(r.fields):null;
};
export function commercialPrintData(db,tenant,{id,kind,company,party,created,command,sourceOrder=null,revisionSeq=null}){
 // Use the identity revisions existing when the source was saved, never
 // silently replace old party data with a contact record edited in future.
 const seq=revisionSeq??db.rows('SELECT MIN(seq) n FROM w_audit WHERE tenant=? AND entity=?',tenant,id)[0]?.n??null;const profile=companyPrintProfile(db,tenant,created,seq),p=asOfContact(db,tenant,party,created,seq);
 let details=command?.printDetails??null,source=null,sourceIsQuote=false,activity=command?.activity??null;
 if(sourceOrder){let v=JSON.parse(sourceOrder.request_json);activity??=v.activity??null;if(!v.printDetails&&sourceOrder.original){const quote=db.rows('SELECT request_json FROM w_trade WHERE tenant=? AND id=?',tenant,sourceOrder.original)[0];if(quote){v=JSON.parse(quote.request_json);sourceIsQuote=true;}}source=v.printDetails??null;}
 // A marked document has a role-specific print contract. Unmarked history
 // is rendered by the earlier rules and remains recoverable without edits.
 if(details?.rolePolicy===ROLE_POLICY){validatePrintDetails(details,null,kind);if(sourceOrder&&kind==='Sales Invoice')details=linkedInvoiceTerms(kind,sourceIsQuote?documentTerms('Sales Order',source??{},{fromQuotation:true}):source??{},details);}
 else if(!details&&source?.rolePolicy===ROLE_POLICY){if(kind==='Sales Invoice'||kind==='Purchase Invoice')details=linkedInvoiceTerms(kind,sourceIsQuote?documentTerms('Sales Order',source,{fromQuotation:true}):source);else if(kind==='Sales Order')details=documentTerms(kind,source,{fromQuotation:true});}
 else if(!details&&source)details={...source,validUntil:'',intro:''};
 return {profile:profile??emptyPrintProfile(),seller:{legalName:company.legal_name,vat:company.vat,city:company.city},buyer:{name:party.name,vat:party.vat,city:party.city,kind:party.kind,profile:p??null},
  details:details?validatePrintDetails(details,null,details.rolePolicy===ROLE_POLICY?kind:null):emptyPrintDetails(),documentKind:kind,...(activity?{activity}:{})};
}

function validIban(iban){
 let remainder=0;
 for(const c of iban.slice(4)+iban.slice(0,4)){
  const v=parseInt(c,36);
  remainder=(remainder*(v>9?100:10)+v)%97;
 }
 return remainder===1;
}
