"use strict";

importScripts("media-rules.js", "stream-parser.js");

const HOST_ID = "com.avd.video_downloader";
const MAX_HISTORY = 50;

function trustedPopup(sender) {
  return sender.id === chrome.runtime.id &&
    String(sender.url || "").startsWith(chrome.runtime.getURL(""));
}

function replyError(sendResponse, message) {
  sendResponse({ ok: false, error: message });
}

function saveDownloadId(downloadId) {
  return new Promise(resolve => {
    chrome.storage.local.get({ avdDownloadIds: [] }, data => {
      const ids = Array.isArray(data.avdDownloadIds) ? data.avdDownloadIds : [];
      const next = [downloadId, ...ids.filter(id =>
        Number.isInteger(id) && id !== downloadId)].slice(0, MAX_HISTORY);
      chrome.storage.local.set({ avdDownloadIds: next }, resolve);
    });
  });
}

function safeSubfolder(value) {
  const folder = String(value || "").trim().replace(/\\/g, "/");
  if (!folder) return "";
  if (folder.startsWith("/") || /^[a-z]:/i.test(folder) ||
      folder.split("/").some(part => !part || part === "." || part === "..")) {
    throw new Error("Use a relative folder name such as AVD.");
  }
  return folder.replace(/[<>:"|?*\u0000-\u001f]/g, "_").slice(0, 120);
}

function startDirectDownload(message, sendResponse) {
  const tabId = Number(message.tabId);
  if (!Number.isInteger(tabId) || tabId < 0) {
    return replyError(sendResponse, "The source tab is no longer available.");
  }
  chrome.tabs.get(tabId, tab => {
    if (chrome.runtime.lastError || !tab?.url || !/^https?:\/\//i.test(tab.url)) {
      return replyError(sendResponse, "Could not verify an HTTP/HTTPS source page.");
    }
    const media = globalThis.AVDMediaRules.classifyMedia(message.url, message.mimeType || "");
    if (!media || media.kind !== "file") {
      return replyError(sendResponse, "Only supported direct audio or video files can be downloaded.");
    }
    chrome.storage.local.get({ avdSettings: { saveAs: true, subfolder: "AVD" } }, data => {
      try {
        const settings = data.avdSettings || {};
        const folder = safeSubfolder(settings.subfolder);
        const filename = folder ? folder + "/" + media.filename : media.filename;
        chrome.downloads.download({
          url: media.url,
          filename,
          conflictAction: "uniquify",
          saveAs: settings.saveAs !== false
        }, downloadId => {
          if (chrome.runtime.lastError) {
            return replyError(sendResponse, chrome.runtime.lastError.message);
          }
          saveDownloadId(downloadId).then(() => sendResponse({ ok: true, downloadId }));
        });
      } catch (error) {
        replyError(sendResponse, error.message);
      }
    });
  });
}

async function analyzeStream(message, sendResponse) {
  const media = globalThis.AVDMediaRules.classifyMedia(message.url, "");
  if (!media || !["hls", "dash"].includes(media.kind)) {
    return replyError(sendResponse, "Choose an HLS (.m3u8) or DASH (.mpd) manifest.");
  }
  const origin = new URL(media.url).origin;
  const hasPermission = await new Promise(resolve =>
    chrome.permissions.contains({ origins: [origin + "/*"] }, resolve));
  if (!hasPermission) {
    return replyError(sendResponse, "Host permission required. Approve this site's temporary access and analyze again.");
  }
  try {
    const response = await fetch(media.url, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      redirect: "follow"
    });
    if (!response.ok) throw new Error("Manifest request failed (HTTP " + response.status + ").");
    const finalUrl = new URL(response.url);
    const allowedRedirect = await new Promise(resolve =>
      chrome.permissions.contains({ origins: [finalUrl.origin + "/*"] }, resolve));
    if (!allowedRedirect) throw new Error("The manifest redirected to a host that AVD has not been allowed to access.");
    const contentType = response.headers.get("content-type") || "";
    const text = await response.text();
    if (text.length > 5_000_000) throw new Error("Manifest exceeds the 5 MB safety limit.");
    const parsed = globalThis.AVDStreamParser.parse(text, response.url, media.kind);
    sendResponse({ ok: true, media, parsed, finalUrl: response.url, contentType });
  } catch (error) {
    replyError(sendResponse, error.message || "Could not inspect the stream manifest.");
  }
}

async function checkFileSize(message, sendResponse) {
  const media = globalThis.AVDMediaRules.classifyMedia(message.url, message.mimeType || "");
  if (!media || media.kind !== "file") return replyError(sendResponse, "Size lookup is only available for direct media files.");
  const origin = new URL(media.url).origin;
  const permitted = await new Promise(resolve =>
    chrome.permissions.contains({ origins: [origin + "/*"] }, resolve));
  if (!permitted) return replyError(sendResponse, "Approve this site's temporary host permission to check file size.");
  try {
    const response = await fetch(media.url, {
      method: "HEAD", credentials: "omit", cache: "no-store", redirect: "follow"
    });
    if (!response.ok) throw new Error("The server does not provide a usable HEAD response.");
    const finalOrigin = new URL(response.url).origin;
    const finalAllowed = await new Promise(resolve =>
      chrome.permissions.contains({ origins: [finalOrigin + "/*"] }, resolve));
    if (!finalAllowed) throw new Error("Redirect host has not been approved.");
    const length = Number(response.headers.get("content-length"));
    sendResponse({
      ok: true,
      bytes: Number.isFinite(length) && length >= 0 ? length : null,
      range: response.headers.get("accept-ranges") || "unknown"
    });
  } catch (error) {
    replyError(sendResponse, error.message || "Could not determine file size.");
  }
}

function controlDownload(message, sendResponse) {
  const downloadId = Number(message.downloadId);
  const action = message.action;
  if (!Number.isInteger(downloadId) || !["pause", "resume", "cancel"].includes(action)) {
    return replyError(sendResponse, "Invalid download action.");
  }
  chrome.storage.local.get({ avdDownloadIds: [] }, data => {
    if (!Array.isArray(data.avdDownloadIds) || !data.avdDownloadIds.includes(downloadId)) {
      return replyError(sendResponse, "This download was not started by AVD.");
    }
    chrome.downloads[action](downloadId, () => {
      if (chrome.runtime.lastError) return replyError(sendResponse, chrome.runtime.lastError.message);
      sendResponse({ ok: true });
    });
  });
}

function getDownloads(sendResponse) {
  chrome.storage.local.get({ avdDownloadIds: [], avdMuxProgress: null }, async data => {
    const ids = Array.isArray(data.avdDownloadIds) ? data.avdDownloadIds.slice(0, MAX_HISTORY) : [];
    const downloads = await Promise.all(ids.map(id =>
      new Promise(resolve => chrome.downloads.search({ id }, result => resolve(result?.[0] || null)))));
    sendResponse({
      ok: true,
      downloads: downloads.filter(Boolean),
      muxProgress: data.avdMuxProgress || null
    });
  });
}

function muxStream(message, sendResponse) {
  const media = globalThis.AVDMediaRules.classifyMedia(message.url, "");
  if (!media || !["hls", "dash"].includes(media.kind)) {
    return replyError(sendResponse, "Invalid stream manifest.");
  }
  const streamUrls = [media.url, message.variantUrl || media.url, message.audioUrl || "", message.subtitleUrl || ""].filter(Boolean);
  const origins = [...new Set(streamUrls.map(url => {
    try { return new URL(url).origin + "/*"; } catch { return ""; }
  }).filter(Boolean))];
  chrome.permissions.contains({ permissions: ["nativeMessaging"] }, nativeAllowed => {
    if (!nativeAllowed) return replyError(sendResponse, "Enable the optional Native Messaging permission first.");
    chrome.permissions.contains({ origins }, hostAllowed => {
      if (!hostAllowed) return replyError(sendResponse, "Approve access to every selected stream host before muxing.");
      let port;
      try {
        port = chrome.runtime.connectNative(HOST_ID);
      } catch (error) {
        return replyError(sendResponse, "AVD native helper is not installed. See the README setup guide.");
      }
      let finished = false;
      const startedAt = Date.now();
      port.onMessage.addListener(result => {
        if (result.type === "progress") {
          chrome.storage.local.set({
            avdMuxProgress: {
              active: true,
              outTime: result.outTime || "",
              startedAt
            }
          });
          return;
        }
        if (result.type === "error") {
          finished = true;
          chrome.storage.local.set({
            avdMuxProgress: { active: false, error: result.message || "FFmpeg failed." }
          });
          sendResponse({ ok: false, error: result.message || "FFmpeg failed." });
          port.disconnect();
        } else if (result.type === "complete") {
          finished = true;
          chrome.storage.local.set({
            avdMuxProgress: { active: false, filename: result.filename || "Saved video" }
          });
          sendResponse({ ok: true, filename: result.filename });
          port.disconnect();
        }
      });
      port.onDisconnect.addListener(() => {
        if (!finished) {
          const error = chrome.runtime.lastError?.message || "Native host disconnected.";
          chrome.storage.local.set({ avdMuxProgress: { active: false, error } });
          replyError(sendResponse, error);
        }
      });
      port.postMessage({
        action: "mux",
        kind: media.kind,
        manifestUrl: media.url,
        variantUrl: message.variantUrl || media.url,
        audioUrl: message.audioUrl || "",
        videoTrack: Number(message.videoTrack || 0),
        audioTrack: Number(message.audioTrack || 0),
        subtitleTrack: Number.isInteger(Number(message.subtitleTrack)) ? Number(message.subtitleTrack) : -1,
        subtitleUrl: message.subtitleUrl || "",
        mediaType: message.mediaType === "audio" ? "audio" : "video",
        suggestedName: message.filename || (message.mediaType === "audio" ? "AVD-audio.m4a" : "AVD-video.mp4")
      });
    });
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string" || !message.type.startsWith("AVD_")) return false;
  if (!trustedPopup(sender)) {
    replyError(sendResponse, "Untrusted extension request.");
    return false;
  }
  if (message.type === "AVD_DOWNLOAD") {
    startDirectDownload(message, sendResponse);
    return true;
  }
  if (message.type === "AVD_ANALYZE_STREAM") {
    analyzeStream(message, sendResponse);
    return true;
  }
  if (message.type === "AVD_CHECK_SIZE") {
    checkFileSize(message, sendResponse);
    return true;
  }
  if (message.type === "AVD_DOWNLOAD_ACTION") {
    controlDownload(message, sendResponse);
    return true;
  }
  if (message.type === "AVD_GET_DOWNLOADS") {
    getDownloads(sendResponse);
    return true;
  }
  if (message.type === "AVD_MUX_STREAM") {
    muxStream(message, sendResponse);
    return true;
  }
  if (message.type === "AVD_GET_HOST_ID") {
    sendResponse({ ok: true, hostId: HOST_ID });
  }
  return false;
});
