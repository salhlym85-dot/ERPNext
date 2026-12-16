# Durable regression evidence

The first run installed the pruned ERPNext image on a clean site and verified all nine retired components. The recovered Frappe logger shows Target Detail initialization and Quotation starting, but contains no final suite results. Docker one-shot containers are automatically removed; the database remaining up does not prove that the run completed or passed.

This runner now writes per-suite stdout and stderr to the Windows filesystem, a results.csv with exit status and reported test counts, and status.txt with start/end events. A zero exit code without recognizable positive test count and OK is UNVERIFIED, not PASS. The terminal prints a short tail when each suite exits; full logs are available while the process is running. Existing test volumes are not deleted. No changes to ERPNext source or the preview image.

If the original terminal still has final results, preserve them first. Otherwise, use a new isolated project:
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "D:\ERPNext-Custom\deploy\audit\Test-Core.ps1" -RunId second

Output: D:\ERPNext-Custom-audit\regression\sumou-regression-6df5f434d928-second (for the current deployed image). A new clean site is installed; the original preview and existing first test project are untouched. Optional -Suites selects a subset (PowerShell array in a PowerShell session). This revision has not been exercised in Windows/Docker yet.
