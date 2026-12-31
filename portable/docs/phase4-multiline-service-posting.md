# Multi-line service posting (bounded reference adapter)

The existing `postReferenceInvoice` entry point now accepts `lines`
alongside the original single-item command. All item/UOM classifications come
from the trusted authority; each line may have a different whole-unit rule.
Caller-supplied tax, account, stock, valuation, or quantity-policy overrides
are rejected. Both paths use the same exact calculation, GL projection,
idempotency, transaction, immutable document and PLE persistence.

This additive slice supports positive SAR standard sales/purchase invoices
with service lines, the existing single tax policy and existing shared
income/expense account. No new schema is required for service lines.
Native ERPNext source reviewed: `erpnext/accounts/doctype/sales_invoice/sales_invoice.py`
(`get_gl_entries`, `make_item_gl_entries`);
`erpnext/accounts/doctype/purchase_invoice/purchase_invoice.py`
(`get_gl_entries`, `make_item_gl_entries`);
`erpnext/accounts/general_ledger.py` (`merge_similar_entries`).
Actual captured native **draft** fixtures provide exact per-line, net, tax,
total values. GL expectations for the new multi-line cases follow the
bounded single-account projection; they are synthetic, **not actual native
posted multi-line GL evidence**. No multi-line inventory, multiple income
accounts/dimensions, mixed tax categories or linked multi-line fiscal returns
are enabled.

Validation:
- `node --test portable/test/*.test.mjs`: 142 pass, 0 fail/skipped.
  Eight sales/purchase cases use four native draft golden fixtures,
  including fractional quantities, document discount, tax inclusive, and
  short-cent VAT rounding. Mixed UOM constraints, untrusted fields, replay,
  partial receipt, failure rollback and immutable database restart tested.
- `cd portable/test/workerd && node check-posting-migration.mjs`: actual
  local SQLite DO, eight multi-line docs, 24 GL entries, eight PLE, no stock,
  forced failure rollback, repeated request and restart; all earlier native
  posting and migration checks pass. This is not hosted free-tier proof.

Next: native posted multi-line stock and service golden fixture; versioned
line-level stock ledger migration, then native fiscal returns/controls.
