# Linked native multi-line return posting (schema v3)

This increment uses the actual three submitted native ERPNext 16.63 / Frappe
16.65 notes captured in `native-multiline-return-reference.json`. Four
originals and three returns reproduce native posted line amounts, tax,
discount, GL and separate PLE note balances, each originating row's stock
valuation, and exact FIFO queue effects.

* Purchase return against a SAR50 receipt after the matching-rate layer is
  exhausted: withdraws SAR60 in stock and debits the SAR10 variance to
  expense; credit note still totals SAR57.50.
* Discounted sales return with two inventory units from original
  row 1 at its actual SAR52.50 outgoing cost, plus fractional service 0.5
  from row 3: restores SAR105 of stock, note totals -SAR260.68.
* Preferred-rate purchase return across two original inventory rows:
  returns -SAR97.75 with two exact stock movements.
* Original invoice outstanding never silently changes. Each note has its
  own negative still-open PLE.

Schema v3 retains all pre-existing note header columns and quantity values
verbatim. Multi-line returns store a NULL header quantity and immutable
`p_return_line` records with original line index and quantity scaled to
six-decimal micro-units. The old document snapshots, GL/PLE, stock and FIFO
rows are unchanged. Migration validates the complete v2 seal and child
snapshots before transactional copying of existing returns and replacing
the seal. Actual v2 fixtures were extracted from commit b0ac584 using the
original v2 engine; tests verify exact historical row parity, reject
tampered historical return data, and prove a failed replacement rolls back.

The posting command accepts only original invoice ID and selected original
row indexes with decimal quantities. Historical prices, tax, policy,
warehouse, and valuation are server-derived. Same-ID replay is immutable;
duplicate indexes, unauthorized policy, excessive aggregate quantity/value,
out-of-period posting, non-whole stock quantities, and fractional or
zero original stock valuation that lacks native proof fail closed. Repeated
discounted returns, mixed stock/service **purchase** notes, non-FIFO
multi-line stock notes and unsupported tax/rounding policies remain gated.
This API is not yet exposed in the hosted preview UI.

Verification: 158 Node tests pass. Workerd proved actual persisted
unversioned → v1 → v2 → v3 migration, 7 native invoice/return documents,
27 journal entries, 12 stock movements, 5 immutable return-line links,
100 concurrent invoice replays and 100 concurrent note replays without
duplication; restart results matched exactly. All previous 2,000 FIFO
movements and branch preview API checks passed.
