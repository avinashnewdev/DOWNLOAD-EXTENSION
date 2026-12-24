(() => {
  "use strict";

  const ALLOWED_EXTENSIONS = new Set([
    "mp4", "m4v", "mov", "webm", "ogv", "ogg"
  ]);

  const BLOCKED_EXTENSIONS = new Set([
    "m3u8", "mpd", "m4s", "ts", "m2ts", "m3u",
    "key", "ism", "isml", "f4m"
  ]);

  const MIME_EXTENSIONS = Object.freeze({
    "video/mp4": "mp4",
    "video/x-m4v": "m4v",
    "video/quicktime": "mov",
    "video/webm": "webm",
    "video/ogg": "ogv",
    "application/ogg": "ogv"
  });

  function sanitizeFilename(input, extension) {
    let name = String(input || "").trim();
    name = name.split(/[\\/]/).pop() || "";
    name = name
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_")
      .replace(/[. ]+$/g, "")
      .trim();

    if (!name || name === "." || name === "..") {
      name = "video";
    }

    if (!/\.[a-z0-9]{2,5}$/i.test(name)) {
      name += "." + extension;
    }

    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
      name = "_" + name;
    }

    return name.slice(0, 180);
  }

  function getDirectMediaInfo(rawUrl, mimeType = "") {
    try {
      const parsed = new URL(String(rawUrl || ""));

      if (
        !["http:", "https:"].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password
      ) {
        return null;
      }

      parsed.hash = "";

      let lastSegment = parsed.pathname.split("/").pop() || "";
      try {
        lastSegment = decodeURIComponent(lastSegment);
      } catch {
        // Keep the encoded segment when it contains malformed escapes.
      }

      const extensionMatch = /\.([a-z0-9]{2,5})$/i.exec(lastSegment);
      const suppliedExtension = extensionMatch
        ? extensionMatch[1].toLowerCase()
        : "";

      if (BLOCKED_EXTENSIONS.has(suppliedExtension)) {
        return null;
      }

      let extension = ALLOWED_EXTENSIONS.has(suppliedExtension)
        ? suppliedExtension
        : "";

      if (!extension) {
        // An unknown extension is not treated as a video, even when a
        // page labels it as one. MIME fallback is only for extensionless URLs.
        if (suppliedExtension) {
          return null;
        }

        const normalizedMime = String(mimeType)
          .split(";")[0]
          .trim()
          .toLowerCase();

        extension = MIME_EXTENSIONS[normalizedMime] || "";
      }

      if (!extension) {
        return null;
      }

      const filename = sanitizeFilename(
        lastSegment || "video",
        extension
      );

      return Object.freeze({
        url: parsed.href,
        filename,
        extension,
        mimeType: String(mimeType || "").split(";")[0].trim().toLowerCase()
      });
    } catch {
      return null;
    }
  }

  globalThis.AVDMediaRules = Object.freeze({
    getDirectMediaInfo,
    sanitizeFilename
  });
})();
