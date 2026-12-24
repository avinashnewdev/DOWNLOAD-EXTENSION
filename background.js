"use strict";

importScripts("media-rules.js");

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "AVD_DOWNLOAD") {
    return false;
  }

  // Downloads can only be requested by this extension's own popup.
  if (
    sender.id !== chrome.runtime.id ||
    !String(sender.url || "").startsWith(chrome.runtime.getURL(""))
  ) {
    sendResponse({ ok: false, error: "Untrusted download request." });
    return false;
  }

  const tabId = Number(message.tabId);
  if (!Number.isInteger(tabId) || tabId < 0) {
    sendResponse({ ok: false, error: "The source tab is no longer available." });
    return false;
  }

  chrome.tabs.get(tabId, (tab) => {
    if (chrome.runtime.lastError || !tab?.url) {
      sendResponse({ ok: false, error: "Could not verify the source tab." });
      return;
    }

    if (!/^https?:\/\//i.test(tab.url)) {
      sendResponse({ ok: false, error: "This page cannot start downloads." });
      return;
    }

    const media = globalThis.AVDMediaRules.getDirectMediaInfo(
      message.url,
      message.mimeType || ""
    );

    if (!media) {
      sendResponse({
        ok: false,
        error: "Only supported direct video files can be downloaded."
      });
      return;
    }

    chrome.downloads.download(
      {
        url: media.url,
        filename: media.filename,
        conflictAction: "uniquify",
        saveAs: true
      },
      (downloadId) => {
        if (chrome.runtime.lastError) {
          sendResponse({
            ok: false,
            error: chrome.runtime.lastError.message
          });
          return;
        }

        // Keep only AVD-created download IDs; never enumerate the user's
        // unrelated browser downloads.
        chrome.storage.local.get({ avdDownloadIds: [] }, (data) => {
          const previous = Array.isArray(data.avdDownloadIds)
            ? data.avdDownloadIds
            : [];

          const ids = [
            downloadId,
            ...previous.filter((id) => Number.isInteger(id) && id !== downloadId)
          ].slice(0, 10);

          chrome.storage.local.set({ avdDownloadIds: ids }, () => {
            sendResponse({ ok: true, downloadId });
          });
        });
      }
    );
  });

  return true;
});
