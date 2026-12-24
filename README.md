# AVD — Video Downloader

**AVD** is a Manifest V3 browser extension for finding and downloading supported direct video files that a webpage exposes through its HTML `<video>` player.

The initial release is designed for Google Chrome and Microsoft Edge. It uses an on-demand scan: page access is requested only for the active tab after the user opens the extension and presses **Scan This Page**.

## Features

- Detects direct MP4, M4V, MOV, WebM, OGV and OGG video sources.
- Finds sources exposed through HTML `<video>` and `<source>` elements.
- Supports signed direct-file URLs when the path or source MIME type identifies a supported video.
- Shows detected filename and format before download.
- Uses the browser's native Downloads API and Save As dialog.
- Shows recent downloads started by AVD only.
- Keeps page access limited to the current tab with the `activeTab` permission.
- No external server, account, analytics, or URL collection.

## Important limitations

AVD does **not** promise to download every video on every website. It only handles direct, supported video files exposed to the page.

The following are intentionally unsupported:

- DRM-protected or encrypted video.
- Blob URLs and MediaSource playback buffers.
- HLS playlists (M3U8), DASH manifests (MPD), and individual stream segments.
- Login, subscription, paywall, or other access-control bypass.
- Websites that do not expose a direct downloadable file to the page.

AVD does not bypass website restrictions. Download only content you own or are authorized to save, and follow the website's terms and applicable copyright law.

## Install in Chrome

1. Download or clone this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Choose the repository folder containing `manifest.json`.
6. Open a webpage with an eligible direct video.
7. Select the AVD toolbar icon and press **Scan This Page**.
8. Select **Download** beside a detected file and choose its save location.

## Install in Microsoft Edge

1. Open `edge://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Choose the repository folder containing `manifest.json`.
5. Open a supported webpage and use AVD from the toolbar.

## How it works

1. The user opens the AVD popup. The browser grants temporary access to the active tab through `activeTab`.
2. After the user presses **Scan This Page**, AVD injects its local detection scripts into that tab.
3. The detector inspects HTML video and source elements and accepts only HTTP(S) URLs that match the direct-video extension/MIME allowlist.
4. The popup displays the detected file.
5. When the user presses **Download**, the extension service worker re-validates the URL and invokes `chrome.downloads.download()`.
6. AVD stores only the download IDs it initiated so its Recent Downloads list does not enumerate unrelated browser downloads.

The extension does not scrape network traffic, inspect cookies, read page storage, or send media URLs to a remote service.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `activeTab` | Temporary access to the tab where the user invokes AVD. |
| `scripting` | Inject the local detector only after the user presses Scan. |
| `downloads` | Start downloads and display AVD download status. |
| `storage` | Store only the IDs of downloads initiated by AVD. |

No broad host permission is requested.

## Development and tests

Requires Node.js 20 or newer.

```bash
npm run check
npm test
```

The GitHub Actions workflow runs the same checks for pushes and pull requests.

## Project files

```text
.
├── .github/workflows/validate.yml
├── assets/avd-mark.svg
├── background.js
├── content.js
├── manifest.json
├── media-rules.js
├── popup.css
├── popup.html
├── popup.js
├── scripts/validate.mjs
└── tests/rules.test.mjs
```

---

**AVD** · Version 1.0.0
