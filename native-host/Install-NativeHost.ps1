param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-p]{32}$')]
    [string[]]$ExtensionId
)

$ErrorActionPreference = "Stop"
$HostName = "com.avd.video_downloader"
$InstallDir = Join-Path $env:LOCALAPPDATA "AVDNativeHost"
$SourceExe = Join-Path $PSScriptRoot "AVDNativeHost.exe"

if (-not (Test-Path $SourceExe)) {
    throw "AVDNativeHost.exe is missing. Download the native-host setup package first."
}

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
$TargetExe = Join-Path $InstallDir "AVDNativeHost.exe"
Copy-Item -Force $SourceExe $TargetExe

$AllowedOrigins = @()
foreach ($Id in $ExtensionId) {
    $AllowedOrigins += "chrome-extension://$Id/"
}
$Manifest = @{
    name = $HostName
    description = "AVD optional FFmpeg stream muxing helper"
    path = $TargetExe
    type = "stdio"
    allowed_origins = $AllowedOrigins
} | ConvertTo-Json -Depth 5

$ManifestPath = Join-Path $InstallDir "com.avd.video_downloader.json"
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($ManifestPath, $Manifest, $Utf8NoBom)

$RegistryPaths = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName",
    "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$HostName"
)
foreach ($RegistryPath in $RegistryPaths) {
    New-Item -Path $RegistryPath -Force | Out-Null
    Set-Item -Path $RegistryPath -Value $ManifestPath
}

Write-Host "AVD Native Host installed for Chrome and Edge."
Write-Host "Configured extension IDs:"
$ExtensionId | ForEach-Object { Write-Host " - $_" }
Write-Host "Install FFmpeg and ensure ffmpeg.exe is in PATH, or set AVD_FFMPEG_PATH."
