# NEXT procurement accounting contract

The portable purchasing workspace uses the shared tenant-scoped accounting,
commercial, payment and FIFO engines. The original ERPNext tree is unchanged.

## Workflows

- Direct purchase invoice, including mixed stock and services, discounts and
  tax-inclusive pricing. Inventory receives the exact line net amount; the
  input VAT and accounts payable are separate.
- Purchase order, receipt, partial billing, explicit financial cancellation and
  separate physical return. Each material receipt owns an immutable quantity
  and exact monetary consideration. Bills use the oldest eligible source
  receipt, and cancellation releases the original billed source quantities and
  cost. The stock-received-not-billed account is cleared by the actual bill
  value. Service milestones use the original net amount and do not create
  stock. A no-charge material row may be completed by physical receipt without
  a fictitious payable; zero-total tax invoices are not fabricated.
- Supplier credit/debit notes for a **new commercial price correction**. A
  quantity return is a different operation. Price notes keep quantity and
  previously posted records unchanged. Stock cost corrections use actual
  receipt provenance; current inventory and cost already recognized receive
  their exact allocation. Transfers preserve provenance; physical returns
  follow source links; manufacturing transfers the component's weight to the
  finished goods. Full rebates can reduce inventory cost to zero without
  deleting physical quantities or inventing journal entries.
- Explicit payment allocation, credit settlement and supplier refund. No
  automatic netting and no double posting on uncertain retries.

## Precision and evidence

Rational FIFO layers store the original quantity/value and position using
integer minor units and BigInt arithmetic. The cumulative allocation preserves
the exact total across arbitrary split quantities. Old integer-valued layers
are preserved. Transfers use the actual outward value. Physical receipt cost
and invoice allocation evidence are sealed with the original source links.
Value-only stock adjustments have a quantity of zero, a nonzero value
difference, and an immutable new FIFO snapshot; the stock movement sequence
advances. Branch-scoped actors cannot post a global inventory cost adjustment.

The versioned posting migration copies and compares previous stock and FIFO
rows and restores dependent database triggers atomically. Archive version 42
recognizes value-only and zero-cost stock evidence; older archives remain
replayable. Recovery rebuilds the movement history and rejects mismatched
financial evidence rather than trusting imported balances.

Accounting basis reviewed: [IFRS IAS 2 Inventories](https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/)
and [SOCPA-endorsed IFRS for SMEs, section 13](https://socpa.org.sa/getattachment/Socpa/Professional-standards/International-Standards/Endorsed/Section-13.pdf.aspx?lang=ar-SA).
Inventory acquisition cost and subsequent expense recognition are distinct;
purchase-price discounts affect acquisition cost. The price-note workflow is
for a newly agreed commercial adjustment in an open period, not automatic
restatement of material prior-period errors under IAS 8. Such errors need
separate authorized accounting review. No official ZATCA approval or live
clearance is claimed; printed documents remain internal previews pending that
integration.

## Reproducible checks

- `node --test portable/test/fifo-exact.test.mjs portable/test/fifo-exact-posting.test.mjs portable/test/inventory-origin.test.mjs portable/test/purchase-stock-note.test.mjs`
- `node portable/test/workerd/check-purchases.mjs` (isolated actual runtime).
- The same Workerd proof with `NEXT_BROWSER_PROOF=1` and a provided Chromium
  executable exercises the actual Arabic UI, supplier documents and PDF.
- `node portable/test/workerd/check-posting-migration.mjs` tests legacy
  integrity, native integer FIFO comparison, concurrent replay and restart.

Local runtime and isolated browser results are not evidence of production
capacity on a free hosting plan; no real company data is used by these proofs.
