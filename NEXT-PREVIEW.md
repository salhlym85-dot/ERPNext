# NEXT ERP branch preview
The isolated evaluation Worker is built from
`dot/next-portable-free-20261231`, not the production branch.
The exact Cloudflare root configuration is in `wrangler.json`:
build command `yarn run build`, preview command `npx wrangler preview`,
root directory `/`, and branch builds plus Preview URLs enabled in the
linked Worker's Previews Base. Root-level build inputs and the versioned
modern lockfile are committed. See [preview setup and testing](portable/preview/README.md).

After the Cloudflare Preview build, inspect its `/api/version` endpoint
and compare the SHA against the branch commit. It must return
`production: false`. Never substitute a deployment to main for a missing
preview. Only synthetic demo data may be entered in this environment.

Current portable verification includes 158 Node tests, native mixed invoice
and linked note posting, persisted schema v3 migration, and actual local
Workerd preview API checks. The new line-linked note engine has not yet
been wired to the preview UI. Native accounting, security and full ERP
parity are independently gated; this is not a production release.
