# Phase 3: read-only dependency map for whole optional features.
[CmdletBinding()]
param([string]$OutputDirectory='D:\ERPNext-Custom-audit\phase3')
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$revision=git -C $repo rev-parse HEAD
if($LASTEXITCODE -ne 0){throw 'Cannot read revision'}
$dirty=@(git -C $repo status --porcelain)
if($LASTEXITCODE -ne 0 -or $dirty.Count){throw 'Use a clean checkout'}
$files=@(git -C $repo ls-files -- erpnext/)
if($LASTEXITCODE -ne 0){throw 'Cannot list files'}
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$groups=[ordered]@{
  Marketing=@('^erpnext/crm/doctype/(campaign|campaign_email_schedule|email_campaign)/','^erpnext/accounts/doctype/(campaign_item|coupon_code|promotional_scheme[^/]*|loyalty_[^/]*)/')
  Appointment=@('^erpnext/crm/doctype/(appointment|appointment_booking_settings|appointment_booking_slots|availability_of_slots)/','^erpnext/www/book_appointment')
  Telephony=@('^erpnext/telephony/')
  RetailPOS=@('^erpnext/accounts/doctype/(pos_[^/]*|cashier_closing[^/]*)/','^erpnext/(selling|accounts)/page/point_of_sale/','^erpnext/public/js/point-of-sale/')
  Support=@('^erpnext/support/')
  Manufacturing=@('^erpnext/manufacturing/')
}
$index=@()
$refs=New-Object System.Collections.Generic.List[string]
foreach($group in $groups.Keys){
    $regex=($groups[$group] -join '|')
    $owned=@($files | Where-Object {$_ -match $regex})
    $definitions=@($owned | Where-Object {
        $_ -match '/(doctype|report|page)/([^/]+)/([^/]+)\.json$' -and $Matches[2] -eq $Matches[3]
    })
    $owned | Set-Content -LiteralPath (Join-Path $OutputDirectory ($group+'-files.txt')) -Encoding UTF8
    $refs.Add("=== $group ===")
    foreach($path in $definitions){
        $obj=Get-Content -LiteralPath (Join-Path $repo $path) -Raw -Encoding UTF8 | ConvertFrom-Json
        $stem=[IO.Path]::GetFileNameWithoutExtension($path)
        $patterns=@($obj.name,$stem,$stem.Replace('_','-')) | Where-Object {$_} | Select-Object -Unique
        $argsList=@('-C',$repo,'grep','-n','-I','-i','-F')
        foreach($pattern in $patterns){$argsList+=@('-e',$pattern)}
        $argsList+=@('HEAD','--','erpnext/',':(exclude)erpnext/locale/**',':(exclude)erpnext/change_log/**',':(exclude)erpnext/public/dist/**')
        $hits=@(& git @argsList)
        $rc=$LASTEXITCODE
        if($rc -gt 1){throw "grep failed: $path"}
        $outside=@($hits | Where-Object {
            $p=($_ -split ':',4)[1]
            $p -notmatch $regex -and $p -notmatch '\.(po|pot|csv)$'
        })
        $refs.Add("--- $($obj.name) | $path ---")
        foreach($hit in $outside){$refs.Add($hit)}
        $index += [pscustomobject]@{Group=$group;Name=$obj.name;Definition=$path;ExternalLines=$outside.Count;ChildTable=$obj.istable;Submittable=$obj.is_submittable}
    }
}
$index | Export-Csv -LiteralPath (Join-Path $OutputDirectory 'dependencies.csv') -Encoding UTF8 -NoTypeInformation
$refs | Set-Content -LiteralPath (Join-Path $OutputDirectory 'references.txt') -Encoding UTF8
$summary=@("Revision: $revision","Definitions: $($index.Count)","Read-only. Dynamic references may not be detected.")
$summary+=@($index | Group-Object Group | ForEach-Object {"$($_.Name): $($_.Count) definitions; $((($_.Group | Measure-Object ExternalLines -Sum).Sum)) external matching lines"})
$summary | Set-Content -LiteralPath (Join-Path $OutputDirectory 'summary.txt') -Encoding UTF8
$summary | Write-Output
Write-Host "Audit directory: $OutputDirectory"
