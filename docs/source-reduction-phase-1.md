# Source reduction phase 1 — six leaf analytics

Audit at 01a1d9a644d6a74cd77556ed662ff5dc5d464c86: 737 definitions (535 DocTypes, 194 Reports, 8 Pages), 4565 matching lines, 4528 translation/changelog matches, 37 other matches. Counts are lines, not unique dependencies. Campaign Efficiency and Lead Owner Efficiency are removed together because the latter imports the former. The three target variance reports remain: they share a helper and a test dependency from Target Detail. No business DocType, ledger, stock, accounting engine, core workflow or permission was removed. No new CSS changes.

Removed source directories and associated tests (only tests of removed features): 30 files, five reports and one page. Cleaned current and legacy navigation. Historical translations/changelog preserved. The post-model-sync patch removes exact standard Report/Page metadata only; the update script builds from the original image and explicitly removes the approved directories before migration, verifies their absence and checks the database metadata. Original port 8080 untouched.

Runtime status: not tested on Docker. Run Update-Preview.ps1 after pulling. The script backs up preview data and blocks startup on failed migration/verification. The removal verification is not a complete accounting regression test. Further regression tests and a fresh install are required before design or further destructive reductions.

Next candidates: target variance reporting (extract shared test fixture before removal), POS and marketing/telephony modules (dependency analysis). Do not delete entire modules merely because their screens are hidden.
