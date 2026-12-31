# POS shift cash drawer transfers

The supervisor can post an actual cash/bank transfer in or out of the
configured cash drawer while its shift is open. The other account must be
a distinct active Asset account with cash or bank control. The shared
accounting Cash Transfer service posts balanced lines atomically with the
immutable drawer record. The source journal and amount/accounts are linked;
a duplicate request replays the same journal. An outflow cannot exceed
accountable physical till cash; the opening count is a physical observation,
not an invented GL opening balance.

Corrections must be exact opposite transfers on the same open shift and
reference the original once. A generic journal reversal or direct reserved
source request is rejected. Closing the shift counts sales cash, cash refunds,
and drawer paid-in/out, without creating a variance journal. Movement totals
are additive only when movements exist, preserving historical v28 close
evidence. Archive v29 replays them in shift audit order with exact journal
source chronology, detects orphan source or unauthorized reversal and
supports older archives. No production tax invoice is asserted.

Actual tests cover supervisor scope, duplicate and concurrent competing
outflows, exact one correction, insufficient cash rollback, journal
reconciliation, closure without new GL, encrypted archive/restart and
two actual A4 PDFs with journal references and expected cash.
