# Start a NEW synthetic visual-test site on localhost:8082 only.
# This script never updates the current preview, originals, or existing projects.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$CandidateCompose,
      [ValidatePattern('^[a-z0-9]{1,12}$')][string]$RunId='visual1')
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'Compose-Isolation.ps1')
function Assert-Native([string]$task){if($LASTEXITCODE -ne 0){throw "$task failed ($LASTEXITCODE)"}}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$branch=git -C $repo branch --show-current
Assert-Native 'Identify source branch'
if($branch -notmatch '^dot/next-[a-z0-9-]+$' -and $branch -ne 'sumou-custom'){throw 'Expected a NEXT development branch'}
$dirty=@(git -C $repo status --porcelain);Assert-Native 'Check source clean'
if($dirty.Count){throw 'Uncommitted changes in source'}
$revision=git -C $repo rev-parse --short=12 HEAD
Assert-Native 'Read source revision'
$source=(Resolve-Path -LiteralPath $CandidateCompose).Path
if([IO.Path]::GetFileName($source) -cne "sumou-preview-$revision.yml"){throw 'Expected exact revision candidate Compose file'}
$image="sumou-erp-preview:$revision"
$label=docker image inspect $image --format '{{json .Config.Labels}}'
Assert-Native 'Read candidate image labels'
$labels=$label | ConvertFrom-Json
if($labels.'org.opencontainers.image.revision' -cne $revision){throw 'Candidate image revision not verified'}
$project="sumou-visual-$revision-$RunId"
$context=docker context show
Assert-Native 'Check Docker context'
$endpoint=docker context inspect $context --format '{{.Endpoints.docker.Host}}'
Assert-Native 'Check local Docker endpoint'
if($endpoint -cne 'npipe:////./pipe/dockerDesktopLinuxEngine'){throw 'This preview helper requires the local Docker Desktop Linux engine'}
$null=Get-NextResolvedCompose -Project sumou-preview -Compose $source -AppImage $image
$ports=@(docker ps --format '{{.Ports}}')
Assert-Native 'Check active port bindings'
if($ports -match '(^|[:,])8082->'){throw 'Port 8082 already in use; no existing stack will be stopped'}
$yaml=[IO.File]::ReadAllText($source)
if([regex]::Matches($yaml,'127\.0\.0\.1:8081:8080').Count -ne 1){throw 'Unexpected candidate port'}
$visual=Join-Path (Split-Path -Parent $source) "$project.yml"
if(Test-Path -LiteralPath $visual){throw 'Visual Compose already exists'}
$yaml=$yaml.Replace('127.0.0.1:8081:8080','127.0.0.1:8082:8080')
[IO.File]::WriteAllText($visual,$yaml,[Text.UTF8Encoding]::new($false))
$null=Get-NextResolvedCompose -Project $project -Compose $visual -AppImage $image
Assert-NextDockerOwnership -Project $project -Fresh
$existing=@(docker ps -aq --filter "label=com.docker.compose.project=$project")
Assert-Native 'Check for existing test containers'
if($existing.Count){throw 'Visual project already exists'}
docker compose -p $project -f $visual up -d
Assert-Native 'Start fresh visual test stack'
$create=@(docker compose -p $project -f $visual ps -a -q create-site)
Assert-Native 'Find new site installer'
if($create.Count -ne 1){throw 'Expected a single fresh installer'}
$code=docker wait $create[0]
Assert-Native 'Wait for isolated installation'
if($code -ne '0'){throw 'Fresh site creation failed; preserve evidence'}
$null=Get-NextResolvedCompose -Project $project -Compose $visual -AppImage $image
Assert-NextDockerOwnership -Project $project
# Test markers are set only on the newly created, verified synthetic site.
docker compose -p $project -f $visual exec -T backend bench --site frontend set-config allow_tests True --parse
Assert-Native 'Mark synthetic site as test-only'
docker compose -p $project -f $visual exec -T backend bench --site frontend set-config next_visual_test True --parse
Assert-Native 'Set visual fixture guard'
docker compose -p $project -f $visual exec -T backend bench --site frontend set-config mute_emails True --parse
Assert-Native 'Disable test email'
docker compose -p $project -f $visual exec -T backend bench --site frontend set-config disable_telemetry True --parse
Assert-Native 'Disable test telemetry'
docker compose -p $project -f $visual exec -T backend bench --site frontend execute erpnext.tests.next_visual_fixture.initialize
Assert-Native 'Create isolated visual fixture'
docker compose -p $project -f $visual ps -a
Assert-Native 'Check visual stack'
Write-Output "VISUAL SITE READY (synthetic only): http://127.0.0.1:8082 ; project=$project ; compose=$visual"
