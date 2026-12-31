# Fail closed for the stock single-site local preview layout, not arbitrary
# production Compose files. The resolved model matters, not YAML spelling.
function Assert-NextComposeIsolation {
    param([Parameter(Mandatory)]$Config, [Parameter(Mandatory)][string]$Project,
          [Parameter(Mandatory)][string]$AppImage)
    if ($Project -notmatch '^(sumou-preview|sumou-(regression|visual)-[a-f0-9]{12}-[a-z0-9]{1,12})$' -or
        $Config.name -cne $Project) { throw 'Unexpected Compose project.' }
    $expectedPort=if ($Project -match '^sumou-visual-') {'8082'} else {'8081'}
    $apps=@('backend','configurator','create-site','frontend','queue-long','queue-short','scheduler','websocket')
    $required=@($apps + @('db','redis-cache','redis-queue'))
    $actual=@($Config.services.PSObject.Properties.Name)
    if (Compare-Object $required $actual) { throw 'Unexpected service set.' }
    if ($Config.secrets -or $Config.configs) { throw 'Unexpected Compose secrets/configs.' }
    $resourceSets=@(
        @{Kind='volume'; Group=$Config.volumes; Names=@('sites','logs','db-data','redis-queue-data')},
        @{Kind='network'; Group=$Config.networks; Names=@('frappe_network')}
    )
    foreach ($set in $resourceSets) {
        $names=@($set.Group.PSObject.Properties.Name)
        if (Compare-Object $set.Names $names) { throw "Unexpected $($set.Kind) set." }
        foreach ($name in $set.Names) {
            $value=$set.Group.PSObject.Properties[$name].Value
            if ($value.external -or $value.name -cne ($Project+'_'+$name) -or
                $value.driver_opts -or $value.labels -or @($value.ipam.PSObject.Properties | Where-Object {$_}).Count -or
                $value.attachable -or $value.internal -or $value.enable_ipv6 -or
                $value.enable_ipv4 -eq $false -or
                ($value.driver -and $value.driver -ne $(if ($set.Kind -eq 'volume') {'local'} else {'bridge'}))) {
                throw "Non-isolated $($set.Kind): $name"
            }
        }
    }
    foreach ($name in $required) {
        $service=$Config.services.PSObject.Properties[$name].Value
        foreach ($property in @('container_name','network_mode','pid','ipc','uts','userns_mode',
                                 'privileged','devices','device_cgroup_rules','cap_add','volumes_from',
                                 'external_links','extra_hosts','links','secrets','configs','build',
                                 'develop','profiles','env_file','provider','post_start','pre_stop')) {
            if ($service.PSObject.Properties[$property] -and $service.$property) {
                throw "Unsafe service option: $name/$property"
            }
        }
        if ($name -in $apps -and $service.image -cne $AppImage) { throw "Unexpected app image: $name" }
        if ($name -eq 'db' -and $service.image -notmatch '^mariadb:[0-9][0-9A-Za-z.\-]*$') { throw 'Unexpected database image.' }
        if ($name -in @('redis-cache','redis-queue') -and $service.image -notmatch '^redis:[0-9][0-9A-Za-z.\-]*$') { throw 'Unexpected Redis image.' }
        $networks=@($service.networks.PSObject.Properties.Name)
        if ($networks.Count -ne 1 -or $networks[0] -cne 'frappe_network') { throw "Unexpected network: $name" }
        $network=$service.networks.frappe_network
        if ($network -and ($network.aliases -or $network.ipv4_address -or $network.ipv6_address -or $network.mac_address -or $network.driver_opts)) { throw "Unexpected network attachment: $name" }
        $expected=@{}
        if ($name -in $apps) {
            $expected=@{'sites'='/home/frappe/frappe-bench/sites';'logs'='/home/frappe/frappe-bench/logs'}
        } elseif ($name -eq 'db') { $expected=@{'db-data'='/var/lib/mysql'} }
        elseif ($name -eq 'redis-queue') { $expected=@{'redis-queue-data'='/data'} }
        $mounts=@($service.volumes | Where-Object {$_})
        if ($mounts.Count -ne $expected.Count) { throw "Unexpected mount count: $name" }
        $seen=@{}
        foreach ($mount in $mounts) {
            if ($mount.type -cne 'volume' -or -not $expected.ContainsKey([string]$mount.source) -or
                $mount.target -cne $expected[[string]$mount.source] -or $mount.read_only -or
                $mount.bind -or $mount.tmpfs -or $mount.volume.subpath -or $seen.ContainsKey([string]$mount.source)) {
                throw "Unexpected mount: $name"
            }
            $seen[[string]$mount.source]=$true
        }
        $ports=@($service.ports | Where-Object {$_})
        if ($name -eq 'frontend') {
            if ($ports.Count -ne 1 -or $ports[0].host_ip -cne '127.0.0.1' -or
                [string]$ports[0].published -cne $expectedPort -or [string]$ports[0].target -cne '8080' -or
                $ports[0].protocol -cne 'tcp') { throw "Frontend must use loopback port $expectedPort only." }
        } elseif ($ports.Count) { throw "Unexpected published port: $name" }
        # Prevent explicit external database/queue targets in the resolved environment.
        $env=$service.environment
        foreach ($pair in @(
            @('DB_HOST','db'), @('DB_PORT','3306'), @('REDIS_CACHE','redis-cache:6379'),
            @('REDIS_QUEUE','redis-queue:6379'), @('FRAPPE_REDIS_CACHE','redis://redis-cache:6379'),
            @('FRAPPE_REDIS_QUEUE','redis://redis-queue:6379'), @('BACKEND','backend:8000'),
            @('SOCKETIO','websocket:9000'), @('FRAPPE_SITE_NAME_HEADER','frontend')
        )) {
            if ($env -and $env.PSObject.Properties[$pair[0]] -and [string]$env.($pair[0]) -cne $pair[1]) {
                throw "Unexpected backend target: $name/$($pair[0])"
            }
        }
    }
}
function Get-NextResolvedCompose {
    param([string]$Project,[string]$Compose,[string]$AppImage)
    $raw=@(docker compose -p $Project -f $Compose config --format json)
    if ($LASTEXITCODE -ne 0) { throw 'Compose resolution failed.' }
    $config=($raw -join [Environment]::NewLine) | ConvertFrom-Json
    Assert-NextComposeIsolation -Config $config -Project $Project -AppImage $AppImage
    return $config
}
# A pre-existing resource with an expected name is not sufficient proof of
# ownership. Inspect Docker labels before touching an existing stack.
function Assert-NextResourceLabels {
    param([Parameter(Mandatory)]$Resource,[string]$Project,[string]$Kind,[string]$Key)
    if ($Resource.Name -cne ($Project+'_'+$Key) -or
        $Resource.Labels.'com.docker.compose.project' -cne $Project -or
        $Resource.Labels.("com.docker.compose."+$Kind) -cne $Key) { throw "Resource ownership mismatch: $Kind/$Key" }
    # Compose 5 / Docker Desktop materializes these two default bridge options.
    # Admit only the observed non-shared IPv4 bridge profile; no arbitrary driver options.
    foreach ($option in @($Resource.Options.PSObject.Properties | Where-Object {$_})) {
        if ($Kind -cne 'network' -or -not (
            ($option.Name -ceq 'com.docker.network.enable_ipv4' -and [string]$option.Value -ceq 'true') -or
            ($option.Name -ceq 'com.docker.network.enable_ipv6' -and [string]$option.Value -ceq 'false')
        )) { throw "Unexpected resource driver option: $Kind/$Key" }
    }
    if ($Kind -ceq 'network' -and ($Resource.Internal -or $Resource.Attachable -or $Resource.EnableIPv6 -or $Resource.EnableIPv4 -eq $false)) {
        throw "Unexpected network profile: $Key"
    }
}
function Assert-NextDockerOwnership {
    param([string]$Project,[switch]$Fresh)
    $allVolumes=@(docker volume ls -q)
    if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect Docker volumes.' }
    $allNetworks=@(docker network ls --format '{{.Name}}')
    if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect Docker networks.' }
    foreach ($set in @(@{Kind='volume'; Keys=@('sites','logs','db-data','redis-queue-data'); Actual=$allVolumes},
                        @{Kind='network'; Keys=@('frappe_network'); Actual=$allNetworks})) {
        foreach ($key in $set.Keys) {
            $name=$Project+'_'+$key
            if ($name -notin $set.Actual) { continue }
            if ($Fresh) { throw "Existing resource belongs to an earlier stack: $name" }
            $raw=@(docker $set.Kind inspect $name)
            if ($LASTEXITCODE -ne 0) { throw "Cannot inspect resource: $name" }
            $resource=@(($raw -join [Environment]::NewLine) | ConvertFrom-Json)[0]
            Assert-NextResourceLabels -Resource $resource -Project $Project -Kind $set.Kind -Key $key
            if (($set.Kind -eq 'volume' -and $resource.Driver -cne 'local') -or
                ($set.Kind -eq 'network' -and ($resource.Driver -cne 'bridge' -or $resource.Scope -cne 'local'))) {
                throw "Unexpected resource driver: $name"
            }
            $attached=@(docker ps -aq --filter "$($set.Kind)=$name")
            if ($LASTEXITCODE -ne 0) { throw "Cannot inspect resource consumers: $name" }
            foreach ($id in $attached) {
                # JSON avoids nested-quote loss in Windows PowerShell 5.1 native arguments.
                $labelsRaw=@(docker inspect --format '{{json .Config.Labels}}' $id)
                if ($LASTEXITCODE -ne 0) { throw "Cannot inspect resource consumer: $name" }
                $labels=($labelsRaw -join [Environment]::NewLine) | ConvertFrom-Json
                if ($labels.'com.docker.compose.project' -cne $Project) { throw "Shared resource: $name" }
            }
        }
    }
}
