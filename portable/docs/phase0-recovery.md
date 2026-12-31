# Phase 0 — original source and recovery verification (2026-12-31)

Scope: preserve the original native system, then establish a reference that cannot be confused with the portable candidate. No production deployment, data migration, or change to main.

## Evidence

| Check | Result |
| --- | --- |
| Source reference | `6728cdf253f547742f09a40c1e6166d7900a9cb9` |
| Full Git tree | `603df19e0c29fe95e843751123740e391fa32bb1` |
| Source preservation | independent Git worktree; 5,791 tracked files |
| Full-history Git Bundle | 1,728,080,614 bytes; SHA-256 `3604ECA3BCE2B44BB1781D93B7E2F837AAB3403EA15154ECDF106DB2BF549DDA` |
| Exact native runtime images archive | 3,012,074,496 bytes; SHA-256 104248989BFFD782FE0E595E87EDA30D476BB82E3D23AF71E93B5AFDE7114028; six native runtime/dependency images including HRMS, no site volumes |
| Independent clone/checkout and git fsck | PASS; exact source tree; clean checkout |
| Native image exact file-byte verification | 5,477/5,477 tracked ERPNext runtime files; zero missing or mismatched |
| Existing local site backups | 3 sites × 4 artifacts: DB, public files, private files, site configuration; verified SHA-256 |
| Encrypted independent local copies | 16 artifacts including the reference restore-tested backup; Windows DPAPI CurrentUser, decrypt/readback SHA-256 verified |
| Actual reference recovery | Native Frappe/MariaDB restore to newly created site on fresh volumes; read-only source mount, internal network, zero published ports |
| Recovered data | 1 company, 2,501 items, 1 sales invoice, 1 purchase invoice, 1 quotation, 4 GL entries, 2 payment-ledger entries, 4 File records |
| Financial verification | Same exact account-type/debit/credit outcomes as original synthetic reference |
| Attachment verification | Public and private marker files independently hashed, flags and actual paths match |
| Authorization metadata | User 2, Role 50, Has Role 685, DocPerm 1,523, Custom DocPerm 9; canonical SHA-256 manifests match |
| Actual restored HTTP authentication | PASS; guest invoice read denied, authenticated Administrator can read both submitted invoices and exact totals |

The initial bench backup call was blocked by an upstream cleanup procedure that does not handle subdirectories. Removed **only empty attempt directories created by this task** and used the original BackupGenerator directly, preserving prior backups. Initial restore verification reported a test lookup mismatch because native Frappe appends a six-character hash to filenames. The actual restore had succeeded; source and target names were verified and original SHA-256 values checked on the same restored data, without restoring again.

A source-image proof rebuild initially identified CRLF conversion by Windows Git archive; reran with per-command autocrlf disabled and exact all-file verification passed. The original source and all existing operating sites were left intact.

## Limitations and safeguards

- The original two local sites (8080, 8081) were backed up; both had no posted sales, purchase, quotation, GL or payment ledger entries at the check. The detailed restore proof used the latest **synthetic** native reference, not a live customer database.
- The independent encrypted copies survive accidental removal of Docker volumes but sit on the same physical computer. DPAPI CurrentUser does not alone guarantee restoration following Windows/account loss. For disaster recovery, an independently encrypted off-device copy and user-owned recovery key still need an approved destination and recovery test. Do not expose site configurations or backups publicly.
- No claim of Cloudflare readiness from native tests. New implementation must be deployed on main only after portable engine parity, free-tier verification and staged transition.
