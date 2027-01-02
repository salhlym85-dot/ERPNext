# Customer purchase order evidence

The sales-order billing forms accept the customer's source purchase order rather than relying only on a typed reference. Uploads are optional and accept any filename extension or claimed file type, including files with no extension. The current recoverable limit is 5 MiB per non-empty file. It is a file-size/quota limit, not a file-type whitelist.

Original bytes are never interpreted as tax invoices, rendered inline, executed, or imported. Files are downloaded as `application/octet-stream` with `Content-Disposition: attachment`, nosniff, sandbox CSP, and the verified SHA-256. Users should treat downloaded external files as untrusted. Server-side tenant isolation, existing sales entitlement and billing-operation permissions, and branch scope apply. File names reject path separators, controls, bidi overrides, and malformed Unicode.

The same mechanism also stores a customer-issued monthly hours timesheet under the distinct `CustomerTimesheet` purpose; a purchase order is `CustomerPO` (the backward-compatible default). It never creates a timesheet. Exact-content deduplication is per order and purpose, so a purchase order cannot satisfy the required timesheet evidence for measured-hour billing. Archive replay verifies nested measured-line evidence IDs against the order, purpose and earlier attachment audit event.

The original customer PO attaches to the existing sales order; its metadata and bytes appear in the opened order and linked commercial invoices. It does not modify pricing, tax, invoice quantities, delivery, or journal posting. The selected file must be durably acknowledged before any fiscal posting request is sent; uncertain upload responses retain the request identity and the same file can be retried. The server deduplicates exact content per order and persists alias request identities; changed payloads under the same request ID are rejected. A full-posted order is locked against new attachments, but exact retries remain readable and idempotent.

`customerPOUploadField(order, flow)` wraps `customerEvidenceUploadField(order, flow, purpose, required)` and is reusable by commercial billing forms. The optional `flow` is one of `trade-invoice`, `service-progress`, or `fulfillment`. The form only continues if `await control.upload(date)` returns `ok:true`; if supplied, its `evidenceId` is validated against the specific sales order before billing. Delivery-only events cannot carry an evidence ID.

Storage uses three additive immutable tables: `w_commercial_evidence`, `w_commercial_evidence_chunk` (384 KiB raw chunks, encoded within SQLite row limits), and `w_commercial_evidence_request`. Integrity is checked at upload, every download, and import. Archive v80 includes all three tables and their chronology, exact metadata/request identity, and bytes. Older archives without evidence restore without the additional tables. File writes reserve capacity for financial postings, and the normal archive capacity triggers govern all stored bytes. Recovery is independently verified before any replay transaction and rechecks each restored row and source order.

## Verification

- `node --test portable/test/commercial-evidence.test.mjs portable/test/commercial-workflow.test.mjs`
- `NEXT_BROWSER_PROOF=1 NEXT_CHROMIUM_BINARY=... node portable/test/workerd/check-commercial-evidence.mjs`

The Workerd fixture uses synthetic files; it checks opaque original Office/ZIP/PDF/unknown/HTML bytes (including the 5 MiB bound), authentication/role isolation, 100 identical retries, SHA-256 and exact download bytes, a committed-but-lost acknowledgement in a real browser, bilingual draft preservation, invoice linkage, mobile width, and encrypted v80 streaming restore to another isolated tenant. No live financial record is used.
