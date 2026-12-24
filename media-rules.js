(() => {
  "use strict";

  const ALLOWED_EXTENSIONS = new Set([
    "mp4", "m4v", "mov", "webm", "ogv", "ogg"
  ]);
  const MANIFEST_EXTENSIONS = new Set(["m3u8", "mpd"]);
  const BLOCKED_EXTENSIONS = new Set([
    "m4s", "ts", "m2ts", "m3u", "key", "ism", "isml", "f4m"
  ]);
  const MIME_EXTENSIONS = Object.freeze({
    "video/mp4": "mp4",
    "video/x-m4v": "m4v",
    "video/quicktime": "mov",
    "video/webm": "webm",
    "video/ogg": "ogv",
    "application/ogg": "ogv"
  });

  function safeHttpUrl(rawUrl) {
    try {
      const url = new URL(String(rawUrl || ""));
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
      url.hash = "";
      return url;
    } catch {
      return null;
    }
  }

  function extensionOf(url) {
    let last = url.pathname.split("/").pop() || "";
    try { last = decodeURIComponent(last); } catch {}
    const match = /\.([a-z0-9]{2,5})$/i.exec(last);
    return match ? match[1].toLowerCase() : "";
  }

  function sanitizeFilename(input, extension = "mp4") {
    let name = String(input || "").trim().split(/[\\/]/).pop() || "";
    name = name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_")
      .replace(/[. ]+$/g, "").trim();
    if (!name || name === "." || name === "..") name = "video";
    if (!/\.[a-z0-9]{2,5}$/i.test(name)) name += "." + extension;
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = "_" + name;
    return name.slice(0, 180);
  }

  function classifyMedia(rawUrl, mimeType = "") {
    const url = safeHttpUrl(rawUrl);
    if (!url) return null;
    const extension = extensionOf(url);

    if (MANIFEST_EXTENSIONS.has(extension)) {
      return Object.freeze({
        kind: extension === "m3u8" ? "hls" : "dash",
        url: url.href,
        filename: sanitizeFilename(url.pathname.split("/").pop() || "stream", "mp4"),
        extension
      });
    }
    if (BLOCKED_EXTENSIONS.has(extension)) return null;

    let fileExtension = ALLOWED_EXTENSIONS.has(extension) ? extension : "";
    if (!fileExtension) {
      if (extension) return null;
      const mime = String(mimeType).split(";")[0].trim().toLowerCase();
      fileExtension = MIME_EXTENSIONS[mime] || "";
    }
    if (!fileExtension) return null;

    const rawName = url.pathname.split("/").pop() || "video";
    let decodedName = rawName;
    try { decodedName = decodeURIComponent(rawName); } catch {}
    return Object.freeze({
      kind: "file",
      url: url.href,
      filename: sanitizeFilename(decodedName, fileExtension),
      extension: fileExtension,
      mimeType: String(mimeType || "").split(";")[0].trim().toLowerCase()
    });
  }

  globalThis.AVDMediaRules = Object.freeze({
    safeHttpUrl,
    sanitizeFilename,
    classifyMedia,
    getDirectMediaInfo: classifyMedia
  });
})();
