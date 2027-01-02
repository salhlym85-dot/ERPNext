# Trade register query reuse

Opening a different page or typing a new search in the same quotations,
sales orders, or purchase orders register previously re-read and re-computed
the compact trade projection for the entire date range. The existing page
cache only reused an identical search and page.

The new range-scoped cache reuses the already-authorized compact trade
projection, which contains summary rows only (no fiscal line arrays,
journals, secrets or attachments). The search and pagination algorithms are
unchanged, and CSV export uses exactly the same authorized filter. Each
entry is keyed by tenant, user, role, entitlement, branch permissions, audit
revision, Saudi date, document kind and date range. The cache holds at most
three 1 MiB serialized entries, for at most 30 seconds; oversized projections
use the original read path. The cache is cleared for writes, unknown
operations, and scheduled jobs alongside the existing view/cashier caches.
No migrations or financial posting changes are required.

## Native Workerd SQLite measurement

`node portable/test/workerd/check-trade-register-performance.mjs`

3,015 actual synthetic documents: 1,005 quotations, 1,005 sales orders,
1,005 purchase orders (including converted quotes). For each register,
five *different* searches/pages including empty, matching, nonmatching and
last-page queries were compared against the original registered source.
The results, amounts, flags, ordering and pagination matched exactly.

| Scope | Original native rowsRead | Reused native rowsRead |
|---|---:|---:|
| Quotes, owner | 25,850 | 5,175 |
| Quotes, branch | 40,955 | 8,196 |
| Sales orders, owner | 25,130 | 5,031 |
| Sales orders, branch | 40,235 | 8,052 |
| Purchase orders, owner | 25,130 | 5,031 |
| Purchase orders, branch | 40,235 | 8,052 |

The four subsequent distinct queries reused one source read: roughly 80%
fewer SQL row reads for this sequence. These counters cover the register
projection, not network latency or total endpoint overhead. The first cold
request still uses the authoritative projection. No live free-tier limit or
unlimited scaling claim is made.

The integration suite also tested actual CSV reuse, revision amount changes,
quote cancellation and deletion, actual sales and supplier invoice posting,
date filters, foreign tenants and denied purchase access. A permanent Node
test covers the exact normalized Arabic search and register totals, denied
branch, different date range, read-after-write revision, billing and
oversize-cache fallback.
