# NEXT ERP operational development release

The linked Worker builds from the designated branch
`dot/next-portable-free-20261231`. Production `main` remains unchanged.
The root build configuration is in `wrangler.json`. Build command:
`yarn run build`; preview command: `npx wrangler preview`; root: `/`.
The Cloudflare build must use the tracked Yarn 4.19.0 lockfile.
Confirm a deployment by requesting its `/api/version` endpoint and matching
the full commit SHA, branch and `production: false`.

## Operational scope
The login and launcher use the approved NEXT reference design, not the
previous synthetic guest harness. Accounts have independently generated
256-bit access keys, protected session cookies, server-enforced roles and
separate SQLite-backed workspaces. Public self-registration is closed. A configured platform administrator
can create an independent owner in Settings. The administrator stays in the
original session and must deliver the one-time key privately. Existing owners
continue to manage non-owner members within their own workspace. Without the
two platform bindings, owner provisioning remains disabled. No existing
accounts are changed. Purchases, sales, linked
returns and sales receipts post via the existing verified transactional
engine; the ledger, stock and print display actual persisted results.
No synthetic seed or session-expiry deletion is used by the workspace.
Owner export includes operational records and an integrity digest.
The prior synthetic harness remains available for regression tests.

## Release gates
This is an operational development release, **not production-ready**.
Provider preview resources may be removed or replaced; complete recovery,
secure credential recovery, durable production storage and resource-limit
testing must pass before storing real financial data. Use test data only.
The internal printable documents are not official tax invoices. No ZATCA
transmission, full Saudi tax coverage, paid services or production
activation is enabled. Only connected screens appear in the launcher. Current
scope is SAR, one configured VAT rate, whole stock units and FIFO, a
single assigned warehouse per stock item, sales receipts, an open fiscal
period, and a bounded 1,000-document workspace. Supplier payments,
quotations, advanced sales/stock flows, subscriptions, HR, projects,
assets and additional reports require separate verified releases.

## Verification
```sh
node --test portable/test/*.test.mjs
node portable/test/workerd/check-workspace.mjs
NEXT_BROWSER_PROOF=1 NEXT_CHROMIUM_BINARY=/path/to/chromium node portable/test/workerd/check-workspace.mjs
node portable/test/workerd/check-preview.mjs
WORKERS_CI=1 WORKERS_CI_BRANCH=dot/next-portable-free-20261231 corepack yarn install --immutable
WORKERS_CI=1 WORKERS_CI_BRANCH=dot/next-portable-free-20261231 corepack yarn run build
corepack yarn exec wrangler deploy --dry-run
```

The original ERPNext/Frappe source tree and native reference implementation
remain intact. Local tests and browser tests are not proof of live
Cloudflare deployment or compliance.

### Encrypted workspace archive and recovery
Owner-only operational export is encrypted locally in the browser (AES-256-GCM,
PBKDF2 SHA-256 600,000 iterations; fresh salt/nonce). The recovery phrase is
not sent to the Worker or stored by the application. Keep the encrypted file
and phrase separately. Recovery is available only when setting up a new,
empty owner workspace; existing records are never overwritten. On recovery the
server replays each historical request using the existing posting engine,
validates document numbers, every journal/payment/stock/FIFO/return row and
historical metadata, and commits atomically only if all agree. Account login
credentials and team membership are deliberately excluded. The current
bounded recovery request is 2 MiB of uncompressed archive data; larger
encrypted exports remain downloadable up to the codec's 16 MiB limit, but
are not yet supported for online restoration. This does not yet implement
monthly automation, attachment recovery, production tenancy or ZATCA recovery.
Cloudflare Preview data persists between updates in the same Preview but can
be deleted by the hosting provider's preview lifecycle. Use test data until
the production hosting and full-scale recovery policies are verified.

### Customer receipts and supplier payments
A posted, positive, single-invoice SAR supplier payment is now supported
alongside customer receipts, with distinct PV/RC numbering and printable
internal bilingual vouchers. The supplier payment's payable debit, cash
credit and negative allocated Payment Ledger amount follow the native
ERPNext Payment Entry party/bank GL functions and
`erpnext/accounts/utils.py:get_payment_ledger_entries` source contract.
Tests cover partial/full allocation, idempotency, overpayment, incorrect
invoice type, authorization, recovery and real browser flows. This release
has source-contract and portable engine tests; a fresh submitted native
supplier Payment Entry parity fixture remains outstanding. Bank choice,
multi-invoice allocations, reconciliation, opening balances, advances and
tax-deducted payments are not included yet.

### Commercial document workflow
The engine now supports persisted, numbered quotations, sales orders
and purchase orders; their dedicated screen changes are staged for the
subsequent screen-by-screen completion phase. A quotation may create one exact-value
sales order, and each sales/purchase order can be converted once into a
linked full invoice using the existing posting engine. Quotes and orders
do not post GL, payment ledger or physical stock changes. The native source
has reservation, delivery scheduling, credit-control, workflows and partial
billing capabilities; those are deliberately not claimed here. The bounded
current path issues the full invoice with its physical stock update only at
conversion, so it does not yet represent separate delivery/receipt or stock
reservation. Orders are immutable once saved, not editable drafts. Conversion
refuses changed tax/cost calculation, duplicate links, invalid original
quotation or insufficient stock and rolls back atomically. Source documents and linked invoices have server-authorized printable
representations and immutable references. Archive schema 4 adds
commercial rows and links, while recovery accepts older v3 archives without
commercial rows. Recovered quote/order/invoice links and numbering are
verified; old financial rows are replayed with the same engine.

### Unified general accounting engine (engine-first phase)
The native-source document ledger remains unchanged. An additive scoped
chart and append-only balanced SAR journal support manual entries, one
opening entry before any source or general posting, cash/bank transfers,
and linked full reversals (not opening/reversal entries). Account names,
codes and classifications are immutable; owners can add ordinary, cash
or bank accounts, while accountants may post journals. Direct general
journaling to receivable/payable, inventory and VAT control accounts is
blocked, so their existing source subledgers cannot be bypassed. Existing
workspaces receive only the static chart definitions; the unified trial
balance uses both source GL and sealed general rows, grouped by the same
stable account identity. The exact balanced payload is enforced on seal.
Archive schema 5 includes chart and journal tables, replays the requests,
compares all lines, numbering and immutable metadata, and supports older
v3/v4 without changing source amounts. The public engine routes are
authenticated and role-checked; no incomplete screen was activated.
This is not yet a complete chart hierarchy, financial close/opening
subledger import, bank reconciliation, expense workflow, currency or tax
engine. Native Journal Entry source rules were inspected; a fresh submitted
ERPNext native fixture for these journal types remains outstanding.

### Physical FIFO movement engine (engine-first phase)
Stock Entry now accepts a separately authorized material receipt at an
explicit positive whole-unit valuation, or material issue at calculated
FIFO cost, in the item's configured warehouse. It uses the same stock and
FIFO ledger as purchasing/sales/returns, so a subsequent invoice sees the
actual remaining quantity and cost. A separately selected ordinary expense
difference account is mandatory. Receipt debits inventory and credits the
difference account; issue debits the difference account and credits
inventory; no sale, purchase, VAT or party-ledger row is manufactured.
Atomic seal v4 validates movement/result/GL/FIFO evidence and migrates
existing v0/v1/v2/v3 rows unchanged, rejecting tampered history. The archive
v6 accepts old v3/v4/v5 and replays stock movements in their original
audit order with the other source documents. The authenticated role route
is active, without activating a new screen. Multi-warehouse transfer,
reservation, delivery/receipt separate from billing, fractional and
zero-cost stock, and revaluation are still outstanding. The bounded stock
entry matches native stock ledger/GL source rules and actual portable
Workerd calculation; a new submitted native Stock Entry fixture remains
outstanding.

### Warehouse transfer engine
The shared stock ledger accepts an authorized whole-unit material transfer
between two distinct warehouses in the same workspace. The source consumes
its actual FIFO layers and the destination receives the exact outgoing value
divided by the transferred quantity, matching native
`stock_ledger.get_incoming_rate_from_outward_leg` when that unit rate is an
exact minor-unit integer. Fractional-minor rates are rejected rather than
rounded away. Each submitted line creates two immutable opposite stock
movements and FIFO snapshots atomically; under the current single company
inventory account model there is no net GL or party-ledger impact. Valuation
and quantity are conserved, repeated requests replay, and an invoice/return
at the destination uses its actual FIFO and original warehouse. Tenant
warehouse authorization is supplied separately from historic item policies
so prior sealed documents are not rewritten. Posting schema v5 preserves the
frozen v4 receipt/issue/invoice fixture byte-for-byte and rejects tampered
evidence. Archive v7 replays both legs chronologically and remains compatible
with earlier archives. No incomplete new screens are activated. Warehouse-
specific GL accounts, fractional-cost valuation, inventory count/revaluation,
reservations and separate delivery/receipt workflows are not yet complete.

### Stock count engine
Counts are immutable observed-quantity documents, tied to the item and
warehouse's actual stock sequence and expected balance at posting. A stale
sequence is rejected even if the numerical quantity later returns to the
same value. Positive differences require an explicitly specified integral
minor-unit receipt valuation; negative differences use the exact existing
FIFO. A count with both differences commits the corresponding receipt and
issue documents in a single transaction (neither survives if either fails).
No stock movement or GL is fabricated for a zero difference. Counts cannot
revalue existing layers without a quantity movement, and backdated counts
are rejected. The count references the adjustment documents and captures
before/after sequences, quantities and values. Archive v8 replays source
postings in order and reconstructs each original count from historical
stock evidence plus the exact linked adjustment requests; older v3-v7
archives remain supported. This is a bounded physical count adjustment
engine, not yet native Stock Reconciliation's independent valuation reset
or full inventory close. No new screen is activated until the engine-first
stage is complete.

### Quantity reservation engine
Sales-order reservations use the native-source quantity rule: the available
amount is physical stock less all active reservations, with a second cap for
the order line's remaining quantity. Whole-unit reservations and releases
are immutable events; repeated items in one request are checked cumulatively.
No GL, VAT, party ledger or actual stock movement is posted for reservations.
Independent sales, purchase returns, stock issues, transfers and negative
counts cannot consume another order's stock. The bounded full-order invoice
conversion uses only that order's own reserved quantity and consumes its
outstanding reservations atomically with the actual invoice. Archive v9
validates the reservation history against physical stock at each original
audit event, including protected withdrawals and exact linked consumption;
older v3-v8 archives remain supported. Partial delivery/consumption,
serial/batch reservations, production and reorder planning are not yet
implemented. No incomplete UI has been activated.

### Separate physical fulfillment and billing engine
A stock-only, whole-unit, zero-discount and tax-exclusive Sales/Purchase
Order may now be fulfilled in multiple immutable deliveries or receipts,
then billed partially or fully against the actual unbilled source rows.
Once this path begins the old direct order-to-stock-invoice conversion is
blocked. A delivery debits FIFO COGS and credits inventory; a purchase
receipt debits inventory and credits a protected received-not-billed
liability. Billing posts AR/revenue/output VAT or debit received-not-billed
liability/input VAT and credit AP, never another stock movement or COGS.
The clearing account is created atomically on first receipt at an unused
reserved-range code and classified as a protected liability (existing
payable control). Existing chart classifications and account labels are
not modified. The same inventory layers, payment ledger, and invoice
rounding engine are used; VAT is calculated independently on each invoice,
not forced to equal the tax estimate on a commercial order. A physical
delivery consumes only the reservations belonging to the actual delivered
order lines. Billing links each quantity to the oldest remaining physical
row, including repeated SKUs on distinct order lines. The v6 posting seal
and migration preserve prior v5 rows and evidence exactly; v10 recovery
replays physical and billing documents with exact historical snapshots,
source links, reservations, and chart creation chronology. The new
authenticated engine API is `POST /api/fulfillment`; no standalone screen
is activated yet. Existing invoice display hides the ineligible ordinary
return action for invoices linked to physical documents. Physical-document
printing, linked returns/corrections, over-delivery tolerances, mixed stock/
service orders, zero-cost stock, fractional quantities, discounts, tax-
inclusive pricing and variable received/billed prices are outstanding:
unsupported paths fail closed instead of fabricating financial movements.
Native ERPNext source contracts were reviewed (Delivery Note stock posting,
Purchase Receipt GL, Sales/Purchase Invoice without update_stock); this
release does not claim a submitted native ERPNext fixture for the new
workflow. Tests use the isolated actual SQLite/Workerd posting engine.

### Fulfillment-linked financial cancellation
An explicit, authorized financial cancellation with a recorded reason
reverses only the invoiced portion of a linked delivery or purchase receipt.
It links the note to the actual original invoice rows and billed physical
source quantities, prevents cumulative over-crediting, and reopens those
specific source quantities for replacement billing. Sales credit reverses
revenue/output VAT and receivable; purchase credit reverses receipt-clearing
liability/input VAT and payable. No physical movement and no COGS reversal
are created. Native signed return rounding is applied independently; an
unsupported full reversal rounding difference is rejected rather than
silently changing tax. Note ledger amounts remain separately outstanding
until an authorized allocation (no invented payment or netting).
The ordinary stock-return action remains blocked for linked invoices;
physical goods returns, price-only adjustments, post-note settlement and
rounding-correction policies require their own explicit engines. v7 posting
migration verifies frozen v6 source snapshots; v11 archive reconstructs
credit allocation, note evidence and replacement billing chronology.

### Linked physical goods returns
A delivery or purchase receipt can now be returned partially or fully through
the authenticated `POST /api/physical-return` engine with an explicit reason.
Only its exact unbilled rows may be returned. If already billed, explicitly
cancel the corresponding financial allocation first; the existing fiscal
note and its separate PLE are not repeated by the physical return. Returned
quantities reopen order fulfillment, not billed entitlements for nonexistent
stock; replacement deliveries/receipts get their own source links. Active
reservations of other sales orders prevent supplier-return withdrawals.
Delivery returns restore the linked original delivery's actual outgoing
average rate (exact integral minor-unit average only), debit inventory and
credit COGS. Purchase receipt returns prefer the original inward rate with
the existing FIFO fallback: debit received-not-billed at original receipt
value, credit actual withdrawn inventory value, and recognize the difference
in the existing authorized default expense account, following the native
`get_divisional_loss_account` and `get_rate_for_return` source contracts.
No tax, receivable, payable or new fiscal invoice is posted by the physical
return. Fractional/zero valuation, serial/batch, alternate warehouses,
unlinked return, landed cost, and other unproved variants fail closed.
Physical return documents and allocation witnesses are immutable. Posting
schema v8 verifies exact frozen v7 source rows and enforces original stock
and journal correspondence; v12 archive independently replays returns,
financial credits, reservations and replacement billing in audit order.
The native source was inspected; no new submitted native ERPNext instance
fixture is claimed for this workflow. Node and Workerd run real isolated
SQLite postings. No unfinished physical-document screen is activated.

### Allocated payments and credit-note settlement
A bounded SAR cash/bank voucher may explicitly allocate one exact received
or paid amount to up to 100 outstanding invoices of the same customer or
supplier. The server resolves an active asset account classified cash/bank
from the company chart, validates party, document type/date and remaining
balance, and records one balanced GL payment with one immutable PLE row per
invoice. It cannot allocate more than the paid amount or outstanding
balance; no unallocated advances or mixed-party payments are invented.
The separate credit allocation posts no new GL, tax or stock: it applies
the existing negative note balance to selected positive same-party
invoice balances using offsetting immutable PLE rows. Full application
returns a zero note balance, and repeated requests are idempotent. Native
Payment Entry reference signs and Payment Ledger account direction were
reviewed; no new native ERPNext submitted fixture is claimed. v9 seal
validates all allocation rows and protected shape; v13 archive replays
payment/credit allocation from exact sources. Existing ordinary receipt/
supplier payment and voucher UI remain unchanged. New multi-reference
voucher printing, advances, refunds, cross-currency/fees, and screen
integration follow separately; no incomplete screen is activated.

### Settings, internal communication and factual alerts (archive v30)
- Company presentation defaults (language, density, page length, display timezone)
  and notification rules are typed, versioned, owner-controlled. Each user has
  independent preferences; fiscal company settings are still managed by the
  existing company engine. Visual settings are API-backed and will be applied by
  the dedicated Settings/UI phase; this update does not introduce mock screens.
- Internal text messages are restricted to active users in the authenticated
  tenant. Reply membership, message read/archive history and derived
  notifications are enforced server-side. No external mail, push or WhatsApp
  transport is implied. Notes are author-private in the application, or
  deliberately shared by authorized staff. A linked document is visible only
  under its existing read permissions. Notes retain immutable revision history.
- Owner-only business archives include all messages, notes, and settings (even
  author-private notes). Private here describes application visibility, **not**
  a personal secret vault. Archive restoration preserves historical authors
  and participants; it does not recreate login credentials or assign old
  private records to the new workspace owner. Do not store credentials or
  personal secrets in business messages/notes. Recovery identity mapping and
  external backup automation require separately verified administration work.
- Stock alerts use the latest actual physical stock balance per item/warehouse
  with observed movement history (only item/warehouse pairs with recorded
  stock movements); overdue POS drafts use server creation time and persisted
  finalization, and cash variance is based on actual shift closing. The first
  two are evaluated when an authorized accounting user reads the inbox, with
  an append-only open/resolved episode, not one notification on every poll.
  They do not promise detection of a transient state between observations.
  Muting/dismissing is personal and separate from resolution; recurring
  observed conditions get a new notice. No external delivery or idle scheduled
  polling is claimed. The archive independently replays policy and observed
  facts against historic source events.
- Inbox reads support bounded pages (default and max 100; cursor `before`);
  older histories are not silently deleted. For notes, use last returned ID as
  next cursor. Existing preview archive size limits still apply.

### Independent platform plans and entitlements
- Platform administration requires an existing authenticated owner identity
  matching **both** deployment variables `NEXT_PLATFORM_ADMIN_LOGIN` and
  `NEXT_PLATFORM_ADMIN_TENANT`. Neither is configured in the published
  preview by this change. An ordinary tenant owner is not a platform admin,
  and platform admin endpoints never access other workspaces' financial data.
- Custom plan revisions define bilingual names, enabled operational modules,
  annual SAR price metadata and active-user quota, without changing core
  financial posting. A subscription pins a specific plan revision and dates;
  an explicit revision changes it. Trial/Active/Scheduled/Suspended/Expired
  are evaluated in Saudi local calendar time. No automatic billing or paid
  service is activated. Existing unassigned preview workspaces explicitly
  remain LegacyPreview; a commercial onboarding/default-plan policy is
  required before a production launch.
- Authorization is enforced at the browser-facing service boundary and
  document/notification/note read projections, separately from the existing
  server role checks. Under a POS-only plan, the real invoice, FIFO movement,
  VAT, receivable, payment and balanced journal still run in the private
  engine; direct accounting/stock screens and operations are not enabled.
  Downgrades do not delete prior data or deactivate existing users; quotas
  block new user creation. Suspension stops new operational writes while
  authorized history and owner backup remain available.
- Directory metadata and plan history persist across restarts; business
  archives preserve business records independently but do not carry or
  recreate platform subscriptions, credentials or directory identities.
  Platform-wide disaster recovery, branch model/quotas, role customization,
  billing and owner UI remain separate implementation phases. User counts
  remain subject to the existing hard preview cap of 30 stored accounts
  per tenant, including deactivated accounts.

### Tenant-defined role policies
- Tenant owners may define bilingual, revisioned role profiles and explicitly
  assign a pinned revision to an active member of the same tenant and the
  same existing base role. No profile grants the owner role or elevates a
  viewer to an accountant. Assignment can explicitly clear the custom
  restriction. Profile revisions do not silently change members' assignments.
  The trusted directory resolves the latest assignment on each authenticated
  request; operations already admitted before a policy update may complete.
- Role view scopes, specific API operation grants and plan entitlements
  intersect at the server boundary, while the internal posting engine still
  runs every required accounting/stock/payment side effect. Discount
  permission governs explicit new invoice/order discount input; conversion
  of an already authorized order uses its original immutable commercial
  terms. POS price administration remains a separate operation permission.
- Cost-free profiles currently support sales, POS, and quantity-only inventory
  views. They can issue a sale, linked order invoice, receipt, payment and
  allowed stock issue/transfer without exposing valuation/FIFO/GL accounts
  from the posting response. Cost-bearing receipts and positive count adjustments, and other modules
  require cost access. Known document mutation responses use field allow-lists;
  ordinary nonfinancial base members no longer receive hidden accounting
  legs or stock valuation on posting. Cost permission also never elevates
  the base role. Sales prices, authorized collections, and ordinary user-entered
  note/message text are not secret cost fields.
- Dedicated project profitability reports and aggregate accounting state are
  gated by profit access. This does not prevent arithmetic inference by a
  user who legitimately has both revenue and cost facts. No claim is made that
  arbitrary user-entered text can be filtered for confidential figures.
- Role/policy history belongs to the tenant directory, not an individual
  encrypted business archive. The current directory restart preserves it;
  independent directory recovery and branch-specific grants are future
  implementation work. Existing members are unchanged unless explicitly
  assigned a role profile. The role administration UI is deferred until the
  engine-first development sequence reaches its screen.

### Branch registry, warehouse ownership and stock attribution (archive v31)
- Existing tenant/company and financial documents are unchanged. Every legacy
  warehouse belongs to the implicit MAIN branch; new branch warehouses are
  created and linked atomically. Historical warehouses cannot be reassigned.
  Branch labels are revisioned; an unused branch can be archived/reactivated
  subject to quota. Branches with warehouse history cannot yet be archived.
- Plans accept an optional `maxBranches` including MAIN, with existing plans
  defaulting to the preview hard cap (20 active branches). Downgrades preserve
  past branches and block new creation/reactivation above quota. Owner is
  responsible for branch setup; inventory report authorization and cost
  visibility still respect plan and role controls.
- The branch stock report uses real latest FIFO balances per item and warehouse;
  cross-branch transfer changes branch valuation distribution, not the combined
  company GL. It does not invent transfers or duplicate inventory posting.
  The full encrypted business archive v31 carries branch registry, revisions
  and warehouse assignment; historical replay verifies creation chronology,
  prior stock/commercial/terminal evidence and source rows. Older archives
  retain the original implicit MAIN behavior.
- This is branch master/warehouse attribution. Branch-limited operational
  roles are described below. General per-branch journals, services, payroll,
  project and other multidimensional accounting still require explicit
  posting attribution; no branch P&L is fabricated.

### Branch-limited operational roles
- An owner can pin an explicit nonempty set of existing active branch codes
  in a tenant role revision. The directory receives proof from the private
  workspace, not from the user's input; the server rechecks branch validity
  and role/plan permissions at operation entry. No additional authorization
  is required from internal balanced posting engines. Unrestricted historical
  profiles remain unchanged and new assignments never implicitly grant a
  different branch.
- Warehouse/stock operations use actual immutable warehouse ownership.
  Cross-branch transfers require both branches. Sales/purchases and linked
  orders, delivery/billing/returns, receipts and allocations are checked from
  their authoritative warehouse or original sealed source. The same scope
  controls listing, printing, notes linked to documents and business
  notification observations, pagination and unread counts. POS attribution
  follows the actual terminal, shift, table/cart, and sale/receipt.
- Scoped inventory users without cost access may record zero/shortage counts
  using the current expected sequence and quantity, without seeing adjustment
  values. New positive stock/count valuations require cost authorization;
  a rate cannot be smuggled into a shortage count. Shared tenant contact and
  item names, internal messages and unlinked team notes remain shared when
  the base role and operation grants permit them; these are not claims of
  separately private branch master data.
- Historically branchless ordinary service invoices and advances are MAIN. Explicit service branch selection is described below.
  Service-only POS receipts use their actual terminal branch. A stock/service
  document spanning branch evidence requires all associated branches;
  mixed-branch transfers are not exposed as complete documents to a
  single-branch user. Its own stock balance is still updated. Other multi-branch modules and apportioned
  branch-specific GL/P&L, are separate work; branch-limited roles deliberately
  deny un-attributed accounting, HR, project and related operations.
- Scoped state lookup batches tenant-local document/warehouse/terminal source
  evidence once per request (no cache across requests or tenants).
  Tested 200 real posted invoices with 100 in the allowed branch and bounded
  projection queries; this is an isolated proof, not a live CPU or latency
  claim. Other time/space limits of the preview remain.

### Explicit branch attribution for service documents (archive v32)
- The standard invoice, quotation/order and advance APIs accept an optional
  explicit `branch` for service lines or advances. The actual branch must be
  active and authorized. For mixed documents the physical warehouse evidence
  remains authoritative; selected branch applies to service lines only, and
  authority must cover the entire document. Pure stock documents cannot be
  relabeled by an explicit service branch.
- The service branch witness is inserted atomically with the original sealed
  source document. Retrying the same request cannot change the branch or
  retrofit a previously implicit MAIN document. Quotation→order→invoice
  inherits the immutable service attribution; returns, receipt and allocation
  scope follow their linked source. No existing financial posting algorithm,
  invoice numbering, inventory value or previous source record changes.
- v32 archive includes protected branch/source witnesses with audit chronology,
  actual service line validation and explicit/derived origin, rejecting
  inconsistent branch evidence during recovery. v31 and earlier remain
  readable and existing branchless ordinary service records remain MAIN.
- This is an operational branch attribution, not a new branch-specific
  accounting dimension or profit allocation. General branch journals, payroll,
  project accounting, manufacturing/rental/expense attribution and full
  directory recovery remain separate work.

### User-interface sequence
The login follows the approved NEXT diagonal beige identity, with the native
Vertical Cut transition, a sign-in-only form, key
visibility control, and responsive layouts. Arabic glyphs use the bundled
Noto Sans Arabic; Latin text uses system Segoe UI with Arial fallback. The
launcher derives visible working screens from the effective subscription,
base role, scoped role and branch restriction. Search opens permitted modules;
restricted or unfinished modules cannot be opened as if implemented. The top
bar reads the actual notification inbox and persists read status. Data counts
are calculated from the already authorized state rather than demo figures.
Home uses a full-width circular launcher and a persistent toolbar. Inner pages
show scoped summaries and contextual navigation. Quotation, sales order and
purchase order screens use the commercial register. Direct conversion uses the
source command and a persistent request ID. Fulfillment-linked orders are
never billed through the direct conversion button.
The isolated browser tests use a fixture directory subclass bundled only by
the Miniflare runner. No test account bootstrap is exposed by the public Worker.
Other modules with verified backend engines are completed screen by screen;
this does not establish production readiness or official ZATCA compliance.

### Financial posting acknowledgement and calendar safety
An idempotent invoice, receipt, supplier payment or return is recorded as
pending in the authenticated user's browser session before transmission. A
confirmed response is not a failed posting when the view refresh fails; the
only recovery action in that state is to reload data. An uncertain response
replays the same request ID and input, even after the tab reloads. New writes
are blocked while this outcome is pending. An initial definitive rejection
clears the pending command; a rejection on reconciliation does not prove the
original submission failed. This protects the current browser session, not
independently initiated transactions in other browsers. No credentials or
backup passphrases are stored in the pending command. Date defaults use the
actual Saudi date, never silently clamp to the former fiscal period. The
existing period lock remains in place until an independently tested fiscal
period engine is completed. Do not use financial production data yet.

### Staged recovery transport
The encrypted browser codec, file selection and staged recovery receiver now
share the same 16 MiB plaintext bound. A new empty owner workspace accepts a
SHA-256-bound manifest and bounded 192 KiB parts. Each part is replayable only
with identical bytes; incomplete, altered, cross-tenant and expired stages
are rejected. Resume after restart using the same archive; final integrity
validation, deterministic full financial replay and completion receipt commit
atomically, and uploaded parts are deleted on success. Cancellation deletes
only temporary staging, never business data. The legacy direct API remains
bounded at 2 MiB for compatibility; the UI uses staged recovery. A successful
restore with a failed view refresh is explicitly distinguished from failure.
The isolated actual Worker and Chromium verified 503 three-line invoices,
2,377,365 plaintext bytes and 3,170,017 encrypted bytes (13 parts), with
exact journal/receivable/metadata parity and a balanced recovered ledger.
This is not yet unbounded or monthly automatic backup, nor a guarantee of
production resource limits. Workspace-directory and external credentials
remain outside the business archive.

### Capacity by recoverable bytes, not document count
The prior 1,000-document hard stop has been removed from core invoice,
receipt, payment, stock and linked posting paths, commercial records,
general journals and stock counts. A trusted SQLite trigger inventory counts
UTF-8 serialized archival rows transactionally on insert/update/delete,
reconstructs existing usage once on schema migration, and rolls back an
oversized operation atomically. The compact archive uses a conservative
64 KiB reserve against the verified 16 MiB recovery bound. The owner can
see actual usage and receives a clear warning at 80%; this remains a finite
bounded deployment, not unlimited storage. Legacy archive restore is allowed
inside its private transaction even if it is above the current soft capacity.
Other module-specific quotas/limits require their own review. Actual isolated
Workers and Chromium verified 1,000 eight-line invoices plus a subsequent
receipt (1,001 documents), balanced ledger, resumable encrypted archive of
5,644,734 plaintext bytes / 7,526,509 encrypted bytes and exact re-import.
No production capacity, network or CPU claim follows from local timing.

### Fiscal periods, closing and carry-forward
The owner explicitly opens/selects a consecutive fiscal period from Settings;
existing source records and numbering are not rewritten. A prior open period
can be intentionally reselected, whereas a financially closed period cannot
be reactivated. Open POS shifts block activation. The company date fields
cannot bypass the fiscal registry once records exist. The actual Saudi date
is the default and posting must fall in the selected period. Opening a new
period does not close the previous one or duplicate opening balances.

An explicit preview computes actual period Income/Expense balances from
sealed source GL and general journals (excluding reserved closing journals).
The owner confirms the exact preview; the server recomputes it and verifies
the fiscal revision, then posts balanced deterministic closing batches to
retained earnings (3200) and seals the period in the same transaction. A
reserved close journal cannot be manually posted or reversed. Closing is
allowed only after the period ends and earlier inactive periods are closed;
2027 receipts may settle 2026 receivables without changing the original
fiscal document. Opening balances are derived from prior dated GL, not
posted again. Period movement and closing balances are displayed separately.

Archive v33 preserves immutable fiscal periods and audit-linked activation/
closure events; v32 remains readable and is still emitted for legacy tenants
without a fiscal registry. Historical replay uses each document/journal's
active period at its actual audit position; closing journals are separately
validated against the real source ledger, exact plan, ordered posting evidence
and immutable closure receipt. The full isolated multi-engine fixture tested
2026→2027 with concurrent activation and closure, previous-year receivable,
reserved stock order fulfillment, POS guard and full financial recovery.
This is not tax clearance or Saudi statutory certification, nor a substitute
for an accountant's approval of the close and financial statements.
