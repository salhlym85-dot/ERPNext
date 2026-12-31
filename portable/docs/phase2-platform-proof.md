# Phase 2 — platform compatibility proof (2026-12-31)

The standalone, internal reference slice is implemented with JavaScript domain logic and a small synchronous transactional SQL adapter. No business logic depends on Cloudflare bindings. Node SQLite and Cloudflare SQLite Durable Object adapters implement the same contract. No service charge or public deployment; no production data. The proof is not a full accounting or invoice engine, it rejects tax, stock, returns, discounts and other cases outside the two golden fixtures.

## Actual results

- Node `node --test test/ledger.test.mjs`: **16/16 PASS** (including native reference sales SAR 1,000, purchase SAR 200; exact ledger outcomes, idempotence/conflict, isolation, rejection of inappropriate input, DB immutability even direct INSERT OR REPLACE, independent sealing/rollback, persistence on reopen).
- Local actual Cloudflare `wrangler 4.177.0 dev --local --ip 127.0.0.1 --port 8796 --persist-to ./local-persist`: **PASS** using real workerd + SQLite-backed Durable Object; 2 golden native scenarios; tenant isolation, transactional rollback, immutable rows, replay and conflict all PASS. 100 concurrent local requests for the same document: exactly 1 new, 99 idempotent replays; one journal, two lines, balance zero. Stopped and restarted same local persisted environment; preserved journal, replay still returned true, no duplication.
- No Cloudflare live plan, network deployment, real user login, Saudi fiscal validation, or commercial performance check. Workerd local runtime parity does not prove production Free plan CPU quota. Free plan documented limits are finite (10ms per Worker invocation, 128MB memory; DO/D1 quotas also apply). Need measured hosted behavior through guarded staging before replacement.
- All original ERPNext source remains unchanged; current prototype is internal only.

Run `npm ci --ignore-scripts --no-audit --no-fund` in test/workerd using its own lock, start the local proof as above on fresh unique persist storage, then `node check.mjs`. Stop/restart same persist path; `node check.mjs --after-restart`. Do not deploy this test worker: it exposes synthetic-only test routes, not an ERP. 
