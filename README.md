# AVD — Video & Audio Downloader

**AVD 2.1** is a Manifest V3 extension for Chrome and Microsoft Edge. It detects direct audio/video media exposed through HTML media elements or ordinary download links, manages browser downloads, and can inspect supported non-DRM HLS/DASH manifests.

## What is included

- Direct video: MP4, M4V, MOV, WebM, OGV, MKV, AVI, WMV, FLV, MPEG/MPG, 3GP/3G2, M2V, OGM, DIVX, ASF, MXF and F4V.
- Direct audio: MP3, M4A/M4B, AAC, WAV, FLAC, OPUS, OGA/OGG, WMA, AIFF, MIDI, AMR, APE, AC3/EAC3, CAF, RealAudio, AU, WV, TTA and DSD (DSF/DFF).
- HLS/M3U8 and DASH/MPD manifest inspection for quality and track metadata.
- HLS resolution/rendition, alternate audio and subtitle/caption track selection.
- DASH audio/video representation and text subtitle track selection metadata.
- Direct subtitle/caption downloads: VTT, SRT, ASS/SSA, TTML, SBV, SCC and LRC.
- Protected-stream diagnostics for HLS encryption, DASH ContentProtection and browser EME indicators. Protected media is reported and download controls are withheld.
- Browser Download Manager controls for AVD-created downloads: pause, resume and cancel (subject to server/browser support).
- Download progress, bytes received, total size when available, and estimated speed.
- Optional HEAD size lookup after site-specific host permission.
- Download queue action to start all detected direct files.
- Save As preference, relative download subfolder and dark/light appearance.
- PNG extension icons in 16, 32, 48 and 128 pixels.
- Optional Windows FFmpeg Native Messaging helper for user-authorized unencrypted HLS/DASH muxing.
- Validation, unit tests and Windows ZIP packaging through GitHub Actions.

## Important limits

AVD does not promise to download every video, song or caption on every site. A website may expose no direct source, use blob/MediaSource playback, require private authentication headers, or use unsupported streaming features. Direct audio files are detected from audio elements and ordinary links; segmented streams are supported only when their HLS/DASH manifest is compatible and unencrypted.

AVD intentionally does not:
- Decrypt DRM-protected content or bypass subscription, login or other access controls.
- Extract YouTube videos or YouTube Music tracks from the YouTube player. Use YouTube's official Download option where available, or YouTube Studio to download your own uploads.
- Process HLS encryption keys or protected DASH ContentProtection. When these markers are found, AVD shows a protected-stream warning and disables muxing.
- Extract protected media, cookies, browser storage or private request headers.
- Scrape network traffic or send media URLs to an AVD cloud service.

Only download content you own or are authorized to save. Site terms and copyright law still apply. Some HLS/DASH manifests may parse but fail in FFmpeg because of unsupported codecs, manifest features, CDN behavior or provider restrictions.

## Install the browser extension

1. Download the repository ZIP or clone it.
2. Extract it to a folder.
3. Open chrome://extensions (Chrome) or edge://extensions (Edge).
4. Enable Developer mode.
5. Select Load unpacked and choose the extracted folder containing manifest.json.
6. Open a webpage with an authorized direct audio or video file and click the AVD toolbar icon.
7. Press Scan This Page. Direct audio/video files can be downloaded immediately.

## Stream inspection and FFmpeg helper

1. Click Scan This Page.
2. Find an HLS/M3U8 or DASH/MPD entry and press Analyze manifest.
3. Approve the temporary site-specific host permission requested by the browser.
4. Select an available quality/video representation, audio track and available subtitle/caption track.
5. Install FFmpeg and the optional native host on Windows.
6. Press Mux selected stream and approve the optional Native Messaging permission.

See native-host/README.md for helper installation. The installer needs the AVD extension ID from Chrome and/or Edge. The helper is optional; direct downloads do not need FFmpeg.

## Settings and Download Manager

- Show Save As dialog: asks where to save each direct file.
- Download subfolder: a relative folder below the browser Downloads folder, e.g. AVD.
- Appearance: Dark or Light.
- Download Manager: displays AVD-created downloads and offers browser-supported pause/resume/cancel actions. Speed is an estimate based on recent byte counters; the browser may report unknown total size.

## Permissions

| Permission | Purpose |
|---|---|
| activeTab | Temporary access to the page when the user invokes Scan. |
| scripting | Inject local detector code on demand. |
| downloads | Start and manage AVD-created downloads. |
| storage | Store AVD settings and AVD-created download IDs. |
| Optional host access | Analyze a manifest or issue a HEAD size check after per-site approval. |
| Optional nativeMessaging | Connect to the local FFmpeg helper after user approval. |

AVD does not request permanent host access or automatically run on every website.

## Development

Requires Node.js 20+ and Python 3.10+.

\`\`\`bash
npm run check
npm test
npm run test:native
\`\`\`

GitHub Actions runs validation and tests, builds the Windows Native Host executable and creates:
- AVD-Chrome-Edge-Extension.zip
- AVD-Native-Host-Setup.zip

Download these from the workflow run's Artifacts section. They are CI artifacts, not a signed installer or published store release.

## Store publication

Packaging is automated; publication is not. Chrome Web Store and Microsoft Edge Add-ons submission still require the owner to sign in, complete developer verification, supply listing screenshots and support/privacy URLs, answer policy declarations, and submit for review. Store approval cannot be guaranteed by CI.

See PRIVACY.md and MANUAL-TESTING.md.

---

**AVD** · Version 2.1.0
