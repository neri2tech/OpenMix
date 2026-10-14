<#
    Find (and optionally close) OpenMix windows left over from an earlier launch.

    Why this exists: run.bat rebuilds the app from source, but a window that is
    already open keeps running the code it was started with. Without this helper
    an operator can end up staring at that older window and conclude that the
    new build "did not show the changes".

    An instance is identified by its window title (the app titles its window
    "OpenMix ..."), with a fallback on the bundle path in the command line so a
    half-started instance is still found.

    Usage:
      powershell -NoProfile -File tools/openmix-instances.ps1          # print count
      powershell -NoProfile -File tools/openmix-instances.ps1 -Close   # close, print count

    Exit code is 0 in both cases; the count goes to stdout so a caller can read it.
#>
param([switch]$Close)

$ErrorActionPreference = 'SilentlyContinue'

function Get-OpenMixInstance {
    $titleMatches = @(Get-Process -Name electron | Where-Object { $_.MainWindowTitle -like 'OpenMix*' })
    if ($titleMatches.Count -gt 0) { return $titleMatches }

    # No titled window (maybe still starting up): fall back to the bundle path in
    # the command line, so a half-started instance is not missed.
    return @(
        Get-CimInstance -ClassName Win32_Process -Filter "Name='electron.exe'" |
            Where-Object { $_.CommandLine -like '*openmix-build*' } |
            ForEach-Object { Get-Process -Id $_.ProcessId }
    )
}

$instances = @(Get-OpenMixInstance)
if ($instances.Count -eq 0) {
    Write-Output 0
    exit 0
}

if (-not $Close) {
    Write-Output $instances.Count
    exit 0
}

# Graceful first: a normal window close lets the app stop its ffmpeg children
# and write its state, exactly as if the operator had clicked the X.
foreach ($instance in $instances) {
    [void]$instance.CloseMainWindow()
}
Start-Sleep -Seconds 3

# Anything still alive is force-closed — the leftover main process plus any
# renderer/gpu children whose command line still points at the old bundle.
Get-CimInstance -ClassName Win32_Process -Filter "Name='electron.exe'" |
    Where-Object { $_.CommandLine -like '*openmix-build*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

Write-Output $instances.Count
exit 0
