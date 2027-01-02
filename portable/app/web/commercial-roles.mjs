// Commercial roles are explicit: the same establishment sells to customers
// and requests purchases from vendors. Legacy stored field names remain only
// for document compatibility; labels/defaults are selected by actual type.
export const ROLE_POLICY='commercial-role-v1';
export const TERM_KEYS=['validUntil','attention','reference','intro','paymentTerms','deliveryTerms','conditions'];
export const blankPrintDetails=()=>Object.fromEntries(TERM_KEYS.map(k=>[k,'']));
export const DOCUMENT_TERMS=Object.freeze({
 Quotation:{validUntil:'صالح حتى',attention:'عناية / مسؤول التواصل لدى العميل',reference:'مرجع طلب عرض السعر',intro:'مقدمة العرض',paymentDays:'مدة السداد المقترحة (أيام)',paymentTerms:'شروط السداد المقترحة',deliveryTerms:'شروط ومدة التسليم',conditions:'شروط وأحكام العرض (كل شرط في سطر)',invoiceAddress:'عنوان الفوترة',deliveryAddress:'عنوان التسليم'},
 'Sales Order':{attention:'مسؤول التواصل لدى العميل',reference:'رقم أمر شراء العميل',paymentDays:'مدة السداد المتفق عليها (أيام)',paymentTerms:'شروط السداد المتفق عليها',deliveryTerms:'شروط التسليم المتفق عليها',conditions:'شروط البيع المتفق عليها (كل شرط في سطر)',invoiceAddress:'عنوان الفوترة',deliveryAddress:'عنوان التسليم'},
 'Sales Invoice':{attention:'مسؤول الفوترة لدى العميل',reference:'مرجع أمر شراء العميل',paymentDays:'مدة السداد المتفق عليها (أيام)',paymentTerms:'شروط السداد المتفق عليها',invoiceAddress:'عنوان الفوترة'},
 'Purchase Order':{attention:'عناية / مسؤول المبيعات لدى المورد',reference:'مرجع عرض المورد',intro:'ملاحظات طلب الشراء',deliveryTerms:'مكان وموعد التسليم المطلوب',paymentDays:'مدة السداد المتفق عليها مع المورد (أيام)',paymentTerms:'طريقة السداد المتفق عليها مع المورد'},
 'Purchase Invoice':{reference:'رقم فاتورة المورد',paymentDays:'مدة السداد حسب فاتورة المورد (أيام)',paymentTerms:'شروط السداد حسب فاتورة المورد'}
});
const QUOTE_DEFAULTS=['intro','paymentDays','paymentTerms','deliveryTerms','conditions'];
export function quotationDefaults(source={}){
 const d=blankPrintDetails();for(const k of QUOTE_DEFAULTS)if(Object.hasOwn(source,k))d[k]=source[k];return d;
}
export function documentTerms(kind,source={},options={}){
 const allowed=DOCUMENT_TERMS[kind]??{},d={...blankPrintDetails(),rolePolicy:ROLE_POLICY};
 for(const k of Object.keys(allowed))if(Object.hasOwn(source,k))d[k]=source[k];
 if(options.fromQuotation){d.reference='';d.intro='';d.validUntil='';}
 return d;
}
export function acceptsDocumentTerms(kind,value){
 if(value.rolePolicy!==ROLE_POLICY||!DOCUMENT_TERMS[kind])return false;
 const allowed=DOCUMENT_TERMS[kind];return ['invoiceAddress','deliveryAddress'].every(k=>!Object.hasOwn(value,k)||Object.hasOwn(allowed,k))&&TERM_KEYS.every(k=>Object.hasOwn(allowed,k)||value[k]==='')&&(!Object.hasOwn(value,'paymentDays')||Object.hasOwn(allowed,'paymentDays'));
}
export function linkedInvoiceTerms(kind,source={},recorded={}){
 // Purchase invoice details are transcribed from the supplier, never inherited
 // from the buyer's purchase-order request. Sales terms come from the agreed order.
 if(kind==='Purchase Invoice')return documentTerms(kind,recorded);
 const d=documentTerms('Sales Invoice',source);if(recorded.attention)d.attention=recorded.attention;if(recorded.reference)d.reference=recorded.reference;return d;
}
export function rolePrintLabels(kind){
 if(kind==='Purchase Order')return {company:'المنشأة طالبة الشراء / Buyer',party:'المورد / Supplier',reference:'مرجع عرض المورد / Supplier quotation ref.',attention:'عناية المورد / Supplier contact',days:'مدة السداد المتفق عليها / Agreed payment period',payment:'طريقة السداد المتفق عليها / Agreed payment terms',delivery:'مكان وموعد التسليم المطلوب / Requested delivery',conditions:'تعليمات طلب الشراء / Purchase instructions'};
 if(kind==='Purchase Invoice')return {company:'المنشأة المشترية / Buyer',party:'المورد / Supplier',reference:'رقم فاتورة المورد / Supplier invoice no.',days:'مدة السداد حسب فاتورة المورد / Supplier payment period',payment:'شروط السداد حسب فاتورة المورد / Supplier payment terms',record:'سجل داخلي لفاتورة المورد / INTERNAL SUPPLIER INVOICE RECORD'};
 const q=kind==='Quotation';return {company:'المنشأة المورّدة / Seller',party:'العميل / Customer',reference:q?'مرجع طلب عرض السعر / RFQ reference':'مرجع أمر شراء العميل / Customer PO',attention:'عناية / Customer contact',days:q?'مدة السداد المقترحة / Proposed payment period':'مدة السداد المتفق عليها / Agreed payment period',payment:q?'شروط السداد المقترحة / Proposed payment terms':'شروط السداد المتفق عليها / Agreed payment terms',delivery:q?'شروط التسليم / Delivery terms':'التسليم المتفق عليه / Agreed delivery',conditions:q?'شروط وأحكام العرض / Quotation terms':'شروط البيع المتفق عليها / Agreed sales terms'};
}
