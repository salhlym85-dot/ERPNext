# bizmind on Render — protected PostgreSQL preview
This branch preserves the portable ERP business engines and their SQL rules. It adds a Node 24 HTTP runtime, an independent PostgreSQL-backed storage adapter, and the approved bizmind brand. **This is a synthetic owner test environment, not a production financial deployment.** The existing Cloudflare branch and data are untouched.

## Render Web Service settings

- Repository: `salhlym85-dot/ERPNext`
- Branch: `dot/next-render-compatible-20270102`
- Runtime: Node
- Root Directory: leave empty (repository root).
- Build Command: `npm ci --prefix portable/render && node portable/render/build.mjs`
- Start Command: `node portable/render/server.mjs`
- Health Check Path: `/api/version`
- Use one instance while verifying the preview. No paid infrastructure is automatically activated.

Environment variables:

| Name | Value |
| --- | --- |
| `NODE_VERSION` | `24.24.0` (tested Node release) |
| `SKIP_INSTALL_DEPS` | `true` (Render skips its root automatic install; the explicit build installs the adapter's locked package only) |
| `NEXT_RENDER_DEMO_ONLY` | `1` (mandatory; no production activation) |
| `NEXT_DB_NAMESPACE` | `bizmind-render-preview` (keep stable across deploys; use a different namespace for a different environment) |
| `DATABASE_URL` | Private PostgreSQL connection URL from the chosen provider (secret) |
| `NEXT_DEVELOPER_KEY` | New private cryptographically random 64 lowercase hex characters (secret) |

Generate a developer key privately, for example `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"`. Do not commit or send it in chat. Use `platform-developer` as the login name. No public registration is enabled. The preview block on subscriber provisioning and subscription activation is intentional.

Render supplies `PORT`, `RENDER_EXTERNAL_URL`, `RENDER_GIT_BRANCH` and `RENDER_GIT_COMMIT`. The server binds the supplied port to 0.0.0.0 and uses the external HTTPS origin for request validation. Verify the full commit in `/api/version`; it must say `production:false`. The separate `X-NEXT-Hosting: render-postgres-synthetic` response header identifies the PostgreSQL preview.

Use a long-lived and appropriately secured PostgreSQL database. Render's free PostgreSQL instance expires after 30 days and its free web service filesystem is ephemeral. No financial records, actual company data or real subscriber records should be entered in this preview. See https://render.com/docs/free, https://render.com/docs/environment-variables and https://render.com/docs/web-services.

## Storage and correctness

The existing accounting, commercial, stock, POS and other synchronous SQLite engines and constraints are not rewritten. PostgreSQL is the durable authority for the serialized SQLite pages for each isolated object, rather than a native relational conversion of each business table. A generation, SHA-256 image digest, page size/length and alarm due time are stored in relational metadata; individual changed pages are stored in `next_runtime_page`. The backend locks that object's identity with a PostgreSQL transaction-level advisory lock (the identity includes the environment namespace), reloads and verifies the stored generation when necessary, executes the exact original engine in memory, and commits only changed pages and metadata atomically before returning a successful response. Generation changes fence concurrent instances. Failed or uncertain commits discard the local cache, so an idempotent retry reads durable truth. The runtime does not store financial data on Render's filesystem. Backup vaults are separate protected objects. Local-only demo mode without PostgreSQL is available for isolated development; a Render process refuses to start in that mode.

This design deliberately avoids a risky immediate SQLite-to-PostgreSQL dialect rewrite. Direct SQL reporting over PostgreSQL-native business tables is not implemented. For large or production deployments, load testing, memory capacity, independent backups, DB restoration, tenant isolation, deployment failover, TLS and infrastructure configuration are mandatory. The current preview image budget is 64 MiB per runtime object. The Render PostgreSQL preview exposes a conservative 20 MiB logical business-data budget (including a 2 MiB reserve protected from uploads), and 28 MiB for its encrypted vault, so copy and staged replay overhead do not silently consume the full image. Existing over-budget rows and vault artifacts are not deleted; growth is restricted, and larger archives require recovery on a suitably provisioned host. Vault exhaustion is reported without replacing older artifacts. This is a preview-specific storage safety limit, not the portable engine’s 190 MiB business capacity or a commercial retention guarantee. A request exceeding the physical image cap fails without acknowledgement/commit. A free sleeping compute service cannot guarantee background execution at a calendar deadline; alarms are persisted and recovered when the service is running again. Scheduled backups, reliable independent backup storage, and production-grade operations need separate validation. No production fiscal transmission is enabled. Existing Cloudflare workspaces must be migrated via authorized encrypted archive recovery, never by blindly resetting or copying live data.

## Test commands
`node --test portable/test/*.test.mjs`

Actual PostgreSQL integration and browser tests (isolated loopback PostgreSQL cluster only):
`NEXT_TEST_DATABASE_URL=postgresql://... NEXT_BROWSER_PROOF=1 NEXT_CHROMIUM_BINARY=/path/to/chromium node portable/render/test-postgres.mjs`

Tests must be run against isolated synthetic data. The test runner refuses non-loopback database URLs. Neither successful local tests nor a successful Render startup establish production readiness.

Additional storage adapter checks on a disposable loopback cluster (ideally empty, to exercise concurrent schema initialization):
`NEXT_TEST_DATABASE_URL=postgresql://... node portable/render/test-runtime.mjs`

These exercise eight concurrent starts, changed-page persistence, overdue alarm recovery across two runtime instances and deliberate page corruption rejection. The HTTP integration starts 100 invoice requests simultaneously against two instances, checking one recorded invoice for the repeated requests, then 100 distinct invoices and balanced postings.

Actual scheduled monthly backup and process-crash checks on disposable loopback PostgreSQL clusters:
`NEXT_TEST_DATABASE_URL=postgresql://... node portable/render/test-monthly-pg.mjs`
`NEXT_TEST_DATABASE_URL=postgresql://... node portable/render/test-crash-pg.mjs`
These exercises include encrypted streamed backup of original attachments, owner-only access, cancellation, restart, verified restore, vault budget exhaustion, and a real PostgreSQL write interrupted by process and connection termination. A separate fixture drops an already committed HTTP response and verifies idempotent retry after restart. No external account credentials or live records are used.

### Restart and overdue backup concurrency
Each monthly capture uses the workspace transaction and a separate vault transaction.
The Node PostgreSQL runtime dispatches at most two overdue alarms per process (with
the default 12-connection pool), reserving capacity for the four admitted HTTP
requests and their nested calls. Queued alarms are not marked completed before
execution; shutdown leaves their due metadata in PostgreSQL for restart. Each
object still requires the transaction-scoped lock, so two replicas cannot run
the same committed alarm twice.

Run `NEXT_TEST_DATABASE_URL=postgresql://... node portable/render/test-alarm-burst.mjs`
against disposable loopback PostgreSQL. It schedules 12 independent overdue
workspace-to-vault transactions, restarts the runtime, verifies unrelated
interactive access, and checks one committed capture per workspace and vault.

### Optional native PostgreSQL encrypted vault (disabled by default)

The isolated Render runtime now has a separate relational writer for encrypted
monthly artifacts, not a larger serialized SQLite image. The existing
workspace database, fiscal records, archive formats and previously stored
vault are unchanged. Native storage validates the v1 or v2 encrypted envelope
and frame sequence, stores ordered chunks and artifact metadata in one
PostgreSQL transaction, and refuses mutation/deletion or appending to a
committed artifact. A secondary read verifies the full ciphertext digest,
scope, length and final frame before a bounded chunk stream is delivered.
Neither writer nor server has the recovery private key.

For this preview the optional native allowance is **128 MiB per tenant**
(including existing legacy archives), with **192 MiB total native ciphertext
per database namespace**. The source workspace remains limited to 20 MiB;
these bounds are conservative application admission controls, not free
PostgreSQL disk guarantees or a commercial retention policy. Native storage
still shares the database failure domain. Keep independent verified encrypted
copies elsewhere; a free database can expire and sleeping compute can miss
the calendar deadline.

Do **not** enable this mode during a mixed-version rolling deployment. It is
opt-in via `NEXT_RENDER_NATIVE_VAULT=1` only on the PostgreSQL-backed preview,
after a separately approved maintenance cutover:

1. Verify the current encrypted recovery files and an independent recoverable
   backup of the existing database; establish a rollback/recovery destination.
2. Stop all old application replicas, including any other process connected
   to the same namespace. Confirm no old backup writer is running.
3. Start the new runtime with the same namespace and the native flag. The
   first protected vault access freezes the existing legacy vault by its
   exact database object lock and a durable write fence. Legacy artifacts
   remain readable, unchanged, and appear alongside native artifacts.
4. Verify the existing archive list and hash-checked download before capturing
   a new baseline. Verify the new archive with its recovery key, independently
   of the server, and test restoration on an isolated empty workspace.
5. Do not turn the flag off once a tenant is fenced. New runtime startup
   refuses that downgrade, and database triggers reject old writes to the
   frozen image. A legacy release cannot see new native artifacts; rollbacks
   must retain the native-aware reader, or restore a verified independent
   backup into a separate, suitable recovery environment. No legacy image
   or native artifact is automatically deleted by this feature.

The feature remains disabled unless explicitly selected; there is no
automatic conversion or activation of hosted customer data.

Run `NEXT_TEST_DATABASE_URL=postgresql://... node portable/render/test-native-vault-pg.mjs`
on a disposable loopback cluster. It creates a real historical legacy capture,
preserves both legacy formats, adds native captures with real attachments,
checks cross-replica idempotency and tenant boundaries, terminates an actual
in-flight PostgreSQL connection, verifies no incomplete rows survive, and
recovers the original invoice, ledger and attachments after restart. The
test also exercises the old-writer fence and refuses corrupted ciphertext.
