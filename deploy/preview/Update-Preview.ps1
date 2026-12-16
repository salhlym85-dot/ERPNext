# Update only the isolated preview created by Start-Preview.ps1.
[CmdletBinding()]
param([string]$DockerDirectory='D:\ERPNext-Docker',[string]$Site='frontend')
$ErrorActionPreference='Stop'
function Assert-Native([string]$Task) {
    if ($LASTEXITCODE -ne 0) { throw "$Task failed (exit code $LASTEXITCODE)." }
}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$branch=git -C $repo branch --show-current
Assert-Native 'Read branch'
if ($branch -ne 'sumou-custom') { throw 'Expected sumou-custom branch.' }
$dirty=@(git -C $repo status --porcelain)
Assert-Native 'Check working tree'
if ($dirty.Count -gt 0) { throw 'Local checkout has uncommitted changes. No update performed.' }
$commit=git -C $repo rev-parse --short=12 HEAD
Assert-Native 'Read commit'
$base='316a03a7b660b672b40f23c75c920128a924669e'
$baseImage='frappe/erpnext:v16.63.0'
$image="sumou-erp-preview:$commit"
$project='sumou-preview'
$compose=Join-Path $DockerDirectory 'sumou-preview.yml'
if (-not (Test-Path -LiteralPath $compose -PathType Leaf)) { throw 'Existing preview Compose file not found.' }
$yaml=[IO.File]::ReadAllText($compose)
$matches=[regex]::Matches($yaml,'(?m)^\s*image:\s*(sumou-erp-preview:[0-9a-f]{12})\s*$')
$tags=@($matches | ForEach-Object {$_.Groups[1].Value} | Select-Object -Unique)
if ($matches.Count -lt 8 -or $tags.Count -ne 1 -or $yaml -notmatch '"127\.0\.0\.1:8081:8080"') { throw 'Unexpected preview configuration; no change made.' }
$oldImage=$tags[0]
if ($oldImage -eq $image) { Write-Host 'Preview configuration already targets this revision. Check service status.'; exit 0 }
docker compose -p $project -f $compose exec -T backend bench --site $Site list-apps
Assert-Native 'Check existing preview site'
$changes=@(git -C $repo diff --name-status $base HEAD -- erpnext/)
Assert-Native 'List changed source files'
$paths=@()
foreach($line in $changes) {
    if($line -notmatch '^[AM]\t(erpnext/[A-Za-z0-9_/-]+\.(json|js|css|py|txt))
    $paths+=$path
}
if ($paths.Count -eq 0) { throw 'No changed app files found.' }
docker image inspect $baseImage --format '{{.Id}}'
Assert-Native 'Check base image'
$context=Join-Path ([IO.Path]::GetTempPath()) ("sumou-update-"+[Guid]::NewGuid().ToString('N'))
$overlay=Join-Path $context 'overlay'
New-Item -ItemType Directory -Path $overlay -Force | Out-Null
$utf8=New-Object System.Text.UTF8Encoding($false)
try {
    foreach($path in $paths) {
        $src=Join-Path $repo $path
        $dst=Join-Path $overlay $path
        if ($path.EndsWith('.json')) { [IO.File]::ReadAllText($src) | ConvertFrom-Json | Out-Null }
        New-Item -ItemType Directory -Path (Split-Path -Parent $dst) -Force | Out-Null
        Copy-Item -LiteralPath $src -Destination $dst
    }
    $dockerfile="FROM $baseImage"+[Environment]::NewLine+"COPY --chown=frappe:frappe overlay/ /home/frappe/frappe-bench/apps/erpnext/"+[Environment]::NewLine
    [IO.File]::WriteAllText((Join-Path $context 'Dockerfile'),$dockerfile,$utf8)
    docker build --tag $image --label "org.opencontainers.image.revision=$commit" $context
    Assert-Native 'Build new preview image'
} finally { Remove-Item -LiteralPath $context -Recurse -Force }
$candidate=Join-Path $DockerDirectory "sumou-preview-$commit.yml"
$backup=Join-Path $DockerDirectory ("sumou-preview-before-"+$oldImage.Split(':')[1]+".yml")
[IO.File]::WriteAllText($candidate,$yaml.Replace($oldImage,$image),$utf8)
docker compose -p $project -f $candidate config --quiet
Assert-Native 'Validate candidate Compose'
$services=@('frontend','scheduler','queue-long','queue-short','websocket','backend')
# Pause writers before backing up. The backend remains running for the backup command.
docker compose -p $project -f $compose stop frontend scheduler queue-long queue-short websocket
Assert-Native 'Pause preview services'
try {
    docker compose -p $project -f $compose exec -T backend bench --site $Site backup --with-files
    Assert-Native 'Backup preview site'
} catch {
    docker compose -p $project -f $compose up -d --no-deps frontend scheduler queue-long queue-short websocket
    throw
}
Copy-Item -LiteralPath $compose -Destination $backup -Force
docker compose -p $project -f $compose stop backend
Assert-Native 'Stop preview backend'
# Leave database and Redis running. Migrate from the new image, not the old container.
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site migrate
if($LASTEXITCODE -ne 0) {
    throw "Migration failed. Preview web/worker services remain stopped; original 8080 is unchanged. Preserve the database and send the migration error. Candidate: $candidate"
}
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site clear-cache
Assert-Native 'Clear preview site cache'
# Serve the unbundled Desk hooks through the shared sites/assets path.
# The normal Docker asset symlink already resolves to app public; the copy is only
# needed when this preview's assets directory was populated with physical files.
$assetSync='set -e; for p in js/sumou_native_desk.js css/sumou_native_desk.css; do src="apps/erpnext/erpnext/public/$p"; dst="sites/assets/erpnext/$p"; test -f "$src"; mkdir -p "$(dirname "$dst")"; if ! test "$src" -ef "$dst"; then cp "$src" "$dst"; fi; test -s "$dst"; done'
docker compose -p $project -f $candidate run --rm --no-deps backend bash -c $assetSync
Assert-Native 'Verify native Desk assets in shared site volume'
Copy-Item -LiteralPath $candidate -Destination $compose -Force
docker compose -p $project -f $compose up -d --no-deps @services
Assert-Native 'Restart updated preview services'
docker compose -p $project -f $compose ps -a
Assert-Native 'Check preview services'
Write-Host "Open http://localhost:8081/desk/accounts/sales-invoice (hard refresh if necessary)."
Write-Host "Previous Compose file: $backup"
Write-Host "Site backup stored inside preview sites volume; do not delete it."
) {throw "Unsupported source change: $line"}
    $path=$Matches[1]
    if($path -notmatch '\.json
    $paths+=$path
}
if ($paths.Count -eq 0) { throw 'No changed app files found.' }
docker image inspect $baseImage --format '{{.Id}}'
Assert-Native 'Check base image'
$context=Join-Path ([IO.Path]::GetTempPath()) ("sumou-update-"+[Guid]::NewGuid().ToString('N'))
$overlay=Join-Path $context 'overlay'
New-Item -ItemType Directory -Path $overlay -Force | Out-Null
$utf8=New-Object System.Text.UTF8Encoding($false)
try {
    foreach($path in $paths) {
        $src=Join-Path $repo $path
        $dst=Join-Path $overlay $path
        if ($path.EndsWith('.json')) { [IO.File]::ReadAllText($src) | ConvertFrom-Json | Out-Null }
        New-Item -ItemType Directory -Path (Split-Path -Parent $dst) -Force | Out-Null
        Copy-Item -LiteralPath $src -Destination $dst
    }
    $dockerfile="FROM $baseImage"+[Environment]::NewLine+"COPY --chown=frappe:frappe overlay/ /home/frappe/frappe-bench/apps/erpnext/"+[Environment]::NewLine
    [IO.File]::WriteAllText((Join-Path $context 'Dockerfile'),$dockerfile,$utf8)
    docker build --tag $image --label "org.opencontainers.image.revision=$commit" $context
    Assert-Native 'Build new preview image'
} finally { Remove-Item -LiteralPath $context -Recurse -Force }
$candidate=Join-Path $DockerDirectory "sumou-preview-$commit.yml"
$backup=Join-Path $DockerDirectory ("sumou-preview-before-"+$oldImage.Split(':')[1]+".yml")
[IO.File]::WriteAllText($candidate,$yaml.Replace($oldImage,$image),$utf8)
docker compose -p $project -f $candidate config --quiet
Assert-Native 'Validate candidate Compose'
$services=@('frontend','scheduler','queue-long','queue-short','websocket','backend')
# Pause writers before backing up. The backend remains running for the backup command.
docker compose -p $project -f $compose stop frontend scheduler queue-long queue-short websocket
Assert-Native 'Pause preview services'
try {
    docker compose -p $project -f $compose exec -T backend bench --site $Site backup --with-files
    Assert-Native 'Backup preview site'
} catch {
    docker compose -p $project -f $compose up -d --no-deps frontend scheduler queue-long queue-short websocket
    throw
}
Copy-Item -LiteralPath $compose -Destination $backup -Force
docker compose -p $project -f $compose stop backend
Assert-Native 'Stop preview backend'
# Leave database and Redis running. Migrate from the new image, not the old container.
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site migrate
if($LASTEXITCODE -ne 0) {
    throw "Migration failed. Preview web/worker services remain stopped; original 8080 is unchanged. Preserve the database and send the migration error. Candidate: $candidate"
}
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site clear-cache
Assert-Native 'Clear preview site cache'
Copy-Item -LiteralPath $candidate -Destination $compose -Force
docker compose -p $project -f $compose up -d --no-deps @services
Assert-Native 'Restart updated preview services'
docker compose -p $project -f $compose ps -a
Assert-Native 'Check preview services'
Write-Host "Open http://localhost:8081/desk/sumou-workspace (hard refresh if necessary)."
Write-Host "Previous Compose file: $backup"
Write-Host "Site backup stored inside preview sites volume; do not delete it."
 -and $path -notin @('erpnext/hooks.py','erpnext/patches.txt','erpnext/public/js/sumou_native_desk.js','erpnext/public/css/sumou_native_desk.css','erpnext/patches/v16_0/remove_sumou_preview_page.py')) {throw "Source requires full app rebuild: $path"}
    $paths+=$path
}
if ($paths.Count -eq 0) { throw 'No changed app files found.' }
docker image inspect $baseImage --format '{{.Id}}'
Assert-Native 'Check base image'
$context=Join-Path ([IO.Path]::GetTempPath()) ("sumou-update-"+[Guid]::NewGuid().ToString('N'))
$overlay=Join-Path $context 'overlay'
New-Item -ItemType Directory -Path $overlay -Force | Out-Null
$utf8=New-Object System.Text.UTF8Encoding($false)
try {
    foreach($path in $paths) {
        $src=Join-Path $repo $path
        $dst=Join-Path $overlay $path
        if ($path.EndsWith('.json')) { [IO.File]::ReadAllText($src) | ConvertFrom-Json | Out-Null }
        New-Item -ItemType Directory -Path (Split-Path -Parent $dst) -Force | Out-Null
        Copy-Item -LiteralPath $src -Destination $dst
    }
    $dockerfile="FROM $baseImage"+[Environment]::NewLine+"COPY --chown=frappe:frappe overlay/ /home/frappe/frappe-bench/apps/erpnext/"+[Environment]::NewLine
    [IO.File]::WriteAllText((Join-Path $context 'Dockerfile'),$dockerfile,$utf8)
    docker build --tag $image --label "org.opencontainers.image.revision=$commit" $context
    Assert-Native 'Build new preview image'
} finally { Remove-Item -LiteralPath $context -Recurse -Force }
$candidate=Join-Path $DockerDirectory "sumou-preview-$commit.yml"
$backup=Join-Path $DockerDirectory ("sumou-preview-before-"+$oldImage.Split(':')[1]+".yml")
[IO.File]::WriteAllText($candidate,$yaml.Replace($oldImage,$image),$utf8)
docker compose -p $project -f $candidate config --quiet
Assert-Native 'Validate candidate Compose'
$services=@('frontend','scheduler','queue-long','queue-short','websocket','backend')
# Pause writers before backing up. The backend remains running for the backup command.
docker compose -p $project -f $compose stop frontend scheduler queue-long queue-short websocket
Assert-Native 'Pause preview services'
try {
    docker compose -p $project -f $compose exec -T backend bench --site $Site backup --with-files
    Assert-Native 'Backup preview site'
} catch {
    docker compose -p $project -f $compose up -d --no-deps frontend scheduler queue-long queue-short websocket
    throw
}
Copy-Item -LiteralPath $compose -Destination $backup -Force
docker compose -p $project -f $compose stop backend
Assert-Native 'Stop preview backend'
# Leave database and Redis running. Migrate from the new image, not the old container.
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site migrate
if($LASTEXITCODE -ne 0) {
    throw "Migration failed. Preview web/worker services remain stopped; original 8080 is unchanged. Preserve the database and send the migration error. Candidate: $candidate"
}
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site clear-cache
Assert-Native 'Clear preview site cache'
Copy-Item -LiteralPath $candidate -Destination $compose -Force
docker compose -p $project -f $compose up -d --no-deps @services
Assert-Native 'Restart updated preview services'
docker compose -p $project -f $compose ps -a
Assert-Native 'Check preview services'
Write-Host "Open http://localhost:8081/desk/sumou-workspace (hard refresh if necessary)."
Write-Host "Previous Compose file: $backup"
Write-Host "Site backup stored inside preview sites volume; do not delete it."
