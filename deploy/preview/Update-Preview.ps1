# Update only the isolated preview created by Start-Preview.ps1.
[CmdletBinding()]
param([string]$DockerDirectory='D:\ERPNext-Docker',[string]$Site='frontend',[switch]$BuildOnly)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'Compose-Isolation.ps1')
if ($Site -cne 'frontend') { throw 'Preview site must be frontend.' }
function Assert-Native([string]$Task) {
    if ($LASTEXITCODE -ne 0) { throw "$Task failed (exit code $LASTEXITCODE)." }
}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$branch=git -C $repo branch --show-current
Assert-Native 'Read branch'
if ($branch -ne 'sumou-custom' -and (-not $BuildOnly -or $branch -notmatch '^dot/next-[a-z0-9-]+$')) { throw 'Expected sumou-custom or an explicit NEXT build-only feature branch.' }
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
$imageMatches=[regex]::Matches($yaml,'(?m)^\s*image:\s*(sumou-erp-preview:[0-9a-f]{12})\s*$')
$tags=@($imageMatches | ForEach-Object {$_.Groups[1].Value} | Select-Object -Unique)
if ($imageMatches.Count -lt 8 -or $tags.Count -ne 1 -or $yaml -notmatch '"127\.0\.0\.1:8081:8080"') { throw 'Unexpected preview configuration; no change made.' }
$oldImage=$tags[0]
$null=Get-NextResolvedCompose -Project $project -Compose $compose -AppImage $oldImage
Assert-NextDockerOwnership -Project $project
if ($oldImage -eq $image) { Write-Host 'Preview configuration already targets this revision. Check service status.'; exit 0 }
if (-not $BuildOnly) {
    docker compose -p $project -f $compose exec -T backend bench --site $Site list-apps
    Assert-Native 'Check existing preview site'
}
$changes=@(git -C $repo diff --no-renames --name-status $base HEAD -- erpnext/)
Assert-Native 'List changed source files'
$paths=@()
$deleteDirs=@(
    'erpnext/accounts/report/pos_register',
    'erpnext/crm/report/campaign_efficiency',
    'erpnext/crm/report/lead_owner_efficiency',
    'erpnext/crm/report/prospects_engaged_but_not_converted',
    'erpnext/selling/page/sales_funnel',
    'erpnext/selling/report/customer_acquisition_and_loyalty',
    'erpnext/selling/report/sales_partner_target_variance_based_on_item_group',
    'erpnext/selling/report/sales_person_target_variance_based_on_item_group',
    'erpnext/selling/report/territory_target_variance_based_on_item_group',
    'erpnext/crm/doctype/appointment',
    'erpnext/crm/doctype/appointment_booking_settings',
    'erpnext/crm/doctype/appointment_booking_slots',
    'erpnext/crm/doctype/availability_of_slots',
    'erpnext/www/book_appointment',
    'erpnext/crm/doctype/email_campaign',
    'erpnext/crm/doctype/campaign_email_schedule',
    'erpnext/telephony',
    'erpnext/public/js/call_popup'
)
$deleteFiles=@(
    'erpnext/templates/emails/appointment_confirmed.html',
    'erpnext/templates/emails/confirm_appointment.html',
    'erpnext/public/js/telephony.js',
    'erpnext/public/js/templates/call_link.html',
    'erpnext/public/scss/call_popup.scss'
)
foreach($line in $changes) {
    if($line -match '^D\t(erpnext/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.[A-Za-z0-9]+)$') {
        $deleted=$Matches[1]
        $allowed=@($deleteDirs | Where-Object { $deleted.StartsWith($_+'/') })
        if($allowed.Count -ne 1 -and $deleted -notin $deleteFiles) { throw "Unapproved source deletion: $deleted" }
        continue
    }
    if($line -notmatch '^[AM]\t(erpnext/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.(json|js|css|scss|py|txt|svg|ttf|po))$') {
        throw "Unsupported source change: $line"
    }
    $path=$Matches[1]
    if($path -notmatch '\.json$' -and $path -notin @(
        'erpnext/hooks.py',
        'erpnext/patches.txt',
        'erpnext/public/js/sumou_native_desk.js',
        'erpnext/public/js/next_internal_desk.js',
        'erpnext/public/js/next_login.js',
        'erpnext/public/js/next_login_transition.js',
        'erpnext/public/css/next_internal_desk.css',
        'erpnext/public/css/sumou_native_desk.css',
        'erpnext/public/css/next_login.css',
        'erpnext/public/css/next_login_transition.css',
        'erpnext/locale/ar.po',
        'erpnext/public/images/next-theme/next-mark.svg',
        'erpnext/public/images/next-theme/reference-icon0.svg',
        'erpnext/public/images/next-theme/reference-icon1.svg',
        'erpnext/public/images/next-theme/reference-icon2.svg',
        'erpnext/public/images/next-theme/reference-icon3.svg',
        'erpnext/public/images/next-theme/reference-icon4.svg',
        'erpnext/public/images/next-theme/reference-icon5.svg',
        'erpnext/public/images/next-theme/reference-icon6.svg',
        'erpnext/public/images/next-theme/reference-icon7.svg',
        'erpnext/public/images/next-theme/reference-icon8.svg',
        'erpnext/public/images/next-theme/reference-icon9.svg',
        'erpnext/public/images/next-theme/reference-icon10.svg',
        'erpnext/public/images/next-theme/reference-icon11.svg',
        'erpnext/public/images/next-theme/dunes.svg',
        'erpnext/public/images/next-theme/NotoSansArabic-Regular.ttf',
        'erpnext/public/images/next-theme/NotoSansArabic-Bold.ttf',
        'erpnext/public/images/next-theme/fonts.txt',
        'erpnext/tests/next_visual_fixture.py',
        'erpnext/patches/v16_0/remove_sumou_preview_page.py',
        'erpnext/patches/v16_0/remove_sumou_secondary_analytics.py',
        'erpnext/patches/v16_0/remove_sumou_target_reports.py',
        'erpnext/setup/doctype/target_detail/test_target_detail.py',
        'erpnext/patches/v16_0/remove_sumou_appointment_booking.py',
        'erpnext/patches/v16_0/share_assigned_appointments_with_agents.py',
        'erpnext/patches/v16_0/remove_sumou_email_campaign.py',
        'erpnext/crm/doctype/campaign/campaign.py',
        'erpnext/modules.txt',
        'erpnext/crm/utils.py',
        'erpnext/public/js/erpnext.bundle.js',
        'erpnext/public/scss/erpnext.bundle.scss',
        'erpnext/patches/v16_0/update_corrected_cancelled_status.py',
        'erpnext/patches/v16_0/scope_voice_call_settings_to_desk_users.py',
        'erpnext/tests/test_whitelisted_methods_post_only.py',
        'erpnext/tests/test_next_native_capabilities.py',
        'erpnext/patches/v16_0/remove_sumou_telephony.py'
    )) { throw "Source requires full app rebuild: $path" }
    $paths += $path
}
foreach($dir in @($deleteDirs+$deleteFiles)) {
    if(Test-Path -LiteralPath (Join-Path $repo $dir)) { throw "Retired source path still exists: $dir" }
}
if ($paths.Count -eq 0) { throw 'No changed app files found.' }
# Exact runtime references must be gone before building the candidate.
$callRefs=@(git -C $repo grep -n -I -F -e 'erpnext.telephony.' -e 'link_existing_conversations_of_lead' -e 'show_call_popup' -e './call_popup' -e './telephony' -e 'call_link.html' -e 'frappe.templates.call_link' HEAD -- erpnext/ ':(exclude)erpnext/locale/**' ':(exclude)erpnext/change_log/**' ':(exclude)erpnext/patches/**' ':(exclude)erpnext/public/dist/**')
if($LASTEXITCODE -gt 1) { throw 'Telephony reference check failed.' }
if($callRefs.Count) { $callRefs | Write-Output; throw 'Unexpected remaining telephony references; preview unchanged.' }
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
    $dockerfile="FROM $baseImage"+[Environment]::NewLine
    $dockerfile += 'USER root'+[Environment]::NewLine
    $dockerfile += 'RUN apt-get update && apt-get install -y --no-install-recommends chromium-headless-shell fonts-noto-core fonts-liberation && rm -rf /var/lib/apt/lists/*'+[Environment]::NewLine
    $dockerfile += 'USER frappe'+[Environment]::NewLine
    $dockerfile += 'RUN /usr/bin/chromium-headless-shell --version'+[Environment]::NewLine
    $dockerfile += 'COPY --chown=frappe:frappe overlay/ /home/frappe/frappe-bench/apps/erpnext/'+[Environment]::NewLine
    $linuxDirs=@($deleteDirs | ForEach-Object { '/home/frappe/frappe-bench/apps/erpnext/'+$_ })
    $dockerfile += 'RUN rm -rf -- '+($linuxDirs -join ' ') + [Environment]::NewLine
    $linuxFiles=@($deleteFiles | ForEach-Object { '/home/frappe/frappe-bench/apps/erpnext/'+$_ })
    $dockerfile += 'RUN rm -f -- '+($linuxFiles -join ' ')+[Environment]::NewLine
    foreach($dir in @($linuxDirs+$linuxFiles)) { $dockerfile += 'RUN test ! -e '+$dir+[Environment]::NewLine }
    # The official image entrypoint links sites/assets to baked assets at runtime.
    # Rebuild into that same baked directory before stopping existing services.
    $dockerfile += 'RUN set -e; if [ ! -e sites/assets ] && [ ! -L sites/assets ]; then ln -s /home/frappe/frappe-bench/assets sites/assets; fi; test "$(readlink -f sites/assets)" = /home/frappe/frappe-bench/assets; bench build --app erpnext --production --force'+[Environment]::NewLine
    $dockerfile += 'RUN set -e; bundle=$(jq -er ''.["erpnext.bundle.js"]'' assets/assets.json); test -s "sites$bundle"; ! grep -Eq ''erpnext[.]telephony[.]|show_call_popup'' "sites$bundle"'+[Environment]::NewLine
    [IO.File]::WriteAllText((Join-Path $context 'Dockerfile'),$dockerfile,$utf8)
    docker build --tag $image --label "org.opencontainers.image.revision=$commit" $context
    Assert-Native 'Build new preview image'
} finally { Remove-Item -LiteralPath $context -Recurse -Force }
$candidate=Join-Path $DockerDirectory "sumou-preview-$commit.yml"
$backup=Join-Path $DockerDirectory ("sumou-preview-before-"+$oldImage.Split(':')[1]+".yml")
$candidateYaml=$yaml.Replace($oldImage,$image)
# Frappe v16 resolves chromium_path from common_site_config.json. Use the
# Chromium package already baked and smoke-tested in the candidate image,
# not an unpinned browser download during a customer's first print.
$chromeLine='        bench set-config -g chromium_path /usr/bin/chromium-headless-shell;'
if($candidateYaml -notmatch '(?m)^\s*bench set-config -g chromium_path /usr/bin/chromium-headless-shell;\s*$'){
    $anchor='        bench set-config -gp socketio_port $$SOCKETIO_PORT;'
    $matches=[regex]::Matches($candidateYaml,[regex]::Escape($anchor))
    if($matches.Count -ne 1){throw 'Unexpected configurator command; Chromium configuration not applied.'}
    $candidateYaml=$candidateYaml.Replace($anchor,$anchor+[Environment]::NewLine+$chromeLine)
}
[IO.File]::WriteAllText($candidate,$candidateYaml,$utf8)
$null=Get-NextResolvedCompose -Project $project -Compose $candidate -AppImage $image
$null=Get-NextResolvedCompose -Project $project -Compose $compose -AppImage $oldImage
Assert-NextDockerOwnership -Project $project
if ($BuildOnly) {
    Write-Host "Candidate image and Compose validated, no preview services modified: $candidate"
    exit 0
}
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
 # Leave database and Redis running. Check retirement before migration.
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute erpnext.patches.v16_0.remove_sumou_appointment_booking.preflight
if($LASTEXITCODE -ne 0) {
    docker compose -p $project -f $compose up -d --no-deps @services
    throw 'Appointment retirement blocked before migration. Existing preview restarted; review preflight output.'
}
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute erpnext.patches.v16_0.remove_sumou_email_campaign.preflight
if($LASTEXITCODE -ne 0) {
    docker compose -p $project -f $compose up -d --no-deps @services
    throw 'Email campaign retirement blocked before migration. Existing preview restarted; review preflight output.'
}
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute erpnext.patches.v16_0.remove_sumou_telephony.preflight
if($LASTEXITCODE -ne 0) {
    docker compose -p $project -f $compose up -d --no-deps @services
    throw 'Telephony retirement blocked before migration. Existing preview restarted; review preflight output.'
}
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site migrate
if($LASTEXITCODE -ne 0) {
    throw "Migration failed. Preview web/worker services remain stopped; original 8080 is unchanged. Preserve the database and send the migration error. Candidate: $candidate"
}
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site clear-cache
Assert-Native 'Clear preview site cache'
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute erpnext.patches.v16_0.remove_sumou_secondary_analytics.verify
Assert-Native 'Verify retired source and metadata'
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute erpnext.patches.v16_0.remove_sumou_target_reports.verify
Assert-Native 'Verify removed target reports and retained Target Detail'
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute erpnext.patches.v16_0.remove_sumou_appointment_booking.verify
Assert-Native 'Verify retired appointment feature and retained CRM'
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute erpnext.patches.v16_0.remove_sumou_email_campaign.verify
Assert-Native 'Verify retired email campaign feature'
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute erpnext.patches.v16_0.remove_sumou_telephony.verify
Assert-Native 'Verify telephony retirement and rebuilt Desk assets'
docker compose -p $project -f $candidate run --rm --no-deps backend bench set-config -g chromium_path /usr/bin/chromium-headless-shell
Assert-Native 'Configure preview PDF renderer'
docker compose -p $project -f $candidate run --rm --no-deps backend bench --site $Site execute frappe.utils.print_utils.setup_chromium
Assert-Native 'Verify preview PDF renderer'
# Verify or copy reviewed NEXT presentation assets into the shared assets directory.
# Fixed Linux paths have no spaces; avoid embedded quotes in Windows PowerShell 5.1 native arguments.
$assetSync='set -e; for p in js/sumou_native_desk.js js/next_internal_desk.js js/next_login.js js/next_login_transition.js css/sumou_native_desk.css css/next_internal_desk.css css/next_login.css css/next_login_transition.css images/next-theme/next-mark.svg images/next-theme/dunes.svg images/next-theme/reference-icon0.svg images/next-theme/reference-icon1.svg images/next-theme/reference-icon2.svg images/next-theme/reference-icon3.svg images/next-theme/reference-icon4.svg images/next-theme/reference-icon5.svg images/next-theme/reference-icon6.svg images/next-theme/reference-icon7.svg images/next-theme/reference-icon8.svg images/next-theme/reference-icon9.svg images/next-theme/reference-icon10.svg images/next-theme/reference-icon11.svg images/next-theme/NotoSansArabic-Regular.ttf images/next-theme/NotoSansArabic-Bold.ttf images/next-theme/fonts.txt; do src=apps/erpnext/erpnext/public/$p; dst=sites/assets/erpnext/$p; test -f $src; mkdir -p $(dirname $dst); if ! test $src -ef $dst; then cp $src $dst; fi; test -s $dst; done'
docker compose -p $project -f $candidate run --rm --no-deps backend bash -c $assetSync
Assert-Native 'Verify native Desk assets in shared site volume'
Copy-Item -LiteralPath $candidate -Destination $compose -Force
docker compose -p $project -f $compose up -d --no-deps @services
Assert-Native 'Restart updated preview services'
docker compose -p $project -f $compose ps -a
Assert-Native 'Check preview services'
Write-Host "Open http://localhost:8081/desk (hard refresh if necessary)."
Write-Host "Previous Compose file: $backup"
Write-Host "Site backup stored inside preview sites volume; do not delete it."
