# Fresh, private test stack: never run accounting fixtures on preview or original data.
[CmdletBinding()]
param([string]$DockerDirectory='D:\ERPNext-Docker',[ValidatePattern('^[a-z0-9]{1,12}$')][string]$RunId='first')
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
    docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend set-config allow_tests True --parse
    Assert-Native 'Enable tests on disposable site only'
    $suites=@('Target Detail','Quotation','Sales Order','Sales Invoice','Purchase Order','Purchase Receipt','Purchase Invoice','Payment Entry','Journal Entry','Stock Entry')
    $failed=@()
    foreach($dt in $suites) {
        Write-Host "=== Regression suite: $dt ==="
        docker compose -p $project -f $compose run --rm --no-deps backend bench --site frontend run-tests --app erpnext --doctype $dt
        $rc=$LASTEXITCODE
        if($rc -ne 0) { $failed+=$dt; Write-Warning "Suite returned exit $rc : $dt" }
    }
    if($failed.Count) { throw "Suites with errors: $($failed -join ', ')" }
    Write-Host 'All selected suite commands returned zero. Review actual test counts, skipped tests and assertions before approving.'
} finally {
    docker compose -p $project -f $compose stop
    Write-Host "Test containers stopped; isolated data retained: $project"
}
