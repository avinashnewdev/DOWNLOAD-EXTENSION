$ErrorActionPreference = "Stop"
$HostName = "com.avd.video_downloader"
$InstallDir = Join-Path $env:LOCALAPPDATA "AVDNativeHost"
$RegistryPaths = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName",
    "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$HostName"
)
foreach ($RegistryPath in $RegistryPaths) {
    if (Test-Path $RegistryPath) {
        Remove-Item -Path $RegistryPath -Recurse -Force
    }
}
if (Test-Path $InstallDir) {
    Remove-Item -Path $InstallDir -Recurse -Force
}
Write-Host "AVD Native Host registration removed."
