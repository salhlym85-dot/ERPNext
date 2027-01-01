# Commercial payments and settlements

Commercial payments are separate from POS checkout and till settlement. The directory reads sealed source documents and actual payment-ledger entries, by company and allowed branch and module. POS sale/credit/tender/settlement IDs are excluded. New ordinary payment requests against POS invoices/credits are refused, while identical historical requests remain replayable.

The payment workspace supports multiple-invoice receipts and disbursements, authorized cash/bank accounts, branch-attributed advances, explicit non-cash credit allocation, and refunds of available credit. The mutation engine remains authoritative for balances, dates, permissions, source relationships and idempotency. Advances join the persistent submission coordinator so uncertain responses do not create a second voucher. No source amounts are changed or deleted.

History, linked voucher evidence, print and CSV support role checks and tenant isolation. The aging report computes outstanding amounts through the selected date from sealed payment-ledger rows; age is measured from the document issue date, not an invented contractual due date. The compose screen uses all posted balances and the server validates the posting date. A report/preview is not a tax invoice. VAT and stock are not posted again by settlements.

The independent branch is not a completed production release. Before integrating it into the published preview, verify all regressions and implement a controlled correction/reversal lifecycle for erroneous posted payments and allocations. Do not permit physical deletion or generic unlinked journal corrections of source-owned entries.
