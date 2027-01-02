# Commercial sales and POS boundary

Commercial sales (quotations, orders, service progress, delivery, posted
invoices, independent value adjustments, cash receipt and credit settlement)
are a distinct workflow. Actual POS invoices are identified only from
the immutable POS source links, not their numbering or a caller-supplied
channel. The POS transaction, fiscal posting, stock and payment engines
remain shared. POS-only subscriptions use the POS receipt and operational
routes; generic commercial invoice routes are not a replacement.

## Financial price notes
The note references an immutable original invoice and original tax policy.
The note amounts are tax-exclusive integer halalas, positive magnitudes
on input, signed on output. Sales credit reduces receivable, revenue and
output tax; sales debit increases them. The note has its own PLE source,
which can be allocated or refunded using the existing exact settlement
engine. There is no stock or COGS change. Amount caps account for previous
notes and actual returns; later physical returns cannot exceed adjusted
consideration or tax. No rounding difference may remain: a credit note takes
its proportion of the VAT still on the invoice, a return or cancellation its
cumulative share, and the document that closes the invoice takes exactly what
is left. In a tax-inclusive invoice the agreed price is fixed and a one-halala
difference belongs to the VAT. Documents whose share differs from their own
rounding carry `taxShare` evidence; archives posted before this rule restore
with their original amounts. Notes for service purchases
use AP, expense and input tax. Stocked purchase value adjustment is not
enabled because revaluation / sold-stock COGS attribution requires a
separate verified valuation contract and is not an ordinary expense.
Rental-origin commercial adjustments allocate their revenue delta to the
original project's existing analytical GL if linked. A POS invoice can only
be corrected through the dedicated POS workflow.

## Contract progress and delivery
Service portions of sales orders, including mixed material/service orders, permit multiple milestone invoices based on the
exact remaining original net consideration by line. Price/quantity already
contained in the order are not re-priced by the user. Each milestone has
an explicit reference, unique immutable linked invoice and separate
statutory-style VAT calculation; quotations/orders are not fiscal invoices.
Progress invoices do not post physical stock, and their financial price
notes do not fabricate a reopening of the original milestone. Full direct
order conversion is blocked after progress billing starts. The posted
progress ledger is append-only and is included in archive schema v37.
Physical stock deliveries, reservations, delivered-quantity billing,
financial cancellation, and actual physical return use the existing
whole-unit FIFO and fulfillment engines; they affect inventory only at
the physical step, not the separate bill. Separate physical fulfillment
currently supports whole-unit stock orders. Sales delivery billing includes discounted and tax-inclusive source orders via an exact allocated net consideration witness, giving each bill its cumulative share of the order VAT so that all bills together equal the order exactly, preserving the remaining contractual value after cancellation and replacement, and keeping stock movement separate. Purchase stock receipt valuation remains on its original bounded contract. Mixed material/service orders combine this physical workflow with independently bounded service milestones. Contract amendments beyond price adjustment, cancellation or explicit new order require separate workflow. Archive v39 identifies discounted/inclusive partial sales fulfillment. The printed average net unit rate is labeled rounded; line net amounts are authoritative.

## Evidence and security
Unit proofs in service-progress.test.mjs and price-adjustment-note.test.mjs
exercise actual SQLite transactions, source caps, idempotency, balanced GL,
PLE, branch/tenant scope, archive tamper rejection and restore. The
check-sales.mjs and sales-browser.py Workerd/browser proof covers the actual
commercial sales list, POS isolation, concurrent notes, settlements,
progress billing and physical delivery, real printing and mobile layout.
All document rendering is internal until electronic tax invoice/note
generation and the applicable official ZATCA validation/clearance
requirements have independently been verified. An A4 document is not
PDF/A-3 or an approved fiscal note.

Official source: ZATCA Electronic Invoice XML Implementation Standard
v1.2, section 5.2 (May 2023), original invoice relationship and note type
requirements:
https://zatca.gov.sa/ar/E-Invoicing/SystemsDevelopers/Documents/20230519_ZATCA_Electronic_Invoice_XML_Implementation_Standard_%20vTrack.pdf
ZATCA E-Invoicing Implementation Resolution (May 2023), p35 note reference
and reason:
https://www.zatca.gov.sa/en/E-Invoicing/Introduction/LawsAndRegulations/Documents/20230519_E-Invoicing%20Implementation%20Resolution%20English.pdf
