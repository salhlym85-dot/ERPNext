# Versioned posting-schema migration — 2026-12-31

The unversioned pilot used `CREATE TRIGGER IF NOT EXISTS`; persisted databases
kept the previous seal even after adding returns or FIFO snapshots. Version 1
replaces the seal inside the same SQLite transaction as additive schema setup,
checks all legacy sealed financial snapshots against GL, payment, stock,
return and FIFO child rows, fails closed on orphan/missing/tampered evidence,
and never rewrites a financial record or reconstructs missing evidence. A
future version or mismatched installed seal is rejected. Legacy validation is
only run once; the current version checks the installed definition.

Proof: 130/130 Node tests, including five migration tests (restart, immutable
history, missing FIFO rollback, tampered ledger rollback, future version and
changed seal). Actual older worker from `ee985bd609` and new worker bundle were
run through local Miniflare 5.20261217.1 / workerd, persisting the same SQLite
Durable Objects across restart. FIFO, posting, returns results were byte-equivalent
JSON values; four legacy FIFO documents and snapshots survived. Induced
omission of a FIFO snapshot was rejected with no document written, including
after a second restart. `wrangler dev` CLI failed in this cloud container due
to unavailable network-interface enumeration; Miniflare direct harness used
actual local workerd instead (no hosted account or production data).

Run `node --test portable/test/*.test.mjs` and from `portable/test/workerd`,
`npm ci --ignore-scripts --no-audit --no-fund` then `node check-posting-migration.mjs`
with baseline commit present. This is a bounded test migration, not a complete
production migration system or evidence of Cloudflare free-tier CPU capacity.
