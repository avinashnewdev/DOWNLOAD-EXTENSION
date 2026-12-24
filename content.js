(() => {
  "use strict";
  if (globalThis.__AVD_CONTENT_READY__) return;
  globalThis.__AVD_CONTENT_READY__ = true;

  function scanPage() {
    const files = new Map();
    const streams = new Map();
    const players = Array.from(document.querySelectorAll("video"));
    let unsupportedCount = 0;

    players.forEach((video, index) => {
      const candidates = [];
      if (video.currentSrc) candidates.push({ url: video.currentSrc, mimeType: "" });
      const ownSrc = video.getAttribute("src");
      if (ownSrc) candidates.push({ url: video.src || ownSrc, mimeType: video.getAttribute("type") || "" });
      video.querySelectorAll("source").forEach(source => {
        const url = source.src || source.getAttribute("src");
        if (url) candidates.push({ url, mimeType: source.type || "" });
      });

      let supported = 0;
      for (const candidate of candidates) {
        const item = globalThis.AVDMediaRules.classifyMedia(candidate.url, candidate.mimeType);
        if (!item) continue;
        supported++;
        const title = (video.getAttribute("title") ||
          video.getAttribute("aria-label") || document.title || ("Video " + (index + 1)))
          .trim().slice(0, 120);
        if (item.kind === "file") {
          if (!files.has(item.url)) files.set(item.url, {
            ...item, title,
            width: video.videoWidth || null,
            height: video.videoHeight || null
          });
        } else if (!streams.has(item.url)) {
          streams.set(item.url, { ...item, title });
        }
      }
      if (!supported && candidates.length) unsupportedCount++;
    });

    return {
      files: Array.from(files.values()).slice(0, 30),
      streams: Array.from(streams.values()).slice(0, 15),
      totalVideoElements: players.length,
      unsupportedCount
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "AVD_SCAN") sendResponse(scanPage());
  });
})();
