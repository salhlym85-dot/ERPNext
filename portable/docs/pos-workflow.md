# NEXT point of sale
The operational POS screen is separate from commercial quotations, sales
orders and commercial invoicing. It uses the same immutable invoice,
receivable, inventory FIFO and payment posting services in one transaction.
The UI is not the accounting source of truth.

## Operational controls
- Each terminal has a warehouse, default walk-in customer, eligible active
  directory users, dated item prices, payment methods and optional 58/80 mm
  receipt width. Existing immutable terminal definitions and historical
  receipt settings are preserved. Configuration is administrator-only.
- A first item is stored as an editable cart; a unique active table cannot be
  occupied twice. Revisions are optimistic and kitchen tickets contain only the
  changes since the previous dispatch. Checkout checks price, revision and
  kitchen state, and posts once; the table is then released.
- Cash tendered/change, electronic tenders and on-account sales are distinct.
  Credit requires a named customer and creates no fictional payment. Subsequent
  collections and payouts link to real outstanding invoice or credit balances.
- Returns use original quantities, tender caps and verified source postings.
  Unpaid credit is allocated against the original invoice; excess remains an
  actual customer credit. Shift totals separate sales, returns, collections,
  payouts and drawer transfers. Closing records the counted variance and never
  creates an invented accounting adjustment.
- A cashier who lacks refund/cancellation permission requires the active
  same-tenant supervisor's actual access key for that single exact command.
  The supervisor's identity is recorded, branch and permission checks run for
  both actors, and the key does not enter persistent browser submission state.
  A lost reply is recovered using the same idempotent command, with fresh
  supervisor verification if necessary.
- Operational queries select the authorized terminal scope, latest applicable
  prices, active carts, recent shifts and a server-paginated searchable history.
  They do not load full financial statements or all historical POS documents.
- Archive v43 introduces real on-account tender evidence; v44 adds the
  append-only settlement event table and its financial-source trigger; v45 adds
  historical receipt-width selection. Old archive schemas remain readable and
  do not invent credit events. All new records participate in measured archive
  capacity and source replay.
- POS receipts, refunds and kitchen tickets are explicitly internal documents,
  not ZATCA-cleared tax invoices. A print-size selection does not certify
  e-invoicing compliance. Stocked quantities use the current whole-unit stock
  engine; decimal quantities are supported for non-stock services.

## Verification
Run `node --test portable/test/*.test.mjs`,
`node portable/test/workerd/check-pos-screen.mjs`, and the browser variant
with NEXT_BROWSER_PROOF=1 and a configured Chromium binary. The latter exercises
actual table checkout, kitchen printing, named-customer credit, concurrent
exact replay, supervisor authentication, recovery of a persisted draft,
refunds, account settlement, thermal PDF, Arabic desktop/mobile rendering,
tenant isolation, and archive restoration. Tests use synthetic workspaces.
