# NEXT portable accounting workspace

The accounting workspace reads sealed posting and manual journals. The general ledger supports server-side filtering, pagination, opening balances, running balances and full matching CSV exports. The journal form posts and reverses through the existing transactional engine; source-owned entries cannot be reversed by the ordinary journal form. Chart hierarchy and presentation classifications are separate from immutable posting identities.

The trial balance, income statement, financial position, VAT source reconciliation, cash movement, equity changes and bank reconciliation are calculated from the same authoritative journal evidence. A selected comparative period is explicit. Presentation policy and classifications are revisioned separately from postings. Unclassified balances, gross cash movements and reconciliation differences are visible, rather than silently guessed. Tax report output is a bookkeeping reconciliation, not a submitted or approved VAT return.

## Review and close

- The selected management reporting basis and comparative period are stored independently of the general ledger. Account presentation and gross cash receipt/payment allocations must reconcile to actual entries.
- Bank statement opening/closing evidence uses user-entered statement references. Cutoff views account for bank and ledger entries matched after the cutoff. This is not independent verification of bank statements.
- Contradictory recorded bank balances block annual close. Missing evidence requires review; the reviewer remains responsible for authentic external evidence. The chosen fiscal reporting framework must agree with a saved reporting basis.
- Fiscal close excludes duplicate closing income/expense movements from period profit. The archive verifies historical reporting policy at the time of close.
- All new presentation and bank evidence is tenant-bound, revisioned, idempotent and append-only. Archive versions 47/48 carry the corresponding evidence without altering historic fiscal data.

## Applicable presentation references

- Saudi SOCPA endorsement: https://socpa.org.sa/SOCPA/files/ba/baae896c-5c72-4cdd-b653-ba6139a48e28.pdf (p.61, transition to IFRS for SMEs third edition for annual periods beginning 1 January 2027, with applicable Saudi modifications).
- IFRS 18: https://www.ifrs.org/issued-standards/list-of-standards/ifrs-18-presentation-and-disclosure-in-financial-statements/
- IFRS for SMEs: https://www.ifrs.org/issued-standards/ifrs-for-smes/
- IAS 7: https://www.ifrs.org/issued-standards/list-of-standards/ias-7-statement-of-cash-flows.html/

The reporting policy is a management selection, not a claim of an audited or IFRS-compliant complete statutory financial statement set. Applicable disclosures, external evidence, accounting judgments and independent professionally reviewed financial statements remain the responsibility of management and its advisers. The implementation does not activate ZATCA transmission.

## Verification

`node --test portable/test/account*.test.mjs portable/test/reporting-policy.test.mjs portable/test/bank-balance.test.mjs`

`NEXT_BROWSER_PROOF=1 node portable/test/workerd/check-accounting-screen.mjs` (requires local Chromium/Workerd runtime). These are isolated synthetic fixtures, not customer production transactions. See tests for exact invariants, including financial close, duplicate requests, historical cutoff, archive recovery, role restrictions and large-ledger pagination.
