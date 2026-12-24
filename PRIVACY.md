# AVD Privacy Summary

AVD is a browser extension that scans the active page only after the user presses the Scan button.

## Data handling

- AVD does not operate an account system or remote backend.
- AVD does not transmit browsing history, page content, media URLs, or download history to an AVD server.
- AVD stores only the browser download IDs started by AVD and user-selected local preferences in Chrome/Edge extension storage.
- Direct media URLs are sent to the browser's built-in download manager only after the user selects Download.
- Optional stream analysis fetches the manifest only after the user approves temporary host permission for that website. Requests omit browser credentials.
- The optional native FFmpeg helper receives the selected manifest and rendition URLs only after the user approves Native Messaging access and starts the mux operation.

## Permissions

- activeTab: temporary access to the page the user explicitly scans.
- scripting: inject local detection code after the user presses Scan.
- downloads: start and manage downloads initiated by AVD.
- storage: save AVD settings and IDs of AVD-created downloads.
- Optional host permissions: inspect a chosen HLS/DASH manifest or check a direct file's size after site-specific approval.
- Optional nativeMessaging: connect to the separately installed local FFmpeg helper.

## User controls

Users can remove AVD or clear its extension storage through browser extension settings. AVD does not collect analytics or use advertising trackers.

## Limitations

AVD does not bypass DRM, paywalls, subscriptions, logins, or website access restrictions. Only download media you own or are authorized to save.
