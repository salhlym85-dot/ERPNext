# Read-only source audit. Git and Windows PowerShell 5.1+.
[CmdletBinding()]
param([string]$OutputDirectory)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $OutputDirectory) {
    $OutputDirectory=Join-Path (Split-Path -Parent $repo) 'ERPNext-Custom-audit'
}
$commit=git -C $repo rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Unable to read Git revision.' }
$dirty=@(git -C $repo status --porcelain)
if ($LASTEXITCODE -ne 0) { throw 'Unable to inspect checkout.' }
if ($dirty.Count -gt 0) { throw 'Use a clean committed checkout before auditing.' }
$files=@(git -C $repo ls-files -- erpnext/)
if ($LASTEXITCODE -ne 0) { throw 'Unable to inventory ERPNext files.' }
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$definitions=foreach($path in $files) {
    if ($path -match '^erpnext/([^/]+)/(doctype|page|report)/([^/]+)/([^/]+)\.json$') {
        $module=$Matches[1]; $kind=$Matches[2]; $folder=$Matches[3]; $stem=$Matches[4]
        if ($folder -ne $stem) { continue }
        $obj=Get-Content -LiteralPath (Join-Path $repo $path) -Raw -Encoding UTF8 | ConvertFrom-Json
        [pscustomobject]@{
            Module=$module; Kind=$kind; Name=$obj.name; Path=$path
            Submittable=$obj.is_submittable; ChildTable=$obj.istable
        }
    }
}
$definitions | Sort-Object Module,Kind,Name | Export-Csv -LiteralPath (Join-Path $OutputDirectory 'inventory.csv') -Encoding UTF8 -NoTypeInformation
$targets=@(
    'erpnext/accounts/report/pos_register/pos_register.json',
    'erpnext/crm/report/campaign_efficiency/campaign_efficiency.json',
    'erpnext/crm/report/lead_owner_efficiency/lead_owner_efficiency.json',
    'erpnext/crm/report/prospects_engaged_but_not_converted/prospects_engaged_but_not_converted.json',
    'erpnext/selling/page/sales_funnel/sales_funnel.json',
    'erpnext/selling/report/customer_acquisition_and_loyalty/customer_acquisition_and_loyalty.json',
    'erpnext/selling/report/sales_partner_target_variance_based_on_item_group/sales_partner_target_variance_based_on_item_group.json',
    'erpnext/selling/report/sales_person_target_variance_based_on_item_group/sales_person_target_variance_based_on_item_group.json',
    'erpnext/selling/report/territory_target_variance_based_on_item_group/territory_target_variance_based_on_item_group.json'
)
$summary=New-Object System.Collections.Generic.List[string]
$summary.Add("Revision: $commit")
$summary.Add("Definition count: $(@($definitions).Count)")
$summary.Add('Static references are evidence, not proof of safe deletion.')
$allRefs=New-Object System.Collections.Generic.List[string]
foreach ($target in $targets) {
    $item=$definitions | Where-Object {$_.Path -eq $target} | Select-Object -First 1
    if (-not $item) { $summary.Add("MISSING: $target"); continue }
    $dir=$target.Substring(0,$target.LastIndexOf('/')+1)
    $stem=[IO.Path]::GetFileNameWithoutExtension($target)
    $patterns=@($item.Name,$stem,$stem.Replace('_','-')) | Where-Object {$_} | Select-Object -Unique
    $gitArgs=@('-C',$repo,'grep','-n','-I','-i','-F')
    foreach($pattern in $patterns) { $gitArgs+=@('-e',$pattern) }
    $gitArgs+=@('HEAD','--','erpnext/')
    $hits=@(& git @gitArgs)
    $rc=$LASTEXITCODE
    if ($rc -gt 1) { throw "Git grep failed for $target (exit $rc)." }
    $prefix='HEAD:'+$dir
    $outside=@($hits | Where-Object {-not $_.StartsWith($prefix)})
    $summary.Add("$($item.Name) | outside-folder matching lines: $($outside.Count) | $target")
    $allRefs.Add("=== $($item.Name) ===")
    foreach ($hit in $outside) { $allRefs.Add($hit) }
    $allRefs.Add('')
}
$summary | Set-Content -LiteralPath (Join-Path $OutputDirectory 'summary.txt') -Encoding UTF8
$allRefs | Set-Content -LiteralPath (Join-Path $OutputDirectory 'references.txt') -Encoding UTF8
$summary | Write-Output
Write-Host "Audit files: $OutputDirectory"
