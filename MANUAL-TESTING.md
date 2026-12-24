# AVD 2.1 Manual Acceptance Checklist

Automated checks validate the package and parsing logic. Real-browser tests must still be completed on Windows 10/11.

## Chrome

- [ ] Load the unpacked folder from chrome://extensions.
- [ ] Confirm the AVD icon and popup render.
- [ ] Scan a test page containing authorized MP4, MKV, AVI, WebM, MP3, FLAC, AMR, APE and direct VTT/SRT files.
- [ ] Confirm an HTML5 `<track>` caption file appears as a subtitle download.
- [ ] Confirm a page with an HTMLMediaElement MediaKeys object reports protected playback.
- [ ] Confirm multiple file rows are listed and Download starts the browser Save As flow.
- [ ] Check file size on a test origin after approving temporary host permission.
- [ ] Pause, resume and cancel an AVD-created download where the server supports it.
- [ ] Confirm progress, bytes received and estimated speed update.
- [ ] Confirm settings survive closing and reopening the popup.
- [ ] Inspect an unencrypted HLS master/media playlist; confirm quality, alternate audio and subtitle choices.
- [ ] Select an HLS subtitle track and mux it into MP4; verify the output caption track plays.
- [ ] Inspect an unencrypted DASH MPD; confirm audio/video representations and subtitle text tracks appear.
- [ ] Select a DASH subtitle track and mux it into MP4; verify the output caption track plays.
- [ ] Confirm HLS-encrypted and DASH ContentProtection manifests show a protected warning and no mux button.
- [ ] Confirm the local native helper independently refuses encrypted HLS/protected DASH input.
- [ ] Install the optional native host; mux a provider-approved HLS/DASH test stream with FFmpeg.
- [ ] Confirm the native helper refuses localhost/private URLs and reports unsupported codecs.
- [ ] Confirm other browser downloads are not shown in AVD history.

## Microsoft Edge

- [ ] Repeat direct video/audio/subtitle downloads, size lookup, progress and pause/resume/cancel checks at edge://extensions.
- [ ] Test optional site permission prompt.
- [ ] Register the Native Messaging helper with the Edge extension ID and test an authorized unencrypted stream.
- [ ] Confirm no console errors or service-worker failures.

## Packaging and store release

- [ ] Download both Windows CI artifacts and verify their ZIP contents.
- [ ] Test the packaged extension ZIP as an unpacked extension.
- [ ] Test native-host install and uninstall scripts on a clean Windows user profile.
- [ ] Create store screenshots and listing text.
- [ ] Host the privacy summary at a public URL and add a support/contact URL.
- [ ] Complete Chrome Web Store and Edge Add-ons developer verification, policy declarations, and manual review submission.

Do not mark the browser/store items complete until these checks have actually been run and documented.
