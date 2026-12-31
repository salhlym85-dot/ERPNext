# Phase 4 — linked return differential proof

Native reference: real submitted partial stock sales return (1 of 3), purchase return (2 of 10), service return (1 of 2 from the discounted partially paid invoice) on synthetic restored company, with complete rollback after report evidence. Verified original counts unchanged: Sales4 Purchase3 GL23 Payment1 SLE2. Native purchase return first attempt properly rejected mismatched received/accepted/rejected quantities; supplied actual received quantity equal to accepted with zero rejects and reran without bypass.

Actual native outcomes:
- stock sales credit SAR -115 including -15 tax, stock +1 and value +50, closing 8 units/400. Original receivable 345 unchanged; separate credit balance -115.
- stock purchase debit SAR -115 including -15 tax, stock -2 and value -100, closing 6 units/300. Original payable 575 unchanged; separate debit balance -115.
- service partial return after document discount: native mapping retained full SAR100 discount in returned line, net -400 + tax -60 = -460. Source invoice outstanding 735 stays unchanged; separate credit note -460. Do not arbitrarily prorate or automatically allocate the credit; further discounted returns are rejected until tested.
- attempted cumulative sale return 3 when only 2 remained was rejected by the original engine (StockOverReturnError).

Portable SQL linked return implementation persists immutable reference link with quantity and total, checks source fiscal date/authority/policy/quantity and value caps, reverses inventory and GL for bounded same-cost case, preserves original invoice, stores its separate native credit balance. No production document, numbering, ZATCA or legal certification. Fractional returns, mixed valuation, new discounts on notes, repeated discounted returns, allocation/refunds require new native fixtures and implementation.
- 8/8 Node tests PASS, including explicit rollback on injected failure after stock/GL/PLE before return link. Initial two exact comparisons detected negative zero; fixed representation and reran, assertions unchanged.
- Actual local workerd new proof DO: 3 native returns matched GL, tax, stock and outstanding. 24 GL lines and 4 stock moves including prerequisite transactions, credit -460 and original due 735; excess rejected, same IDs replay unchanged. Previous posting proof still PASS. Worker stopped.
- Full Node regression **119/119**; original source tree remains identical. No production, paid service, or public deployment.
