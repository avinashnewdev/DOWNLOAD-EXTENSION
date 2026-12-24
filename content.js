"use strict";

(() => {
  if (globalThis.__AVD_CONTENT_READY__) return;
  globalThis.__AVD_CONTENT_READY__ = true;

  function scanPage() {
    const files = new Map();
    const streams = new Map();
    const players = Array.from(document.querySelectorAll("video, audio"));
    let unsupportedCount = 0;
    let protectedPlayerCount = 0;

    players.forEach((player, index) => {
      const mediaHint = player.tagName.toLowerCase() === "audio" ? "audio" : "video";
      const hasMediaKeys = Boolean(player.mediaKeys);
      if (hasMediaKeys) protectedPlayerCount++;
      const candidates = [];
      if (player.currentSrc) candidates.push({ url: player.currentSrc, mimeType: "" });
      const ownSrc = player.getAttribute("src");
      if (ownSrc) candidates.push({ url: player.src || ownSrc, mimeType: player.getAttribute("type") || "" });
      player.querySelectorAll("source").forEach(source => {
        const url = source.src || source.getAttribute("src");
        if (url) candidates.push({ url, mimeType: source.type || "" });
      });

      let supported = 0;
      for (const candidate of candidates) {
        const item = globalThis.AVDMediaRules.classifyMedia(candidate.url, candidate.mimeType, mediaHint);
        if (!item) continue;
        supported++;
        const title = (player.getAttribute("title") ||
          player.getAttribute("aria-label") || document.title ||
          (mediaHint === "audio" ? "Audio " : "Video ") + (index + 1))
          .trim().slice(0, 120);
        if (item.kind === "file") {
          if (!files.has(item.url)) files.set(item.url, {
            ...item, title, protectedPlayback: hasMediaKeys,
            width: mediaHint === "video" ? player.videoWidth || null : null,
            height: mediaHint === "video" ? player.videoHeight || null : null
          });
          else if (hasMediaKeys) files.get(item.url).protectedPlayback = true;
        } else if (!streams.has(item.url)) {
          streams.set(item.url, { ...item, title, protectedPlayback: hasMediaKeys });
        } else if (hasMediaKeys) {
          streams.get(item.url).protectedPlayback = true;
        }
      }
      if (!supported && candidates.length) unsupportedCount++;
    });

    // Expose caption/subtitle tracks declared in standard HTML media markup.
    document.querySelectorAll("track[src]").forEach((track, index) => {
      const item = globalThis.AVDMediaRules.classifyMedia(track.src, track.getAttribute("type") || "", "subtitle");
      if (!item || item.kind !== "file") return;
      const title = (track.getAttribute("label") || track.getAttribute("srclang") ||
        "Subtitle " + (index + 1)).trim().slice(0, 120);
      if (!files.has(item.url)) files.set(item.url, {
        ...item, title, language: track.getAttribute("srclang") || "und",
        width: null, height: null
      });
    });

    // Include ordinary direct-download links to audio/video/subtitle files.
    document.querySelectorAll("a[href]").forEach(anchor => {
      const item = globalThis.AVDMediaRules.classifyMedia(anchor.href, anchor.type || "");
      if (!item || item.kind !== "file" || files.has(item.url)) return;
      const title = (anchor.getAttribute("download") ||
        anchor.textContent || document.title || item.filename).trim().slice(0, 120);
      files.set(item.url, { ...item, title, width: null, height: null });
    });

    const host = String(location.hostname || "").toLowerCase();
    const isYouTubePage = host === "youtu.be" ||
      host === "youtube.com" || host.endsWith(".youtube.com") ||
      host === "youtube-nocookie.com" || host.endsWith(".youtube-nocookie.com");

    return {
      files: Array.from(files.values()).slice(0, 60),
      streams: Array.from(streams.values()).slice(0, 15),
      totalMediaElements: players.length,
      unsupportedCount,
      protectedPlayerCount,
      isYouTubePage
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "AVD_SCAN") sendResponse(scanPage());
  });
})();
