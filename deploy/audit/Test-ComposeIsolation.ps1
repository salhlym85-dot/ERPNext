# Pure resolved-model tests: no Docker daemon, no real volumes or company data.
param([string]$ResolvedModel='')
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../preview/Compose-Isolation.ps1')
$project='sumou-preview'
$image='sumou-erp-preview:0123456789ab'
$apps=@('backend','configurator','create-site','frontend','queue-long','queue-short','scheduler','websocket')
function New-Model([string]$p=$project,[string]$img=$image) {
    $services=@{}
    foreach($s in $apps) {
        $services[$s]=@{image=$img;networks=@{frappe_network=$null};volumes=@(
            @{type='volume';source='sites';target='/home/frappe/frappe-bench/sites';volume=@{}},
            @{type='volume';source='logs';target='/home/frappe/frappe-bench/logs';volume=@{}}
        )}
    }
    $services.frontend.ports=@(@{host_ip='127.0.0.1';published='8081';target=8080;protocol='tcp'})
    $services.frontend.environment=@{BACKEND='backend:8000';SOCKETIO='websocket:9000';FRAPPE_SITE_NAME_HEADER='frontend'}
    $services.db=@{image='mariadb:11.8';networks=@{frappe_network=$null};volumes=@(@{type='volume';source='db-data';target='/var/lib/mysql'})}
    $services.'redis-cache'=@{image='redis:6.2-alpine';networks=@{frappe_network=$null}}
    $services.'redis-queue'=@{image='redis:6.2-alpine';networks=@{frappe_network=$null};volumes=@(@{type='volume';source='redis-queue-data';target='/data'})}
    $volumes=@{}
    foreach($v in @('sites','logs','db-data','redis-queue-data')) { $volumes[$v]=@{name=$p+'_'+$v} }
    return @{name=$p;services=$services;volumes=$volumes;networks=@{frappe_network=@{name=$p+'_frappe_network';driver='bridge'}}}
}
function Test-Model($m,[string]$p=$project,[string]$img=$image) {
    $obj=($m | ConvertTo-Json -Depth 20) | ConvertFrom-Json
    Assert-NextComposeIsolation -Config $obj -Project $p -AppImage $img
}
$script:count=0
function Pass([string]$label,[scriptblock]$f) {
    & $f; $script:count++; Write-Host "PASS $label"
}
function Reject([string]$label,[scriptblock]$mutate) {
    $m=New-Model
    & $mutate $m
    $denied=$false
    try { Test-Model $m } catch { $denied=$true }
    if (-not $denied) { throw "FAILED should reject: $label" }
    $script:count++; Write-Host "PASS rejects $label"
}
Pass 'valid preview' { Test-Model (New-Model) }
Pass 'valid isolated regression namespace' {
    $p='sumou-regression-0123456789ab-test1'
    $i='sumou-erp-test:0123456789ab-deps2'
    Test-Model (New-Model $p $i) $p $i
}
Pass 'visual project uses separate loopback port 8082' {
    $p='sumou-visual-0123456789ab-first'
    $m=New-Model $p $image
    $m.services.frontend.ports[0].published='8082'
    Test-Model $m $p $image
}
Pass 'reject visual project using existing preview port' {
    $p='sumou-visual-0123456789ab-first'
    $denied=$false
    try {Test-Model (New-Model $p $image) $p $image} catch {$denied=$true}
    if(-not $denied){throw 'Visual stack accepted existing port'}
}
Reject 'wrong project' {param($m) $m.name='erpnext'}
Reject 'external site volume' {param($m) $m.volumes.sites.external=$true}
Reject 'original site volume' {param($m) $m.volumes.sites.name='erpnext_sites'}
Reject 'prefixed but incorrect volume' {param($m) $m.volumes.sites.name='sumou-preview_sites_old'}
Reject 'bind-backed named volume' {param($m) $m.volumes.sites.driver_opts=@{type='none';o='bind';device='/original'}}
Reject 'remote volume driver' {param($m) $m.volumes.sites.driver='nfs'}
Reject 'foreign network' {param($m) $m.networks.frappe_network.name='erpnext_frappe_network'}
Reject 'external network' {param($m) $m.networks.frappe_network.external=$true}
Reject 'missing database' {param($m) $m.services.Remove('db')}
Reject 'service injected' {param($m) $m.services.evil=@{image='alpine'}}
Reject 'container collision' {param($m) $m.services.backend.container_name='erpnext-backend'}
Reject 'host filesystem mount' {param($m) $m.services.backend.volumes[0].type='bind'}
Reject 'wrong volume destination' {param($m) $m.services.backend.volumes[0].target='/etc'}
Reject 'wrong service volume' {param($m) $m.services.backend.volumes[0].source='db-data'}
Reject 'duplicate volume' {param($m) $m.services.backend.volumes[1]=$m.services.backend.volumes[0]}
Reject 'mount subpath' {param($m) $m.services.backend.volumes[0].volume.subpath='other'}
Reject 'host network' {param($m) $m.services.backend.network_mode='host'}
Reject 'privileged service' {param($m) $m.services.backend.privileged=$true}
Reject 'wrong app image' {param($m) $m.services.backend.image='frappe/erpnext:v16.63.0'}
Reject 'wrong DB image' {param($m) $m.services.db.image='other:latest'}
Reject 'original published port' {param($m) $m.services.frontend.ports[0].published='8080'}
Reject 'public interface' {param($m) $m.services.frontend.ports[0].host_ip='0.0.0.0'}
Reject 'published database port' {param($m) $m.services.db.ports=@(@{published='3306';target=3306})}
Reject 'external DB host' {param($m) $m.services.backend.environment=@{DB_HOST='original-db'}}
Reject 'external Redis target' {param($m) $m.services.'queue-long'.environment=@{FRAPPE_REDIS_QUEUE='redis://example.com:6379'}}
Reject 'incorrect site' {param($m) $m.services.frontend.environment.FRAPPE_SITE_NAME_HEADER='production'}
function New-Resource { [pscustomobject]@{Name='sumou-preview_sites';Labels=[pscustomobject]@{'com.docker.compose.project'=$project;'com.docker.compose.volume'='sites'};Options=$null} }
Pass 'resource owned by project' { Assert-NextResourceLabels (New-Resource) $project volume sites }
Pass 'actual Compose 5 bridge defaults' {
    $n=[pscustomobject]@{Name='sumou-preview_frappe_network';Labels=[pscustomobject]@{'com.docker.compose.project'=$project;'com.docker.compose.network'='frappe_network'};Options=[pscustomobject]@{'com.docker.network.enable_ipv4'='true';'com.docker.network.enable_ipv6'='false'};EnableIPv4=$true;EnableIPv6=$false}
    Assert-NextResourceLabels $n $project network frappe_network
    $n.Options.'com.docker.network.enable_ipv6'='true'
    $denied=$false;try {Assert-NextResourceLabels $n $project network frappe_network} catch {$denied=$true};if(-not $denied){throw 'IPv6 profile accepted'}
}
Pass 'reject arbitrary network driver option' {
    $n=[pscustomobject]@{Name='sumou-preview_frappe_network';Labels=[pscustomobject]@{'com.docker.compose.project'=$project;'com.docker.compose.network'='frappe_network'};Options=[pscustomobject]@{'com.docker.network.bridge.name'='other'}}
    $denied=$false;try {Assert-NextResourceLabels $n $project network frappe_network} catch {$denied=$true};if(-not $denied){throw 'Arbitrary network option accepted'}
}
Pass 'reject resource with foreign owner' {
    $r=New-Resource; $r.Labels.'com.docker.compose.project'='erpnext'
    $denied=$false
    try { Assert-NextResourceLabels $r $project volume sites } catch { $denied=$true }
    if (-not $denied) {throw 'Foreign volume accepted'}
}
Pass 'reject resource with incorrect key' {
    $r=New-Resource; $r.Labels.'com.docker.compose.volume'='db-data'
    $denied=$false
    try { Assert-NextResourceLabels $r $project volume sites } catch { $denied=$true }
    if (-not $denied) {throw 'Wrong volume accepted'}
}

# Mock only the daemon-facing observations. This exercises the real ownership
# routine, not a separate reimplementation of its logic.
$script:dockerCase='owned'
function docker {
    $global:LASTEXITCODE=0
    $cmd=$args -join ' '
    switch -Regex ($cmd) {
        '^volume ls -q$' { if($script:dockerCase -ne 'empty'){ 'sumou-preview_sites' }; return }
        '^network ls --format' { if($script:dockerCase -ne 'empty'){ 'sumou-preview_frappe_network' }; return }
        '^volume inspect sumou-preview_sites$' {
            $r=New-Resource
            $r | Add-Member -NotePropertyName Driver -NotePropertyValue 'local'
            if($script:dockerCase -eq 'foreign') {$r.Labels.'com.docker.compose.project'='erpnext'}
            ConvertTo-Json -InputObject @($r) -Depth 10 -Compress
            return
        }
        '^network inspect sumou-preview_frappe_network$' {
            '[{"Name":"sumou-preview_frappe_network","Driver":"bridge","Scope":"local","Options":{},"Labels":{"com.docker.compose.project":"sumou-preview","com.docker.compose.network":"frappe_network"}}]'
            return
        }
        '^ps -aq --filter (volume|network)=' { 'container123'; return }
        '^inspect --format' { if($script:dockerCase -eq 'shared') {'{"com.docker.compose.project":"erpnext"}'} else {'{"com.docker.compose.project":"sumou-preview"}'}; return }
        default { $global:LASTEXITCODE=1; throw "Unexpected mock Docker command" }
    }
}
Pass 'owned Docker resources and consumers' { Assert-NextDockerOwnership -Project $project }
foreach($state in @('foreign','shared')) {
    $script:dockerCase=$state
    Pass "daemon rejects $state resource" {
        $denied=$false
        try {Assert-NextDockerOwnership -Project $project} catch {$denied=$true}
        if(-not $denied){throw 'Unexpected resource acceptance'}
    }
}
$script:dockerCase='owned'
Pass 'fresh mode rejects pre-existing volume' {
    $denied=$false
    try {Assert-NextDockerOwnership -Project $project -Fresh} catch {$denied=$true}
    if(-not $denied){throw 'Fresh mode accepted pre-existing volume'}
}
$script:dockerCase='empty'
Pass 'fresh mode accepts empty resource inventory' {Assert-NextDockerOwnership -Project $project -Fresh}
if($ResolvedModel) {
    Pass 'real Docker Compose resolved official demo configuration' {
        $obj=Get-Content -LiteralPath $ResolvedModel -Raw | ConvertFrom-Json
        Assert-NextComposeIsolation $obj $project $image
    }
}
Write-Host "RESULT $script:count tests PASS (resolved model/labels; daemon queries mocked)"

