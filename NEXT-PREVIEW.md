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
separate SQLite-backed workspaces. Each user creates their own empty
workspace, contacts, warehouses and items. Purchases, sales, linked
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
activation is enabled. Unsupported modules are marked as in development;
a visible navigation entry is not evidence of implementation. Current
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
