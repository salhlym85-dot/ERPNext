# POS operational core (portable branch)

Terminal configuration is owner-controlled: an authorized warehouse, walk-in
customer, immutable list of named operators and cash/electronic account
mappings, explicit tax-inclusive pricing policy. Item prices are dated,
append-only revisions. A cashier may use only their assigned terminal and
their own open shift; the accounting supervisor can view all shifts and
perform documented refunds or supervisor closure. Price and payment account
selection are server-controlled; cashier input cannot inject a unit price.

Checkout calls the shared invoice and allocated-payment engines atomically,
so actual FIFO stock, balanced GL and settlement of the exact receivable
occur once. A cash amount tendered above the sale allocation becomes change,
not extra revenue or payment. Electronic tender must equal its allocation.
Payment totals must equal the authorized invoice total, or everything,
including sequence allocation, rolls back. Reserved source IDs and sealed
source/payment links prevent duplicate or orphan transactions.

A POS refund is supervisor-only, against an original POS sale from the same
terminal, on an open shift. The ordinary return and credit-refund engines
enforce cumulative original line quantities and remaining credit; the POS
layer additionally limits each refund method to its original tender less
previous refunds. Cash refunds cannot exceed accountable till cash.
The normal return/refund endpoints reject POS-linked documents to prevent
bypassing the shift record. A refund reverses the real stock and financial
effects using these shared posting engines, then pays the credit exactly once.

Opening/closing cash counts are physical observations, not fabricated GL
entries. Expected cash equals opening count plus booked cash tenders less
cash refunds. A variance or supervisor closure requires a reason. No automatic
cash difference journal is created. External transfers, disbursements or
float funding must be independently recorded/accounted for; this release
does not yet provide shift-linked paid-in/paid-out operations.

Archive v27 replays terminal, price, shift, checkout, refund and close events
chronologically, verifies source requests and their posting order, rebuilds
tender links, rejects orphan POS sources and supports prior v26 archives.
Receipts and refunds render as 80-mm internal records and the shift close as
A4. They intentionally say not a tax invoice: no production ZATCA, simplified
invoice reporting, or official certification is asserted.

Verified in Node and actual isolated Workerd/SQLite API: mixed SAR230 sale,
SAR20 change, SAR115 partial refund, FIFO and AR reconciliation, scoped
cashier, duplicate/rejected requests, 12 concurrent identical checkouts and
12 distinct competing checkouts for two remaining units, 12 identical refunds,
closure variance and no new GL, archive restore/tamper/restart. Real Chromium
PDF extraction verifies thermal size/amounts and A4 close.

Remaining before complete POS: persistent drafts/table service and kitchen
workflow, discounts and supervisor override policy, price list variants,
cash drawer movements, terminal policy revisions, credit/more complex
tenders and compliance. This stage is an operational engine, not a completed
user screen or production POS.
