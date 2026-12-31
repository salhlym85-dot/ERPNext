# NEXT stock posting pilot

This module runs independently of Frappe and of any local Windows branch.
It has no public HTTP endpoint or production migration. Only provision empty
test bindings. Run npm ci and npm test from migration-checks/d1-cycle (Node 24).

## Contracts

- projection.mjs is deterministic. It accepts whole quantities, integer halalas
  for unit rates and totals, and positive integer posting times. Creation
  order is journal revision order at equal posting times.
- d1.mjs requires one database per company. supply accessFor(identity) from
  trusted server configuration. Do not accept a grant, actor, plan, tenant
  or binding from a client. Each grant contains actor, company, warehouses,
  permissions and plan. Each operation and report has its own grant.
- Command ID is unique within (company, warehouse, item). One stream models one
  item in one warehouse with a single anonymous counterparty subledger per
  document. Payment and refund allocate to a purchase or sale by ref.
  Separate cash and bank amounts are required. Negative due represents credit.
- The original purchase or sale carries the tax engine's amount. Linked returns
  allocate it cumulatively with nearest-halala rounding, half up. For an original outbound cost that changes, its
  returns are recalculated on replay, never accepted from a POS client.
- Each accepted revision stores the command and the debit-positive ledger
  changes in one D1 batch. Conflicting revisions trigger a new replay.
  Audit history is append-only through this service. A reversal excludes the
  original operation from the active projection and journals the differences.
  The close command protects a single stream, not an entire fiscal period.

## Limits

The module replays the whole stream per write. It is for isolated trials only.
No multi-line invoice atomicity, historical FX, serial numbers, external
payments, statutory invoicing or company-wide locking. No production auth
provider is connected. Purchase price variance and partial credit rounding
are proposed policies pending site-level comparison. Numeric reference
checks apply to the supported FIFO prefixes only. Integration checks for
cash, tax allocation, reversals and permissions use synthetic expectations.
