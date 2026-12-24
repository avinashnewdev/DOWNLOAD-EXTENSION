# AVD Optional FFmpeg Native Host

This optional Windows helper is used only for user-authorized, non-DRM HLS/DASH audio/video streams. It is not required for direct audio or video file downloads.

## Requirements

- Windows 10/11 64-bit.
- AVD extension loaded in Chrome or Microsoft Edge.
- FFmpeg installed separately and available as ffmpeg.exe on PATH, or set the AVD_FFMPEG_PATH environment variable.
- Native host package containing AVDNativeHost.exe.

## Install

1. Open chrome://extensions or edge://extensions.
2. Copy the AVD extension ID shown on its card.
3. Open PowerShell in this folder.
4. Run: .\Install-NativeHost.ps1 -ExtensionId YOUR_EXTENSION_ID
5. For two different browser IDs, pass both: .\Install-NativeHost.ps1 -ExtensionId CHROME_ID,EDGE_ID
6. Restart the browser.
7. In AVD, Analyze the non-DRM manifest, choose a rendition, audio track and optional subtitle track, and press Mux selected stream.
8. Approve the optional Native Messaging permission.

## Security boundaries

- The helper only accepts HTTP/HTTPS URLs without embedded credentials.
- Localhost, private, loopback, link-local and other non-public network addresses are rejected.
- Redirect destinations are revalidated.
- Manifest size is capped at 5 MB.
- HLS key encryption and DASH ContentProtection are rejected.
- FFmpeg is launched with a fixed argument list and shell=False; no command shell is used.
- Browser cookies, page storage and private authentication headers are not forwarded.
- Do not use this helper to bypass subscriptions, DRM, paywalls, login restrictions or website rules.

The helper is optional and has not been browser-tested on your PC. For HLS, a selected subtitle rendition is passed as a separate input; for DASH, the selected text representation is mapped from the MPD. MP4 captions are muxed as mov_text. Some providers use manifest features or codecs that FFmpeg may not support; the helper reports those errors instead of attempting DRM workarounds.

## Uninstall

Run .\Uninstall-NativeHost.ps1 in PowerShell.
