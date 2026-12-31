# Native FIFO differential verification

Reuses the independent synthetic oracle from branch
`next/fifo-d1-checks-20261231`, commit
`92747f55687f145bc78cf7d098e68eff909138b6`, against the **canonical**
portable valuation kernel. The pinned, unchanged ERPNext
`erpnext/stock/valuation.py` SHA-256 is
`1ad488c3b47b7b55a5aff7f63963e1625bfbff270834503db88bd82acd0f3f9e`.

The kernel now supports zero-priced layers and original-rate selection for
purchase-return withdrawals (including zero rate and FIFO fallback). Every
quantity, value delta, and ordered layer after each of the 2,000 movements
matches the original Python FIFO class using a whole-integer numeric shim.
The original source is imported at test time; expected results are not
calculated by the portable implementation. Each of the 100 deterministic
streams contains 20 events. This is a valuation-class test, **not** a live
Frappe fiscal return, full rounding, or accounting-workflow validation.
The sales-return receipt rate is supplied by the synthetic oracle; production
derivation of that rate is not established.

Previously gated fiscal FIFO returns, zero-cost posting, fractional receipt
valuation, negative inventory, backdated revaluation, and zero-closing
invoice posting remain gated. The posted documents and GL do not acquire
unsupported behavior simply because the underlying valuation class can
calculate it.

## Reproduce

From the repository root with Python 3 and Node 24:

- `node --test portable/test/*.test.mjs` — 132 passed, zero failed/skipped.
- From `portable/test/workerd`, after locked dependency installation:
  `node check-native-fifo.mjs` — 100 streams / 2,000 movements, exact parity
  in the actual local Workerd runtime.
- `node check-posting-migration.mjs` — legacy/upgrade/restart parity with
  persisted SQLite Durable Object; original stock, GL, returns and migration
  rejection tests pass unchanged. Pinned legacy commit must be available.

These tests use synthetic data only. No hosted Cloudflare quota, latency,
D1 transactional parity, complete fiscal workflow, or production readiness
is asserted. Native ERPNext reference source and login design unchanged.
