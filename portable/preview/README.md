# NEXT ERP — isolated Cloudflare branch preview

This is the **test-only** runtime from branch
`dot/next-portable-free-20261231`. It uses only artificial data and the
existing centralized portable invoice/stock/GL/payment/print engines.
No connection to Sumou, restaurant, native production, actual business
accounts, external payment methods, or ZATCA. No paid infrastructure.
Do not use it for actual invoices or customer records; it does not represent
a complete ERP release.

## Automatic Workers Builds configuration

Project name: existing Worker `next-erb`. Source: this branch, with
**Preview builds** enabled. The repository's root configuration matches
the existing configured build commands:

- Root directory: `/`
- Build command: `yarn run build`
- Preview command: provider default `npx wrangler preview`
- If the existing Worker is specifically configured to deploy this branch
  as its test environment, `npx wrangler deploy` also targets the synthetic
  runtime. Do not apply this to a production ERP Worker.

Yarn 4.19.0 and Node 24 are pinned; the modern immutable lockfile avoids
the old YN0028 Classic-to-modern lockfile conversion. The native JS package
versions are retained. Workers Builds skips the Frappe-specific nested
banking/islands install and builds test assets from the existing approved
NEXT login (diagonal split + Vertical Cut), Arabic fonts, logo and beige desk
assets. Native engine source is unchanged; explicit `build:native` retains
the previous child build commands. The cloud build dispatcher refuses a
Workers Builds branch other than the named test branch. Main is not changed.

`wrangler.json` declares two SQLite Durable Objects in both test and
Preview settings; normal Previews receive isolated namespaces. No external
database IDs, secret or production binding. See Cloudflare's official
[build variables](https://developers.cloudflare.com/changelog/post/2025-06-10-default-env-vars/)
and [Preview resource isolation](https://developers.cloudflare.com/workers/previews/resources/).
The deployed `/api/version` returns the exact build commit and marks the mode
as synthetic.

## Guest test

The login screen opens a guest-only sandbox. It never requests a production
password. Session cookies are random 256-bit capabilities, HttpOnly, Secure,
SameSite Strict; session actors verify their expiry. Gate limits new test
sessions to 10/hour and 40/day; each holds at most 40 documents, with up to 20
invoice lines per command. SQLite alarm removes only expired synthetic
session data after 4 hours. No arbitrary sensitive data fields. Browser-side
POST requests require same origin. The root routing never proxies real
services or exposes the local test harness.

Available: dashboard, service and FIFO stock sales/purchases (fixed SAR,
single configured tax policy), native sample seed, document drill-down,
inventory balances, balanced GL, partial customer receipt and explicit
synthetic A4 print preview (including VAT-inclusive service price).
Unimplemented modules, multi-line fiscal notes, full ERP permissions,
actual fiscal clearance and production export remain outside this preview.
Production activation is not part of this test.

## Local reproducible gate before pushing

```sh
WORKERS_CI=1 WORKERS_CI_BRANCH=dot/next-portable-free-20261231 corepack yarn install --immutable
WORKERS_CI=1 WORKERS_CI_BRANCH=dot/next-portable-free-20261231 corepack yarn run build
npx --no-install wrangler deploy --dry-run
node --test portable/test/*.test.mjs
cd portable/test/workerd
node check-native-fifo.mjs
node check-posting-migration.mjs
node check-preview.mjs
NEXT_BROWSER_PROOF=1 NEXT_CHROMIUM_BINARY=/path/to/chromium node check-preview.mjs
```

The dry-run does not deploy or consume a live account. The preview test uses
actual local Workerd with assets and SQLite Durable Objects, rejects
unauthorized and cross-origin requests, verifies the exact seeded and
new invoice balances, partial payment, print rendering, session isolation
and restart. Browser test exercises the real HTML/JS through Chromium.
Successful local execution is not hosted deployment verification or full
production readiness. Before merging main, verify the deployed branch
`/api/version` against the Git commit and repeat the browser/workflow
tests on the real Preview URL, then complete the remaining parity gates.

Verified locally before upload: immutable Yarn 4.19.0 install success,
exact configured build success, main-branch build rejected, Wrangler
4.177.0 dry-run packaged 36 static files and a 79.60 KiB Worker
(17.91 KiB gzip), 147 Node tests passed, actual local Workerd proof passed,
actual Chromium 156 passed purchase → sale → stock → payment → print →
balanced ledger, reload, 390px mobile layout and zero page errors. The
preview-specific transition handler retains the approved visual Vertical
Cut and handles browsers that abort a navigation transition.

## Preview deployment verification

A clean snapshot of the branch at `a8b507c` built successfully with the
configured Cloudflare CI commands, including immutable Yarn v10 lockfile
installation and Wrangler dry-run. The subsequent tested commit `f26e100`
adds signed native return-rounding proof (151 passing Node tests) without
changing the deployment configuration. The linked Worker must enable both
Builds for Preview branches and Preview URLs; do not deploy `main` as an
alternative. After a new branch build succeeds, verify its actual commit via
`/api/version` on the Preview URL. The production Worker is unchanged.
