"use strict";

const scanButton = document.getElementById("scanButton");
const statusElement = document.getElementById("status");
const resultsSection = document.getElementById("resultsSection");
const resultCount = document.getElementById("resultCount");
const videoList = document.getElementById("videoList");
const unsupportedNote = document.getElementById("unsupportedNote");
const recentList = document.getElementById("recentList");
const openDownloadsButton = document.getElementById("openDownloads");

let activeTabId = null;

function setStatus(message, isError = false) {
  statusElement.textContent = message;
  statusElement.classList.toggle("error", isError);
}

function addTextElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function renderVideos(result) {
  const videos = result?.videos || [];
  videoList.replaceChildren();
  resultCount.textContent = String(videos.length);
  resultsSection.hidden = false;

  if (videos.length === 0) {
    setStatus("No supported direct video files were found.");
  } else {
    setStatus(`Found ${videos.length} supported video file(s).`);
  }

  videos.forEach((video) => {
    const card = document.createElement("article");
    card.className = "video-card";

    const title = addTextElement("p", "video-title", video.title);
    const file = addTextElement("p", "video-file", video.filename);
    const meta = document.createElement("div");
    meta.className = "video-meta";

    const format = addTextElement("span", "format", video.format);
    const downloadButton = addTextElement(
      "button",
      "download-button",
      "Download"
    );
    downloadButton.type = "button";

    downloadButton.addEventListener("click", async () => {
      downloadButton.disabled = true;
      downloadButton.textContent = "Starting…";

      try {
        const response = await chrome.runtime.sendMessage({
          type: "AVD_DOWNLOAD",
          tabId: activeTabId,
          url: video.url,
          filename: video.filename,
          mimeType: video.mimeType
        });

        if (!response?.ok) {
          throw new Error(response?.error || "Download could not start.");
        }

        downloadButton.textContent = "Started";
        downloadButton.classList.add("done");
        setStatus("Download started. Choose where to save the file.");
        await renderRecentDownloads();
      } catch (error) {
        downloadButton.disabled = false;
        downloadButton.textContent = "Retry";
        setStatus(error.message || "Download failed.", true);
      }
    });

    meta.append(format, downloadButton);
    card.append(title, file, meta);
    videoList.append(card);
  });

  const unsupported = Number(result?.unsupportedCount || 0);
  unsupportedNote.hidden = unsupported === 0;
  unsupportedNote.textContent = unsupported
    ? `${unsupported} other player(s) did not expose a supported direct file. Streaming, blob and protected media are not processed.`
    : "";
}

async function scanCurrentPage() {
  scanButton.disabled = true;
  scanButton.textContent = "Scanning…";
  resultsSection.hidden = true;
  videoList.replaceChildren();
  unsupportedNote.hidden = true;

  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true
    });

    if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) {
      throw new Error("Open a normal HTTP or HTTPS webpage to scan.");
    }

    activeTabId = tab.id;

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["media-rules.js", "content.js"]
    });

    const result = await chrome.tabs.sendMessage(tab.id, {
      type: "AVD_SCAN"
    });

    renderVideos(result);
  } catch (error) {
    setStatus(
      error.message ||
      "This page cannot be scanned. Try refreshing it and scan again.",
      true
    );
  } finally {
    scanButton.disabled = false;
    scanButton.innerHTML = '<span aria-hidden="true">⌕</span> Scan This Page';
  }
}

async function renderRecentDownloads() {
  try {
    const stored = await chrome.storage.local.get({
      avdDownloadIds: []
    });

    const ids = Array.isArray(stored.avdDownloadIds)
      ? stored.avdDownloadIds.filter(Number.isInteger).slice(0, 10)
      : [];

    const results = await Promise.all(
      ids.map((id) => chrome.downloads.search({ id }))
    );
    const downloads = results.flat().slice(0, 5);

    recentList.replaceChildren();

    if (!downloads.length) {
      recentList.append(
        addTextElement("p", "empty-state", "No AVD downloads yet.")
      );
      return;
    }

    downloads.forEach((download) => {
      const item = document.createElement("div");
      item.className = "recent-item";

      const filename = String(download.filename || "Video download")
        .split(/[\\/]/)
        .pop();

      const name = addTextElement("span", "recent-name", filename);
      let state = "Queued";

      if (download.state === "complete") state = "Complete";
      else if (download.state === "interrupted") state = "Interrupted";
      else if (download.state === "in_progress") state = "In progress";

      const status = addTextElement(
        "span",
        `recent-status ${download.state || ""}`,
        state
      );

      item.append(name, status);
      recentList.append(item);
    });
  } catch {
    recentList.replaceChildren(
      addTextElement(
        "p",
        "empty-state",
        "Recent AVD download information is unavailable."
      )
    );
  }
}

scanButton.addEventListener("click", scanCurrentPage);

openDownloadsButton.addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://downloads/" });
});

renderRecentDownloads();
