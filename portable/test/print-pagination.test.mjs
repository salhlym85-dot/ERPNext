import test from 'node:test';import assert from 'node:assert/strict';
import {paginateA4Document} from '../src/print-pagination.mjs';
import {applyCommercialPrintIdentity} from '../src/reference-print-preview.mjs';
import {emptyPrintProfile} from '../app/commercial-print-data.mjs';
test('A4 page numbering preserves document content, paper margins, and safe source reference; thermal output remains byte identical',()=>{
 const body='<body><table><tr><td>85,000.00</td><td>12,750.00</td><td>97,750.00</td></tr></table></body>';
 const doc='<!doctype html><html><head><style>@page{size:A4 landscape;margin:12mm}</style></head>'+body+'</html>';
 const h=paginateA4Document(doc,'SI-2027-000001');
 assert.ok(h.includes(body));assert.ok(h.includes('@page{size:A4 landscape;margin:12mm}'));assert.match(h,/counter\(pages\)/);assert.match(h,/content:"SI-2027-000001"/);assert.equal(paginateA4Document(h,'SI-2027-000001'),h);
 assert.doesNotMatch(paginateA4Document(doc,'</style><script>alert(1)</script>'),/<script>/);
 for(const width of [58,80]){const thermal=doc.replace('A4 landscape',width+'mm 200mm');assert.equal(paginateA4Document(thermal,'POS-1'),thermal);}
 assert.equal(paginateA4Document(null),null);
});
test('commercial letterhead keeps escaped literal replacement markers and source amounts intact',()=>{
 const doc='<!doctype html><html><head></head><body><div>97,750.00</div></body></html>';
 const profile={...emptyPrintProfile(),nameAr:'شركة $& $1',footer:'تذييل $& $\x27'};
 const out=applyCommercialPrintIdentity(doc,{profile,seller:{legalName:'شركة',vat:'',city:''},buyer:{name:'طرف',vat:'',city:'',profile:{}}});
 assert.match(out,/شركة \$&amp; \$1/);assert.match(out,/تذييل \$&amp; \$&#39;/);assert.equal((out.match(/<body>/g)||[]).length,1);assert.ok(out.includes('<div>97,750.00</div>'));
});
