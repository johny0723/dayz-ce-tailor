param(
    [Parameter(Mandatory=$true)][ValidateSet('start','stop')][string]$Operation,
    [Parameter(Mandatory=$true)][string]$Config,
    [Parameter(Mandatory=$true)][string]$Dzl,
    [string]$Mission
)
$ErrorActionPreference = 'Stop'
$atlasRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\.artifacts')).TrimEnd('\') + '\'
$atlasConfigPath = (Resolve-Path -LiteralPath $Config).Path
if (-not $atlasConfigPath.StartsWith($atlasRoot,[StringComparison]::OrdinalIgnoreCase)) { throw 'Config must be under repository .artifacts.' }
$atlasSettings = Get-Content -LiteralPath $atlasConfigPath -Raw | ConvertFrom-Json
if ($atlasSettings.auto_launch_tray -or $atlasSettings.enable_automation_server) { throw 'Test config must disable tray and automation server.' }
$atlasProjects = [IO.Path]::GetFullPath($atlasSettings.projects_root).TrimEnd('\') + '\'
if (-not $atlasProjects.StartsWith($atlasRoot,[StringComparison]::OrdinalIgnoreCase)) { throw 'Projects must be isolated under .artifacts.' }
$atlasInstanceFile = Join-Path $atlasProjects ('servers\' + $atlasSettings.active_instance + '\.dzl\instance.json')
$atlasInstance = Get-Content -LiteralPath $atlasInstanceFile -Raw | ConvertFrom-Json
foreach ($atlasPath in @($atlasInstance.profiles_path,$atlasInstance.client_profiles_path,$atlasInstance.mission,$atlasInstance.config_name)) {
    if (-not ([IO.Path]::GetFullPath($atlasPath)).StartsWith($atlasProjects,[StringComparison]::OrdinalIgnoreCase)) { throw 'Instance path escapes isolated projects.' }
}
if ($atlasInstance.port -lt 2400 -or $atlasInstance.port -gt 2499 -or @($atlasInstance.mods).Count -ne 0) { throw 'Test requires an isolated port 2400-2499 and no mods.' }
function Assert-NoDzlTray {
    if (@(Get-CimInstance Win32_Process -Filter "Name='dzl-tray.exe'").Count -gt 0) { throw 'Close DZL tray first: --config does not isolate global IPC.' }
    if (@([IO.Directory]::GetFiles('\\.\pipe\') | Where-Object { $_ -match 'dzl-ipc' }).Count -gt 0) { throw 'Global DZL IPC is active; refusing command.' }
}
Assert-NoDzlTray
$atlasProcesses = @(Get-CimInstance Win32_Process -Filter "Name='DayZDiag_x64.exe' OR Name='DayZServer_x64.exe' OR Name='DayZ_x64.exe'")
if ($Operation -eq 'start' -and $atlasProcesses.Count -gt 0) { throw 'A DayZ process already exists; refusing start.' }
if ($Operation -eq 'stop') {
    foreach ($atlasProcess in $atlasProcesses) {
        if (-not $atlasProcess.CommandLine -or -not $atlasProcess.CommandLine.Contains($atlasInstance.profiles_path) -and -not $atlasProcess.CommandLine.Contains($atlasInstance.client_profiles_path)) { throw 'Found an unrelated DayZ process; refusing stop.' }
    }
}
# Fail closed immediately before invoking a CLI with global-IPC behavior.
if ($Mission) {
    if ($Operation -ne 'start') { throw 'Mission selection is only valid for a stopped test start.' }
    $atlasMissionPath = (Resolve-Path -LiteralPath $Mission).Path
    $atlasMissionRoot = [IO.Path]::GetFullPath((Join-Path (Split-Path (Split-Path $atlasInstanceFile)) 'mpmissions')).TrimEnd('\') + '\'
    if (-not $atlasMissionPath.StartsWith($atlasMissionRoot,[StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath (Join-Path $atlasMissionPath 'init.c'))) { throw 'Mission must be a prepared child of this test instance.' }
    $atlasServerText = [IO.File]::ReadAllText($atlasInstance.config_name)
    $atlasTemplatePattern = '(?m)^\s*template\s*=\s*"[^"]*"\s*;'
    if ([regex]::Matches($atlasServerText,$atlasTemplatePattern).Count -ne 1) { throw 'Ambiguous server mission template.' }
    $atlasInstance.mission = $atlasMissionPath
    [IO.File]::WriteAllText($atlasInstanceFile,($atlasInstance | ConvertTo-Json -Depth 20),[Text.UTF8Encoding]::new($false))
    $atlasServerText = [regex]::Replace($atlasServerText,$atlasTemplatePattern,{ param($atlasMatch) '        template = "' + $atlasMissionPath + '";' })
    [IO.File]::WriteAllText($atlasInstance.config_name,$atlasServerText,[Text.UTF8Encoding]::new($false))
}
Assert-NoDzlTray
if ($Operation -eq 'start') { & $Dzl --config $atlasConfigPath start --debug --client }
else { & $Dzl --config $atlasConfigPath stop --client }
if ($LASTEXITCODE -ne 0) { throw "DZL failed with exit code $LASTEXITCODE" }
if ($Operation -eq 'stop') {
    foreach ($atlasProcess in $atlasProcesses) {
        $atlasHandle = Get-Process -Id $atlasProcess.ProcessId -ErrorAction SilentlyContinue
        if ($atlasHandle -and -not $atlasHandle.WaitForExit(30000)) { throw 'Isolated DayZ process did not exit; refusing to proceed.' }
    }
}
