(() => {
  "use strict";

  if (globalThis.__AVD_CONTENT_READY__) {
    return;
  }

  globalThis.__AVD_CONTENT_READY__ = true;

  const rules = globalThis.AVDMediaRules;

  function scanPage() {
    const found = new Map();
    const videoElements = Array.from(document.querySelectorAll("video"));
    let unsupportedCount = 0;

    videoElements.forEach((video, index) => {
      const candidates = [];

      if (video.currentSrc) {
        candidates.push({ url: video.currentSrc, mimeType: "" });
      }

      const elementSrc = video.getAttribute("src");
      if (elementSrc) {
        candidates.push({ url: video.src || elementSrc, mimeType: "" });
      }

      video.querySelectorAll("source").forEach((source) => {
        if (source.src || source.getAttribute("src")) {
          candidates.push({
            url: source.src || source.getAttribute("src"),
            mimeType: source.type || ""
          });
        }
      });

      let detected = null;

      for (const candidate of candidates) {
        detected = rules.getDirectMediaInfo(
          candidate.url,
          candidate.mimeType
        );

        if (detected) {
          break;
        }
      }

      if (!detected) {
        if (candidates.length > 0) {
          unsupportedCount += 1;
        }
        return;
      }

      if (!found.has(detected.url)) {
        const pageTitle = (
          video.getAttribute("title") ||
          video.getAttribute("aria-label") ||
          document.title ||
          `Video ${index + 1}`
        ).trim().slice(0, 120);

        found.set(detected.url, {
          url: detected.url,
          filename: detected.filename,
          format: detected.extension.toUpperCase(),
          mimeType: detected.mimeType,
          title: pageTitle || `Video ${index + 1}`
        });
      }
    });

    return {
      videos: Array.from(found.values()).slice(0, 30),
      totalVideoElements: videoElements.length,
      unsupportedCount
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "AVD_SCAN") {
      sendResponse(scanPage());
    }
  });
})();
