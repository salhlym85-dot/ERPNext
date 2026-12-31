# Persistent POS drafts, tables and kitchen

The first nonempty cart creates a durable draft. A table belongs to a single
authorized terminal; at most one non-finalized draft can occupy it. Draft
revisions are append-only with an expected revision number, preventing lost
updates from two tabs. A draft does not create a stock reservation, stock
movement, payment, tax invoice, receivable or GL. Its quote uses the same
exact monetary calculator and server-controlled price references as checkout.
Price changes require a new draft revision; after the first persisted draft,
the posting period/tax policy is locked to preserve historical quote replay.

Checkout verifies current quantities, the expected revision and exact price
snapshot, then calls the existing POS checkout service and releases the table
in the same database transaction as the real sale, stock and payment sources.
Insufficient stock or tender rolls everything back and leaves the draft open.
Duplicate checkout replays the same sale; the reserved cart request cannot
be used by the ordinary POS sale endpoint. A supervisor can cancel with a
reason, without creating artificial accounting activity. An open draft
prevents that shift from closing.

Tables explicitly indicate whether kitchen sending is required. Kitchen
dispatch stores an immutable delta versus the last sent quantities, with up
to six decimals using integer micro-units. A revised quantity does not
duplicate the full order: additions/removals are separate and identifiable.
If the draft uses the kitchen, checkout requires its latest quantities to
be synchronized. Supervisor cancellation produces a derived negative kitchen
ticket for previously sent quantities and does not send unsubmitted changes.
Kitchen records are operational, not fiscal, and posting them does not prove
a physical printer received the ticket. Thermal print uses stable item code
and recorded quantity; the human-readable label is from the current catalog.
No payment amount appears on a kitchen ticket.

Authenticated routes scope tables/carts to the cashier's assigned terminal
and their own shift; supervisors can cancel and read. Archive v28 restores
POS shifts, price revisions, table/cart revisions, kitchen events and checkout
in original audit order; it checks exact linked POS sale request and event
chronology, rejects orphan cart checkout or altered evidence, and preserves
older v27 archives. No production invoice, ZATCA clearance, actual printer
delivery, or completed UI is asserted.

Tests: real Workerd/SQLite concurrency with twelve distinct initial drafts
(one table winner), stale revision rejection, twelve same-request kitchen
sends, explicit add/remove deltas, atomic insufficient stock rollback and
twelve duplicate checkout requests, cancellation/shift close, encrypted
archive/restart. Actual thermal PDFs (dispatch and cancel) verify 80-mm width,
quantity/code/table, explicit direction and cancellation reason.
