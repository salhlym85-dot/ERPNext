# Manufacturing (portable branch)

Scope: immutable single-output whole-unit BOMs, cycle detection across BOM
dependencies, work orders, whole-batch partial production and cancellation
of only the unproduced remainder. BOMs and orders do not affect inventory or
GL until a completion is posted. Only accounting/owner roles may reach these
routes. User-facing workflow screens follow the engine phase.

Each completion posts both the actual FIFO consumption and the finished-item
receipt using the existing stock posting engine in one database transaction.
The receipt cost is exactly the actual issued cost, not a BOM estimate.
The two postings have opposite GL legs with the same configured clearing
expense account; the net inventory and clearing balance do not change.
Failed cost validation, failed receipt, insufficient unreserved stock, or
capacity errors roll back both sources and their sequence allocations.
Completion identifiers and reserved stock request prefixes prevent duplicate
posting; distinct competing completions cannot exceed the work order quantity.
Cancellation is an append-only record, not a deletion or reversal of produced
inventory. Source issue and receipt document IDs remain linked.

Archive v26 replays BOMs, orders, completions and cancellations in audit
order and validates both sealed source documents, exact source commands,
FIFO results, identity and chronology. It rejects orphan manufacturing source
requests and altered quantities/amounts. Legacy v25 and older archives remain
supported. BOM and work order PDFs are operational internal records only.

Verification: all 290 Node tests, actual Workerd/SQLite API and Chromium
regression including 12 identical requests and 12 competing partial requests
(two valid batches), atomic failure, export/restore/tamper and restart; two
real PDFs with extracted source IDs and actual value. The 2,000-case
differential executes the preserved ERPNext Stock Entry rate function in an
isolated bounded branch (no scrap/secondary output or separate consumption).
It does not run a native Frappe stock engine or establish full ERPNext
manufacturing parity. No production data or external posting was used.

Limits: no fractional inventory units or non-divisible whole-cent FIFO rates
(unsupported cases fail closed and roll back); no scrap/by-products,
overhead allocation, job-card labor, separately staged WIP or production
returns. Those require later independent parity proofs. No tax clearance
or product-wide production readiness is asserted.
