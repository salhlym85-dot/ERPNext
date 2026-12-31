# Native linked return amounts and signed rounding

The actual synthetic Frappe 16.65 / ERPNext 16.63 site running on local
MariaDB 11.8.9 submitted three linked notes following the multi-line
invoice fixture. Reproduced twice with exact identical results, including
a rejected excessive return. Run the existing referenced fixture generator
with `NEXT_NATIVE_RETURN_PROOF=1` and an explicit `NEXT_SYNTHETIC_OUTPUT`
only on the isolated synthetic test site.

Native purchase return from a layer originally received at SAR50 when only
SAR60 layers remain: received negative note total SAR57.50, removes SAR60 of
inventory and recognizes SAR10 expense. A subsequent stock/service sales
return: original row 1 qty 2 plus fractional service 0.5, full native
document discount SAR10, net -226.68, tax -34.00, total -260.68; restores
FIFO at original row's average outgoing cost SAR52.50 (105.00). Preferred
purchase return across two rows removes SAR85. Each note retains its
separate PLE; no automatic allocation to original outstanding.
`native-multiline-return-reference.json` contains the actual posted facts,
not portable predictions.

The exact decimal kernel now has a magnitude-return path that applies the
native *signed* half-cent rounding rule to negative amounts. Example:
positive 0.5×33.37 is 16.69, but negative is -16.68. Unit rates remain
positive. The previous single-row note path uses this same kernel. All
four amount tests (three note golden results + explicit half-cent) and
the existing return regressions pass. Multi-line stock/note posting still
requires a separate schema and original-line quantity/cost authorization
proof; this commit **does not enable that posting**.

Verification: 151 Node tests pass, 0 failures/skips; Workerd signed-return
calculation fixture passes all three notes. Native FIFO 2,000-movement,
posted mixed-invoice, legacy migration/restart and isolated branch preview
API tests all pass again. No change to the approved visual assets, root
build configuration, or production/preview activation policy.
