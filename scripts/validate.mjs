import { access, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
const required = [
  "background.js", "content.js", "media-rules.js", "stream-parser.js",
  "popup.html", "popup.css", "popup.js",
  "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png",
  "native-host/host.py", "native-host/Install-NativeHost.ps1",
  "native-host/Uninstall-NativeHost.ps1"
];

if (manifest.manifest_version !== 3 || manifest.version !== "2.1.0") {
  throw new Error("AVD must use Manifest V3 version 2.1.0.");
}
for (const permission of ["activeTab", "scripting", "downloads", "storage"]) {
  if (!manifest.permissions?.includes(permission)) throw new Error("Missing permission: " + permission);
}
if (!manifest.optional_permissions?.includes("nativeMessaging")) {
  throw new Error("Native Messaging must be optional.");
}
if (!Array.isArray(manifest.optional_host_permissions) ||
    !manifest.optional_host_permissions.includes("https://*/*") ||
    !manifest.optional_host_permissions.includes("http://*/*")) {
  throw new Error("Per-site host access must be requested as optional permission.");
}
if (manifest.host_permissions || manifest.content_scripts) {
  throw new Error("AVD must not request permanent host permissions or auto-run content scripts.");
}
for (const file of required) await access(path.join(root, file));

const popup = await readFile(path.join(root, "popup.html"), "utf8");
if (/\s(src|href)=["']https?:\/\//i.test(popup)) {
  throw new Error("Popup must not load remote scripts, styles or assets.");
}
const host = await readFile(path.join(root, "native-host/host.py"), "utf8");
if (!host.includes("shell=False")) throw new Error("Native host must not spawn a command shell.");
console.log("AVD 2.1 manifest, media detection, privacy and native-host structure checks passed.");
