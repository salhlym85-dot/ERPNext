# Expanded native read parity — 31 Dec 2026

This is another Phase 3 read-only proof, not a posting implementation. Created five additional native invoices and one partial receipt in the **internal, isolated restored synthetic reference** (company NEXT Visual Test Company). Original V8 and original sites unchanged. No production, external calls, real invoice, or official ZATCA claim.

Native source actually posted and verified:
- service sale SAR 85,000 + 12,750 tax = 97,750;
- service purchase SAR 1,000 + 150 tax = 1,150;
- sale 1,000 less net discount 100 = 900, tax 135, total 1,035; actual receipt 300, outstanding 735;
- stock purchase 10 units × 50 = 500, tax 75, total 575;
- stock sale 3 × 100 = 300, tax 45, total 345, actual cost 150; closing 7 units worth 350.
- All seven invoices plus quotation and payment from the recovered reference produce 23 GL entries, 8 Payment Ledger entries, 2 stock movements. Native trial balance debit = credit SAR 102,505. Native General Ledger, gross trial balance, receivable/payable, Stock Ledger, Stock Balance reports independently executed and captured.

Portable read model compares all six reports, including true gross trial-balance columns (native default), native account/GL ordering, same-date receivable/payable ties compared by stable voucher ID because the native query does not prescribe a secondary ordering. It validates tax rows, total, linked party GL, payment allocation, stock movement continuity and inventory GL link; supports the bounded scenario only. No return/credit note, multiple allocation, foreign currency, tax recomputation, arbitrary opening balances, stock recalculation or actual portable invoice issuance is enabled by this proof.

- 15/15 additional Node tests PASS, including tamper rejection for tax, unbalanced GL, wrong payment allocation, stock continuity/direction, missing stock/payment, tenant isolation.
- Real local workerd HTTP `/financial-proof`: PASS 6 native reports, 8 document models, 23 GL, 8 PLE, 2 stock moves. Earlier `/read-proof` still PASS, Worker shut down. Not production-hosted CPU or compliance verification.
- Native seeding script and independent native report exporter included. Do not run seeding on original site; guard requires synthetic restored baseline and internal network.
