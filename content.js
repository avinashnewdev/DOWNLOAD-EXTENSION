"use strict";

(() => {
  if (globalThis.__AVD_CONTENT_READY__) return;
  globalThis.__AVD_CONTENT_READY__ = true;

  function scanPage() {
    const files = new Map();
    const streams = new Map();
    const players = Array.from(document.querySelectorAll("video, audio"));
    let unsupportedCount = 0;

    players.forEach((player, index) => {
      const mediaHint = player.tagName.toLowerCase() === "audio" ? "audio" : "video";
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
            ...item, title,
            width: mediaHint === "video" ? player.videoWidth || null : null,
            height: mediaHint === "video" ? player.videoHeight || null : null
          });
        } else if (!streams.has(item.url)) {
          streams.set(item.url, { ...item, title });
        }
      }
      if (!supported && candidates.length) unsupportedCount++;
    });

    // Include ordinary direct-download links to audio/video files as well.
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
      files: Array.from(files.values()).slice(0, 50),
      streams: Array.from(streams.values()).slice(0, 15),
      totalMediaElements: players.length,
      unsupportedCount,
      isYouTubePage
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "AVD_SCAN") sendResponse(scanPage());
  });
})();
