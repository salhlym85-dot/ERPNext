# Commercial register navigation performance

The detail workbench's previous/next actions previously recomputed the entire
filtered rank at each hop; a document preview also cleared the short-lived
view cache. Navigation now caches only the authorized ordered immutable IDs,
never invoices, accounting data or customer payloads. The existing audit
revision, role/branch/tenant, entitlement, fiscal date, TTL and bounded LRU
constraints apply. Receipt posting, quote lifecycle changes, and other
mutating or unknown paths invalidate the cache. Printing and preview are
read-only and preserve it. A direct detail request still rechecks the actor
and document; cached IDs do not authorize access. Exact NFKD fallback and
branch projection are retained. Large indexed fiscal lists over 6,000 IDs
fall back to the previous indexed rank computation rather than allocating an
unbounded cache entry.

The UI requests only the current detail when moving between records in the
same filtered register. Returning to the register requests its current
page, and financial refresh/recovery retain the original path. During a new filter request old rows and pagination are disabled; late responses from detached or navigating registers cannot overwrite the new view. Direct
links, changed filters and unsaved-write protection are unchanged.

## Evidence (isolated native Workerd SQLite, synthetic data)

`node portable/test/workerd/check-navigation-performance.mjs` creates
1,005 real invoices and 1,005 real quotations with the actual engine. Five
record-position requests at the beginning, middle and end of the filtered
register were measured with native SQL cursor `rowsRead`. The positions,
neighbor IDs and counts matched the previous implementation exactly.

| Scope | Before rows read | After rows read | Reduction |
|---|---:|---:|---:|
| Invoice navigation | 15,110 | 1,012 | 93.3% |
| Quotation navigation | 10,055 | 2,016 | 80.0% |
| Branch-scoped invoices | 21,175 | 4,240 | 80.0% |
| Branch-scoped quotations | 26,185 | 5,242 | 80.0% |

The table measures only navigation-rank reads, **not** the whole invoice,
authorization, printing request or WAN latency. Four of the five sequential
rank reads hit the bounded cache. The first request populates it. An excluded
branch returned no positions in both variants. Tests also exercise receipt
settlement, quote cancellation and deletion, preview cache preservation,
foreign tenant denial and Unicode-specific filters. The Chromium invoice
and order tests assert that two adjacent hops issue exactly two detail
requests and no duplicated register reads; the invoice test verifies
return to the refreshed register.

These are local, instrumented Workerd results, not a claim of unlimited
Cloudflare free-plan capacity or measured live latency.
