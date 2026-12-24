"use strict";

(() => {
  const VIDEO_EXTENSIONS = new Set(["mp4", "m4v", "mov", "webm", "ogv", "mkv", "avi", "wmv", "flv", "mpeg", "mpg", "mpe", "3gp", "3g2", "m2v", "ogm", "divx", "asf", "mxf", "f4v"]);
  const AUDIO_EXTENSIONS = new Set([
    "mp3", "m4a", "aac", "wav", "flac", "opus", "oga", "ogg",
    "wma", "aif", "aiff", "mid", "midi", "amr", "ape", "ac3", "eac3",
    "caf", "m4b", "ra", "au", "wv", "tta", "dsf", "dff", "mka", "spx", "voc", "alac"
  ]);
  const SUBTITLE_EXTENSIONS = new Set([
    "vtt", "srt", "ass", "ssa", "ttml", "dfxp", "sbv", "sub", "scc", "lrc", "smi", "sami", "itt", "cap", "stl", "mpl", "pjs"
  ]);
  const ALLOWED_EXTENSIONS = new Set([
    ...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS, ...SUBTITLE_EXTENSIONS
  ]);
  const MANIFEST_EXTENSIONS = new Set(["m3u8", "mpd"]);
  const BLOCKED_EXTENSIONS = new Set([
    "m4s", "ts", "m2ts", "m3u", "key", "ism", "isml", "f4m"
  ]);
  const MIME_EXTENSIONS = Object.freeze({
    "video/mp4": { extension: "mp4", mediaType: "video" },
    "video/x-m4v": { extension: "m4v", mediaType: "video" },
    "video/quicktime": { extension: "mov", mediaType: "video" },
    "video/webm": { extension: "webm", mediaType: "video" },
    "video/ogg": { extension: "ogv", mediaType: "video" },
    "video/x-matroska": { extension: "mkv", mediaType: "video" },
    "video/x-msvideo": { extension: "avi", mediaType: "video" },
    "video/x-ms-wmv": { extension: "wmv", mediaType: "video" },
    "video/x-flv": { extension: "flv", mediaType: "video" },
    "video/mpeg": { extension: "mpeg", mediaType: "video" },
    "video/3gpp": { extension: "3gp", mediaType: "video" },
    "video/3gpp2": { extension: "3g2", mediaType: "video" },
    "video/x-mxf": { extension: "mxf", mediaType: "video" },
    "audio/mpeg": { extension: "mp3", mediaType: "audio" },
    "audio/mp3": { extension: "mp3", mediaType: "audio" },
    "audio/mp4": { extension: "m4a", mediaType: "audio" },
    "audio/x-m4a": { extension: "m4a", mediaType: "audio" },
    "audio/aac": { extension: "aac", mediaType: "audio" },
    "audio/wav": { extension: "wav", mediaType: "audio" },
    "audio/x-wav": { extension: "wav", mediaType: "audio" },
    "audio/vnd.wave": { extension: "wav", mediaType: "audio" },
    "audio/flac": { extension: "flac", mediaType: "audio" },
    "audio/x-flac": { extension: "flac", mediaType: "audio" },
    "audio/ogg": { extension: "ogg", mediaType: "audio" },
    "application/ogg": { extension: "ogg", mediaType: "audio" },
    "audio/opus": { extension: "opus", mediaType: "audio" },
    "audio/webm": { extension: "webm", mediaType: "audio" },
    "audio/x-ms-wma": { extension: "wma", mediaType: "audio" },
    "audio/aiff": { extension: "aiff", mediaType: "audio" },
    "audio/midi": { extension: "midi", mediaType: "audio" },
    "audio/amr": { extension: "amr", mediaType: "audio" },
    "audio/x-ape": { extension: "ape", mediaType: "audio" },
    "audio/ac3": { extension: "ac3", mediaType: "audio" },
    "audio/eac3": { extension: "eac3", mediaType: "audio" },
    "audio/x-caf": { extension: "caf", mediaType: "audio" },
    "audio/x-alac": { extension: "alac", mediaType: "audio" },
    "audio/x-pn-realaudio": { extension: "ra", mediaType: "audio" },
    "audio/basic": { extension: "au", mediaType: "audio" },
    "audio/vnd.wave": { extension: "wav", mediaType: "audio" },
    "text/vtt": { extension: "vtt", mediaType: "subtitle" },
    "application/x-subrip": { extension: "srt", mediaType: "subtitle" },
    "text/srt": { extension: "srt", mediaType: "subtitle" },
    "application/ttml+xml": { extension: "ttml", mediaType: "subtitle" }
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
    name = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
      .replace(/[. ]+$/g, "").trim();
    if (!name || name === "." || name === "..") name = "media";
    if (!/\.[a-z0-9]{2,5}$/i.test(name)) name += "." + extension;
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = "_" + name;
    return name.slice(0, 180);
  }

  function classifyMedia(rawUrl, mimeType = "", mediaHint = "") {
    const url = safeHttpUrl(rawUrl);
    if (!url) return null;
    const extension = extensionOf(url);
    const mime = String(mimeType).split(";")[0].trim().toLowerCase();

    if (MANIFEST_EXTENSIONS.has(extension)) {
      return Object.freeze({
        kind: extension === "m3u8" ? "hls" : "dash",
        mediaType: mime.startsWith("audio/") || mediaHint === "audio" ? "audio" : "video",
        url: url.href,
        filename: sanitizeFilename(url.pathname.split("/").pop() || "stream", "mp4"),
        extension
      });
    }
    if (BLOCKED_EXTENSIONS.has(extension)) return null;

    const mimeInfo = MIME_EXTENSIONS[mime] || null;
    const fileExtension = ALLOWED_EXTENSIONS.has(extension)
      ? extension
      : (!extension && mimeInfo ? mimeInfo.extension : "");
    if (!fileExtension) return null;

    let mediaType;
    if (mime.startsWith("audio/")) mediaType = "audio";
    else if (mime.startsWith("video/")) mediaType = "video";
    else if (mimeInfo?.mediaType) mediaType = mimeInfo.mediaType;
    else if (mediaHint === "audio" || mediaHint === "video") mediaType = mediaHint;
    else if (SUBTITLE_EXTENSIONS.has(fileExtension)) mediaType = "subtitle";
    else mediaType = AUDIO_EXTENSIONS.has(fileExtension) ? "audio" : "video";

    const rawName = url.pathname.split("/").pop() || "media";
    let decodedName = rawName;
    try { decodedName = decodeURIComponent(rawName); } catch {}
    return Object.freeze({
      kind: "file",
      mediaType,
      url: url.href,
      filename: sanitizeFilename(decodedName, fileExtension),
      extension: fileExtension,
      mimeType: mime
    });
  }

  globalThis.AVDMediaRules = Object.freeze({
    safeHttpUrl,
    sanitizeFilename,
    classifyMedia,
    getDirectMediaInfo: classifyMedia
  });
})();
