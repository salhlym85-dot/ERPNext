# NEXT SaaS control plane — isolated engineering proof

## Decision and deployment boundary (2026-12-31)

Keep Frappe/ERPNext's native accounting, inventory, POS, sales/purchase and
document engines unless an alternative demonstrates equivalent functional and
financial integrity. The observed Windows preview runs Frappe 16.65.0 and
ERPNext 16.63.0; the first native resolver tests on a fresh site passed.
Frappe HR is a separate app, not an enabled module: HRMS 16.62.1 declares
compatible version bounds, but its actual payroll/expense integration must be
tested in a custom image before it is offered.

Provider-neutral Docker makes deployment portable across hosts capable of
running persistent database/storage, Redis, web, worker/scheduler and
Socket.IO services. This is not universal serverless compatibility.
Odoo Community also needs a long-lived application and PostgreSQL and would
require migration and equivalent coverage tests. A custom Django/PostgreSQL
backend is portable, but a rewrite would have to reproduce the accounting,
stock, tax, procurement and reversal engines. No rewrite is justified by
hosting preference alone. Use the separate control-plane service to isolate
commercial configuration from native business engines. No paid hosting was
purchased or enabled.

Official references:
- [Frappe sites and separate site database](https://docs.frappe.io/framework/user/en/basics/sites)
- [Frappe Docker production custom/layered builds](https://github.com/frappe/frappe_docker/blob/main/docs/02-setup/02-build-setup.md)
- [HRMS 16.62.1 dependency declarations](https://github.com/frappe/hrms/blob/v16.62.1/pyproject.toml)
- [Odoo deployment](https://www.odoo.com/documentation/20.0/administration/on_premise/deploy.html)
- [Django deployment checklist](https://docs.djangoproject.com/en/dev/howto/deployment/checklist/)
- [PostgreSQL row-level locking](https://www.postgresql.org/docs/18/explicit-locking.html)
- [Psycopg transactions](https://www.psycopg.org/psycopg3/docs/basic/transactions.html)

## What this source actually implements

- Independent control database: tenant registry, immutable versioned plan
  revisions, arbitrary combinations of registered modules, integer-minor-unit
  prices, configurable user and branch limits (including unlimited), current
  entitlement generation and append-only entitlement history.
- Immediate plan assignment/renewal with UTC validity and idempotency key;
  stale generation protection; tenant row lock shared with quota enrollment.
- Pending/active/released quota reservations, subject uniqueness, preserved
  history, and immutable identities. Lowering a plan does not forcibly delete or
  deactivate previously admitted objects. Pending reservations count until a
  trusted ERP operation is reconciled, never auto-release after a timeout.
- Policy functions distinguish tenant/site scope, branch scope, native
  permissions, plan features and valid subscription; unknown/internal actions
  denied. Discount, cost and profit visibility use explicit additional
  permissions; actual discount maximum and financial validation belong to ERP.
- An independent policy for accepted internal business/fiscal events permits
  only scoped stages. A POS-only plan can authorize its sale, but accounting
  and stock **user** screens remain denied; the internal accepted POS event
  can advance accounting, stock, VAT, payment and fiscal obligations without
  rechecking a plan tier. This is a policy proof, not evidence of posting.
- Historical issued document read/export uses separate native permissions;
  no cross-tenant or branch access, no editing under historical permission,
  no expiry/downgrade data deletion.

## Non-negotiable integration boundary

No HTTP routes, no credentials, no payment collection, no bill or invoice data,
no direct ERP write, no automated provisioning, no public permissions, no live
ZATCA transmission, no claim of production readiness. There are no fake
successful ERP postings. The two contexts are library data shapes, **not**
authentication mechanisms. The eventual trusted server adapters must derive
the tenant/site from a registered Frappe site, branch and user from native
session and permission enforcement, record identity/state from the native
document, and the internal event from a durable queue with its own scoped
identity. Never deserialize these dataclasses from untrusted user inputs.
Ordinary user/API routes cannot invoke the internal worker function.

A release needs:
1. A separately authenticated owner-only API/admin console with roles, audit,
   approval and financial subscription terms. Tenant manager and employee
   access stays constrained to their own Frappe site and native permissions.
2. Separate per-customer sites/databases, credentials, files, backup/restore,
   job routing and caches. Company/branch rules are additional inside a site.
   Don't share data plane credentials through this control database.
3. Database roles/grants and RLS or equivalent verified scoped service access;
   owner management is separate from ERP tenant service access. Immutability
   triggers are not protection from a compromised database superuser.
4. Map every installed native route/action (including direct API, document
   sharing/printing/export and background requests) to policy and RBAC;
   make accepted posting/reversal stages idempotent in the native ERP
   transaction/outbox. The policy decision alone cannot prove engine integrity.
5. Quota enrollment uses reserve → actual ERP create/activate → observed
   confirmation, release only on verified deactivation/noncreation. Deal
   explicitly with a crash between databases, retry, reconciliation and
   revocation of service identities. No unlimited capacity claim.
6. Trials, annual renewals, coupons, add-ons, grace semantics, billing,
   storage metering and user-facing screens still need implementation.
   The owner can define plan revisions in this proof; no admin UI yet.
7. ZATCA legal obligations never depend on subscription tier. Native fiscal
   compliance engine must decide transaction requirements, protected key/EGS
   identities stay per tenant, and no production activation without official
   validation and administrator authorization.
8. Cross-tenant tests at API/session/job/cache/file/recovery boundaries and
   actual POS-only sale → balanced GL, stock, VAT, payment and reversal
   integration tests before claiming production readiness.

## Verification

From this directory:
```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p test_policy.py -v
PG_BIN=/path/to/verified/postgres/bin PG_SHARE=/path/to/matching/share bash tests/run_offline_schema.sh
```

Cloud local proof: **21 policy tests PASS**; **14 real PostgreSQL 17.12 offline
schema assertions PASS** (including foreign keys, initial reservation state,
immutable tenant/plan/history/identity, pointer history/generation and retained
quota history). PostgreSQL packages were downloaded from the signed Debian
2026-12-21 snapshot and SHA-256 checked; psycopg 3.3.11 official wheel hash is
pinned. Native PostgreSQL Unix socket startup is blocked by the Cloud sandbox,
so **11 DB integration/concurrency cases are not yet run** in that environment.
Offline assertions are not a concurrent client test.

Actual Windows Docker verification, 2026-12-31: 6 independently initialized
PostgreSQL 17.12 runs, 32/32 tests each (192/192 total; 21 policy + 11 DB
tests per run). The six 100-concurrent-reservation cases admitted exactly 5
and denied 95 each, including 600 total attempts. The verified test image
digest was sha256:a8f9b52ac9c97faf363bfec72b84e181deaf5ae861ff0a927d424ba7d73b50dd;
the source subtree was e7ecfbd431474dca13c5ec484854f9c9daf9da38. This does not
verify an integrated native ERP adapter or owner console.

For the actual concurrency proof, build only a disposable test image from a
verified official Python 3.14 slim-trixie digest and run it without any network
or user data mount:

```sh
docker build -f Dockerfile.test --build-arg PYTHON_BASE=python@sha256:<verified-digest> -t next-control-test:<revision> .
docker run --rm --network none --name next-control-test-<unique> next-control-test:<revision>
```

The test-only container creates a fresh PostgreSQL database on a 0700 local
Unix socket with no TCP listener, runs the policy and actual PgStore suite,
then stops the database. Its test runner refuses a supplied production DSN.
The integration suite includes 100 concurrent reservations, expiry, idempotency,
downgrade, tenant mismatch, immutable history, and state transitions. Do not
label it passed until it has actually been executed and its full output read.
