# RFQ PDF regression — fifth run

Operator results for source 24f437806590: 17 of 18 suites PASS; RFQ ran 32 tests, 31 succeeded and test_get_pdf raised one error. Log: Chromium missing; default Chrome-for-Testing download failed to connect. The failure occurs in actual PDF generation, not in an assertion about email campaign removal. No test is skipped or mocked.

Frappe v16.65.0's frappe.utils.print_utils.find_or_download_chromium_executable first resolves the common-site configuration chromium_path using shutil.which. Its bench set-config -g command sets that key. The revised isolated test image installs Debian's chromium-headless-shell and fonts from configured apt repositories during image build, verifies the executable version as frappe, and sets the bench-level path only in the isolated test project's sites volume. The normal ERP preview is not modified by this test-only correction. Apt package availability and browser compatibility must be validated on the operator's Docker image. The same PDF dependency should be provisioned for the actual preview after the test passes. Do not claim functional PDF success from the browser install alone.

Run from PowerShell:
    & 'D:\ERPNext-Custom\deploy\audit\Test-Core.ps1' -RunId rfqfix -Suites 'Request for Quotation'

If script policy prevents invocation, use powershell.exe -NoProfile -ExecutionPolicy Bypass -File "D:\ERPNext-Custom\deploy\audit\Test-Core.ps1" -RunId rfqfix -Suites "Request for Quotation"

Results are written under D:\ERPNext-Custom-audit\regression\sumou-regression-24f437806590-rfqfix. No source, CSS, preview database or prior test project changes.