# Local preview of the JSON-only phase 1 changes; not a production installer.
[CmdletBinding()]
param([string]$DockerDirectory = 'D:\ERPNext-Docker')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Compose-Isolation.ps1')
function Assert-Native([string]$Task) {
    if ($LASTEXITCODE -ne 0) { throw "$Task failed (exit code $LASTEXITCODE)." }
}
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$base = '316a03a7b660b672b40f23c75c920128a924669e'
$baseImage = 'frappe/erpnext:v16.63.0'
$project = 'sumou-preview'
$branch = git -C $repo branch --show-current
Assert-Native 'Read branch'
if ($branch -ne 'sumou-custom') { throw 'Switch to sumou-custom before running this script.' }
$dirty = @(git -C $repo status --porcelain)
Assert-Native 'Check working tree'
if ($dirty.Count -gt 0) { throw 'Commit or stash local changes before building.' }
$commit = git -C $repo rev-parse --short=12 HEAD
Assert-Native 'Read commit'
$image = "sumou-erp-preview:$commit"
$changes = @(git -C $repo diff --name-status $base HEAD -- erpnext/)
Assert-Native 'Read app changes'
if ($changes.Count -eq 0) { throw 'No app changes found.' }
$paths = @()
foreach ($line in $changes) {
    if ($line -notmatch '^M\t(erpnext/[A-Za-z0-9_/-]+\.json)$') {
        throw "This preview supports modified JSON files only: $line. Use a full custom image build for other changes."
    }
    $paths += $Matches[1]
}
$original = Join-Path $DockerDirectory 'pwd.yml'
if (-not (Test-Path -LiteralPath $original -PathType Leaf)) { throw "Missing $original" }
$yaml = [IO.File]::ReadAllText($original)
$images = [regex]::Matches($yaml, '(?m)^\s*image:\s*frappe/erpnext:[^\s]+')
if ($images.Count -lt 8 -or @($images | Where-Object { $_.Value.Trim() -ne "image: $baseImage" }).Count -gt 0) {
    throw 'Unexpected ERPNext image configuration. No Compose changes made.'
}
if ([regex]::Matches($yaml, '(?m)^\s*-\s*"8080:8080"\s*$').Count -ne 1) {
    throw 'Unexpected frontend port configuration. No Compose changes made.'
}
if ($yaml -match '(?m)^\s*(container_name|external):' -or $yaml -match '(?m)^name:') {
    throw 'Unexpected explicit resource naming. Use the stock pwd.yml for an isolated preview.'
}
docker info --format '{{.ServerVersion}}'
Assert-Native 'Check Docker'
docker image inspect $baseImage --format '{{.Id}}'
Assert-Native 'Check installed ERPNext image'
$existing = @(docker ps -aq --filter "label=com.docker.compose.project=$project")
Assert-Native 'Check preview containers'
if ($existing.Count -gt 0) { throw 'Preview already exists. This first-run script does not replace or migrate an existing preview.' }

$context = Join-Path ([IO.Path]::GetTempPath()) ("sumou-preview-" + [Guid]::NewGuid().ToString('N'))
$overlay = Join-Path $context 'overlay'
New-Item -ItemType Directory -Path $overlay -Force | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)
try {
    foreach ($path in $paths) {
        $source = Join-Path $repo $path
        $destination = Join-Path $overlay $path
        [IO.File]::ReadAllText($source) | ConvertFrom-Json | Out-Null
        New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
        Copy-Item -LiteralPath $source -Destination $destination
    }
    $dockerfile = "FROM $baseImage" + [Environment]::NewLine + "COPY --chown=frappe:frappe overlay/ /home/frappe/frappe-bench/apps/erpnext/" + [Environment]::NewLine
    [IO.File]::WriteAllText((Join-Path $context 'Dockerfile'), $dockerfile, $utf8)
    docker build --tag $image --label "org.opencontainers.image.revision=$commit" $context
    Assert-Native 'Build preview image'
}
finally {
    Remove-Item -LiteralPath $context -Recurse -Force
}
$preview = Join-Path $DockerDirectory 'sumou-preview.yml'
if (Test-Path -LiteralPath $preview) { throw "Preview Compose file already exists: $preview. Inspect it before continuing." }
$yaml = $yaml.Replace($baseImage, $image).Replace('"8080:8080"', '"127.0.0.1:8081:8080"')
[IO.File]::WriteAllText($preview, $yaml, $utf8)
$null=Get-NextResolvedCompose -Project $project -Compose $preview -AppImage $image
Assert-NextDockerOwnership -Project $project -Fresh
docker compose -p $project -f $preview up -d
Assert-Native 'Start preview'
Write-Host 'Preview services started; check create-site logs before signing in.'
Write-Host "docker compose -p $project -f $preview ps -a"
Write-Host "docker compose -p $project -f $preview logs create-site"
Write-Host 'Preview URL: http://localhost:8081'
