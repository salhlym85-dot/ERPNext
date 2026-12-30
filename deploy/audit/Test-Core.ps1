# Fresh, private test stack: never run accounting fixtures on preview or original data.
[CmdletBinding()]
param([string]$DockerDirectory='D:\ERPNext-Docker',[ValidatePattern('^[a-z0-9]{1,12}$')][string]$RunId='first',
    [ValidateSet('Target Detail','Quotation','Sales Order','Sales Invoice','Purchase Order','Purchase Receipt','Purchase Invoice','Payment Entry','Journal Entry','Stock Entry','Lead','Opportunity','Customer','Campaign','Material Request','Request for Quotation','Supplier Quotation','Delivery Note','Bank Transaction','Payment Reconciliation','Bank Reconciliation Tool','Bank Clearance','Stock Reconciliation','Landed Cost Voucher','Item','Warehouse','Asset','Asset Depreciation Schedule','Asset Maintenance','Asset Repair','Project','Timesheet','Subcontracting Order','Subcontracting Receipt','BOM','Work Order','Quality Inspection','Issue','Maintenance Schedule','Maintenance Visit','POS Invoice','POS Opening Entry','POS Closing Entry','Subscription','Budget','Period Closing Voucher','Sales Taxes and Charges Template','Purchase Taxes and Charges Template','Tax Withholding Category','Dunning','Supplier','Contract','Company','Accounting Dimension','Serial and Batch Bundle')][string[]]$Suites=@('Target Detail','Quotation','Sales Order','Sales Invoice','Purchase Order','Purchase Receipt','Purchase Invoice','Payment Entry','Journal Entry','Stock Entry','Lead','Opportunity','Customer','Campaign','Material Request','Request for Quotation','Supplier Quotation','Delivery Note','Bank Transaction','Payment Reconciliation','Bank Reconciliation Tool','Bank Clearance','Stock Reconciliation','Landed Cost Voucher','Item','Warehouse','Asset','Asset Depreciation Schedule','Asset Maintenance','Asset Repair','Project','Timesheet','Subcontracting Order','Subcontracting Receipt','BOM','Work Order','Quality Inspection','Issue','Maintenance Schedule','Maintenance Visit','POS Invoice','POS Opening Entry','POS Closing Entry','Subscription','Budget','Period Closing Voucher','Sales Taxes and Charges Template','Purchase Taxes and Charges Template','Tax Withholding Category','Dunning','Supplier','Contract','Company','Accounting Dimension','Serial and Batch Bundle'))
$ErrorActionPreference='Stop'
function Assert-Native([string]$Task) {
    if ($LASTEXITCODE -ne 0) { throw "$Task failed (exit $LASTEXITCODE)." }
}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$compose=Join-Path $DockerDirectory 'sumou-preview.yml'
if (-not (Test-Path -LiteralPath $compose -PathType Leaf)) { throw 'Preview Compose not found.' }
$yaml=[IO.File]::ReadAllText($compose)
$tags=@([regex]::Matches($yaml,'(?m)^\s*image:\s*(sumou-erp-preview:[0-9a-f]{12})\s*$') | ForEach-Object {$_.Groups[1].Value} | Select-Object -Unique)
if ($tags.Count -ne 1 -or $yaml -notmatch '"127\.0\.0\.1:8081:8080"') { throw 'Unexpected preview Compose configuration.' }
$image=$tags[0]
$revision=$image.Split(':')[1]
$head=git -C $repo rev-parse --short=12 HEAD
Assert-Native 'Read local revision'
# The test runner is a repository-only addition, so the deployed source may be
# the immediate parent. Verify ancestry and unchanged ERPNext source.
git -C $repo merge-base --is-ancestor $revision $head
Assert-Native 'Verify deployed image revision is an ancestor'
$diff=@(git -C $repo diff --name-only $revision $head -- erpnext/)
Assert-Native 'Compare deployed and local ERPNext source'
if ($diff.Count -gt 0) { throw 'Update the preview to the latest ERPNext source before testing.' }
docker image inspect $image --format '{{.Id}}'
Assert-Native 'Check deployed image'
$project="sumou-regression-$revision-$RunId"
# Inspect resolved resource names before creating any containers.
$raw=@(docker compose -p $project -f $compose config --format json)
Assert-Native 'Resolve isolated test stack'
$config=($raw -join [Environment]::NewLine) | ConvertFrom-Json
foreach($group in @($config.volumes,$config.networks)) {
    foreach($property in $group.PSObject.Properties) {
        $resource=$property.Value
        if ($resource.external -or -not $resource.name.StartsWith($project+'_')) {
            throw "Non-isolated resource: $($property.Name)"
        }
    }
}
foreach($name in @('backend','configurator','create-site','db','redis-cache','redis-queue')) {
    $service=$config.services.PSObject.Properties[$name].Value
    if (-not $service -or $service.container_name -or $service.ports) { throw "Unsafe test service: $name" }
    foreach($v in @($service.volumes | Where-Object {$_})) {
        if ($v.type -ne 'volume' -or -not $config.volumes.PSObject.Properties[$v.source]) { throw "Unexpected mount: $name" }
    }
}
$containers=@(docker ps -aq --filter "label=com.docker.compose.project=$project")
Assert-Native 'Check existing test containers'
$volumes=@(docker volume ls -q --filter "label=com.docker.compose.project=$project")
Assert-Native 'Check existing test volumes'
if ($containers.Count -or $volumes.Count) { throw "Test project exists; choose another -RunId. Existing data is not deleted: $project" }
$reportDir=Join-Path (Split-Path -Parent $repo) ("ERPNext-Custom-audit\regression\"+$project)
if(Test-Path -LiteralPath $reportDir) { throw "Report directory already exists: $reportDir" }
New-Item -ItemType Directory -Path $reportDir -Force | Out-Null
$summaryFile=Join-Path $reportDir 'results.csv'
$statusFile=Join-Path $reportDir 'status.txt'
$dockerExe=(Get-Command docker.exe -ErrorAction Stop).Source
"STARTED $([DateTime]::Now.ToString('o')) image=$image" | Set-Content -LiteralPath $statusFile -Encoding UTF8
Write-Host "Persistent test logs: $reportDir"
# Test-only image. The production/preview image remains untouched.
$testImage="sumou-erp-test:$($revision)-deps2"
$buildDir=Join-Path $reportDir 'image'
New-Item -ItemType Directory -Path $buildDir -Force | Out-Null
$dockerfile=@"
FROM $image
USER root
RUN apt-get update && apt-get install -y --no-install-recommends chromium-headless-shell fonts-noto-core fonts-liberation && rm -rf /var/lib/apt/lists/*
USER frappe
RUN /usr/bin/chromium-headless-shell --version
RUN if /home/frappe/frappe-bench/env/bin/python -m pip --version >/dev/null 2>&1; then /home/frappe/frappe-bench/env/bin/python -m pip install --disable-pip-version-check --no-cache-dir freezegun==1.5.5; else uv pip install --python /home/frappe/frappe-bench/env/bin/python freezegun==1.5.5; fi
RUN /home/frappe/frappe-bench/env/bin/python -c 'import freezegun; print(freezegun.__version__)'
"@
[IO.File]::WriteAllText((Join-Path $buildDir 'Dockerfile'),$dockerfile,(New-Object System.Text.UTF8Encoding($false)))
docker build -t $testImage $buildDir
Assert-Native 'Build test-only dependencies'
$testCompose=Join-Path $reportDir 'test-compose.yml'
[IO.File]::WriteAllText($testCompose,$yaml.Replace($image,$testImage),(New-Object System.Text.UTF8Encoding($false)))
$compose=$testCompose
docker compose -p $project -f $compose config --quiet
Assert-Native 'Validate test-only compose'
Write-Host "Isolated project: $project. No web port is started."
try {
    docker compose -p $project -f $compose up -d db redis-cache redis-queue configurator create-site
    Assert-Native 'Create isolated database and site'
    $siteContainer=docker compose -p $project -f $compose ps -a -q create-site
    Assert-Native 'Get site creation container'
    if (-not $siteContainer) { throw 'Missing test site creation container.' }
    $siteExit=docker wait $siteContainer
    Assert-Native 'Wait for fresh site creation'
    docker compose -p $project -f $compose logs create-site
    Assert-Native 'Read fresh site logs'
    if ($siteExit -ne '0') { throw "Fresh test installation failed (exit $siteExit)." }
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend list-apps
    Assert-Native 'Check installed apps'
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend execute erpnext.patches.v16_0.remove_sumou_secondary_analytics.verify
    Assert-Native 'Verify first six removals on fresh site'
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend execute erpnext.patches.v16_0.remove_sumou_target_reports.verify
    Assert-Native 'Verify three target removals on fresh site'
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend execute erpnext.patches.v16_0.remove_sumou_appointment_booking.verify
    Assert-Native 'Verify appointment retirement on fresh site'
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend execute erpnext.patches.v16_0.remove_sumou_email_campaign.verify
    Assert-Native 'Verify email campaign retirement on fresh site'
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend execute erpnext.patches.v16_0.remove_sumou_telephony.verify
    Assert-Native 'Verify telephony retirement and rebuilt assets on fresh site'
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend set-config allow_tests True --parse
    Assert-Native 'Enable tests on disposable site only'
    # Configure the supported Frappe bench-level path instead of downloading a browser during a PDF request.
    docker compose -p $project -f $compose run --rm --no-deps backend bench set-config -g chromium_path /usr/bin/chromium-headless-shell
    Assert-Native 'Configure isolated PDF renderer'
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend execute frappe.utils.print_utils.setup_chromium
    Assert-Native 'Verify Frappe resolves installed Chromium'
    $failed=@()
    $index=0
    foreach($dt in @('NEXT Native Capabilities') + $Suites) {
        $index++
        $slug=('{0:D2}-' -f $index)+$dt.Replace(' ','-').ToLowerInvariant()
        $stdout=Join-Path $reportDir ($slug+'.stdout.txt')
        $stderr=Join-Path $reportDir ($slug+'.stderr.txt')
        $started=[DateTime]::Now
        "START $($started.ToString('o')) $dt" | Add-Content -LiteralPath $statusFile -Encoding UTF8
        Write-Host "=== Regression suite: $dt ==="
        # Persist native stdout and stderr outside Docker, even if the container
        # disappears. Explicitly quote the Compose file and DocType for Windows.
        $selector='--doctype "'+$dt+'"'
        if ($dt -eq 'NEXT Native Capabilities') { $selector='--module erpnext.tests.test_next_native_capabilities' }
        $argLine='compose -p '+$project+' -f "'+$compose+'" run --rm --no-deps -T backend bench --site frontend run-tests --app erpnext '+$selector
        $proc=Start-Process -FilePath $dockerExe -ArgumentList $argLine -NoNewWindow -PassThru -Wait -RedirectStandardOutput $stdout -RedirectStandardError $stderr
        $rc=$proc.ExitCode
        $output=([IO.File]::ReadAllText($stdout))+[Environment]::NewLine+([IO.File]::ReadAllText($stderr))
        $testCounts=@([regex]::Matches($output,'(?im)\bRan\s+(\d+)\s+tests?\b') | ForEach-Object {[int]$_.Groups[1].Value})
        $count=0
        if($testCounts.Count) { $count=($testCounts | Measure-Object -Sum).Sum }
        $state='PASS'
        if($rc -ne 0) { $state='FAIL' }
        elseif($count -le 0 -or $output -notmatch '(?m)^\s*OK\b' -or $output -match '(?im)^\s*(FAILED\b|Traceback \(most recent call last\))') { $state='UNVERIFIED' }
        if($state -ne 'PASS') { $failed+=$dt }
        [pscustomobject]@{Suite=$dt;State=$state;ExitCode=$rc;TestsReported=$count;Started=$started.ToString('o');Finished=[DateTime]::Now.ToString('o');Stdout=$stdout;Stderr=$stderr} | Export-Csv -LiteralPath $summaryFile -NoTypeInformation -Append -Encoding UTF8
        "END $([DateTime]::Now.ToString('o')) $dt state=$state exit=$rc tests=$count" | Add-Content -LiteralPath $statusFile -Encoding UTF8
        Write-Host "$dt : $state (exit $rc, reported tests $count)"
        Get-Content -LiteralPath $stdout -Tail 20
        Get-Content -LiteralPath $stderr -Tail 30
    }
    if($failed.Count) { throw "Failed or unverified suites: $($failed -join ', '). See $reportDir" }
    Write-Host 'All selected suites reported tests and OK. Review skipped cases and full logs before release.'
    "COMPLETED $([DateTime]::Now.ToString('o'))" | Add-Content -LiteralPath $statusFile -Encoding UTF8
} catch {
    "ERROR $([DateTime]::Now.ToString('o')) $($_.Exception.Message)" | Add-Content -LiteralPath $statusFile -Encoding UTF8
    throw
} finally {
    docker compose -p $project -f $compose stop
    Write-Host "Test containers stopped; isolated data retained: $project"
}
