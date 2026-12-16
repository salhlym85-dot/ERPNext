# Functional regression gate (isolated fresh install)

After applying the latest source update on port 8081, run:
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "D:\ERPNext-Custom\deploy\audit\Test-Core.ps1"

The script reuses the deployed image but creates a different Compose project and new database/site/Redis volumes. It verifies resolved project resource names and rejects existing test data. No frontend port is started; neither existing site is used for test records. It validates installation and nine removed definitions, then executes upstream ERPNext test suites for Target Detail, Quotation, Sales Order, Sales Invoice, Purchase Order, Purchase Receipt, Purchase Invoice, Payment Entry, Journal Entry and Stock Entry. It stops test services at the end without deleting volumes. If rerunning, supply -RunId second (or another unused alphanumeric suffix).

A zero process exit is not proof that a suite ran meaningful tests; review test counts and skipped cases. These are selected upstream tests, not a complete business, browser, permissions, Saudi tax or financial statements acceptance test. Test dependencies in the production image may be incomplete; diagnose errors rather than skipping them. Runtime execution remains unverified until logs are available. No change to CSS.
