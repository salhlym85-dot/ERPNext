# Native multi-line stock and service posting

Actual isolated Frappe 16.65.0 (314dec450f578db4f4cd1987b152563648b32010),
ERPNext 16.63.0 (unchanged native sources), MariaDB 11.8.9, Redis 8.0.2,
Python 3.14.11. A clean synthetic Saudi SAR company was initialized through
the native setup wizard. The fixture generator
`tools/verify-native-multiline-posting.py` submits and reloads native Sales
and Purchase Invoices, reads GL, PLE and SLE, and rolls back. It requires a
dedicated isolated site `next-reference.local` with the one synthetic
company `NEXT Synthetic Reference`, no GL/SLE, muted emails, paused
scheduler and loopback DB. It cannot run against ordinary company data.

Captured 7 submitted documents: fractional service sales with discount,
tax-inclusive service purchase, mixed stock/service purchase with repeated
same item/warehouse plus separate warehouse, discounted mixed sale,
full stock depletion, restock and mixed-cost depletion. Native source
results in `test/native-multiline-posted-reference.json`: 28 GL, 7 PLE,
15 stock movements/queues. The same portable entry point calculates,
posts and seals all of these with exact line amounts, tax, GL, PLE,
ordered SLE and valuation rates. Native zero-closing queue `[[0, rate]]`
is stored as normalized empty queue plus exact retained previous valuation
ratio, with identical reconstructed native rate and zero value/quantity.

## Schema

v2 keys SLE and FIFO snapshots by immutable original document line index
(0..499). Sequence remains unique per tenant/item/warehouse. A versioned
transaction migrates v0/v1 legacy rows with line index 0, checks exact
historical snapshots and both directions of row equality, and replaces
seal/child triggers atomically. The v2 seal compares all GL/PLE/return/
SLE/FIFO snapshot fields and denies missing or tampered rows. The frozen
v1 SQL/data fixture was produced from the actual pre-migration commit
70ecf82, not from the new code. Actual local Workerd verified persisted
v0 → v1 → v2 migration and restart, including 8 legacy service documents.

## Proof

- Node `node --test portable/test/*.test.mjs`: 146 pass, zero fail or skip.
- `node check-native-fifo.mjs`: 2,000 movements in actual local Worker.
- `node check-posting-migration.mjs`: legacy + native posted multi-line
  parity; 100 concurrent same-document replays with unchanged 7 documents,
  28 GL, 7 PLE and 15 SLE; restart. Run from `test/workerd`, with the pinned
  legacy and v1 Git commits present.
- Node injected failure on second SLE, missing FIFO evidence, mutated
  SLE, insufficiency later in invoice, unauthorized warehouse and tenant
  isolation all leave preceding ledgers intact; partial receipt passes.

This is a bounded synthetic reference engine: one SAR tax policy, shared
income/expense/inventory account, whole-unit positive FIFO stock. Stock
purchase document discounts/inclusive pricing, zero-cost stock, fractional
stock, backdated revaluation, multi-line linked notes, other valuation
methods/GL dimensions, authorization UI and production use are not enabled
without their own native proof. Actual native and local Workerd results do
not establish live hosted Free quota or ZATCA compliance.
