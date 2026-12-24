import { readFile, access } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const manifest = JSON.parse(
  await readFile(path.join(root, "manifest.json"), "utf8")
);

const requiredFiles = [
  "background.js",
  "content.js",
  "media-rules.js",
  "popup.html",
  "popup.css",
  "popup.js",
  "assets/avd-mark.svg"
];

if (manifest.manifest_version !== 3) {
  throw new Error("AVD must use Manifest V3.");
}

for (const permission of ["activeTab", "scripting", "downloads", "storage"]) {
  if (!manifest.permissions?.includes(permission)) {
    throw new Error(`Missing required permission: ${permission}`);
  }
}

if (manifest.host_permissions || manifest.content_scripts) {
  throw new Error(
    "AVD must keep page access on-demand through activeTab."
  );
}

if (manifest.background?.service_worker !== "background.js") {
  throw new Error("The background service worker is not configured.");
}

if (manifest.action?.default_popup !== "popup.html") {
  throw new Error("The popup is not configured.");
}

for (const relativePath of requiredFiles) {
  await access(path.join(root, relativePath));
}

const popup = await readFile(path.join(root, "popup.html"), "utf8");
if (/\s(src|href)=["']https?:\/\//i.test(popup)) {
  throw new Error("Popup must not load remote scripts, styles or assets.");
}

console.log("AVD extension structure and Manifest V3 checks passed.");
