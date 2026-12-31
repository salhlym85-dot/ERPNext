# Equipment rental engine (portable branch)

Daily inclusive-day rental contracts, booking, dispatch, return, cancellation
before dispatch, owned-asset linkage, and actual-return invoicing. The
equipment unit is not a stock item. An independently managed unit may omit a
fixed asset. The billing item must be a non-stock service. Booking and physical
events do not create a financial journal or stock movement. Disposal is
blocked while an owned unit is booked/dispatched or when dated before its
actual return. Rental operations require the accounting/owner role.

Invoice posting is an explicit action after return. The service line uses the
actual number of inclusive days and the exact daily minor-unit rate. The
central invoice engine calculates applicable tax under the configured company
policy. Each contract can create only one linked invoice, atomically with its
immutable source and any project revenue attribution; replay is idempotent.
A credit note from the linked invoice updates the original project's actual
revenue once. Reopen a closed project before posting a linked correction.
Credit notes use the central return limits; a credit does not reopen equipment
occupancy or permit duplicate rental billing. No fictional stock movement.

Archive v25 adds immutable rental tables and verifies historical asset and
project availability, quantity, actual return, financial source, invoice
amount, attribution, and chronology on restore. Previous archive versions
remain readable. The operational rental record and central invoice are
internal documents, not ZATCA-cleared invoices. Actual PDF printing is tested.

Scope deliberately limited to the daily policy: hourly/monthly prices,
partial/progress billing, overtime, maintenance, rental-specific taxes and
external clearance require additional verified engine work. Rental UI comes
after the engine phase; no claim of complete production ERP readiness.
