"use strict";

const $ = id => document.getElementById(id);
const ui = {
  scan: $("scanButton"), status: $("status"),
  filesSection: $("filesSection"), files: $("fileList"), fileCount: $("fileCount"),
  streamsSection: $("streamsSection"), streams: $("streamList"), streamCount: $("streamCount"),
  manager: $("downloadList"), settingsPanel: $("settingsPanel"),
  saveAs: $("saveAs"), subfolder: $("subfolder"), theme: $("theme")
};
let activeTabId = null;
let directFiles = [];
let streamEntries = [];
const speedSamples = new Map();
let refreshTimer = null;

function status(message, error = false) {
  ui.status.textContent = message;
  ui.status.classList.toggle("error", error);
}
function textElement(tag, className, value) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value == null ? "" : String(value);
  return node;
}
function bytes(value) {
  if (value == null || value < 0) return "Unknown size";
  if (value === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return (value / Math.pow(1024, index)).toFixed(index ? 1 : 0) + " " + units[index];
}
function formatSpeed(download) {
  const previous = speedSamples.get(download.id);
  const now = Date.now();
  speedSamples.set(download.id, { bytes: download.bytesReceived || 0, time: now });
  if (!previous || now <= previous.time) return "—";
  const rate = Math.max(0, (download.bytesReceived - previous.bytes) * 1000 / (now - previous.time));
  return bytes(rate) + "/s";
}
async function send(message) {
  return chrome.runtime.sendMessage(message);
}
async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0] || null;
}
async function requestOriginPermission(rawUrl) {
  const origin = new URL(rawUrl).origin;
  return chrome.permissions.request({ origins: [origin + "/*"] });
}

function renderFiles() {
  ui.files.replaceChildren();
  ui.fileCount.textContent = String(directFiles.length);
  ui.filesSection.hidden = directFiles.length === 0;
  for (const file of directFiles) {
    const card = document.createElement("article");
    card.className = "card";
    const title = textElement("p", "file-title", file.title || file.filename);
    const url = textElement("p", "file-url", file.filename);
    const size = textElement("p", "hint", file.sizeText || "Size not checked");
    const meta = document.createElement("div");
    meta.className = "file-meta";
    meta.append(textElement("span", "format", (file.mediaType || "media").toUpperCase() + " · " + file.extension.toUpperCase()));
    const actions = document.createElement("div");
    actions.className = "download-actions";
    const sizeButton = textElement("button", "small-button", "Check size");
    sizeButton.type = "button";
    const downloadButton = textElement("button", "download-button", file.protectedPlayback ? "Protected" : "Download");
    downloadButton.type = "button";
    if (file.protectedPlayback) {
      sizeButton.disabled = true;
      downloadButton.disabled = true;
      size.textContent = "Protected playback detected; AVD will not download this media source.";
    } else {
      sizeButton.addEventListener("click", () => checkSize(file, size, sizeButton));
      downloadButton.addEventListener("click", () => startDownload(file, downloadButton));
    }
    actions.append(sizeButton, downloadButton);
    meta.append(actions);
    card.append(title, url, size, meta);
    ui.files.append(card);
  }
}

async function checkSize(file, label, button) {
  button.disabled = true;
  button.textContent = "Checking…";
  try {
    const permitted = await requestOriginPermission(file.url);
    if (!permitted) throw new Error("Host permission was not granted.");
    const result = await send({ type: "AVD_CHECK_SIZE", url: file.url, mimeType: file.mimeType });
    if (!result?.ok) throw new Error(result?.error || "Size unavailable.");
    label.textContent = result.bytes == null
      ? "Server did not provide file size"
      : bytes(result.bytes) + " · Range: " + result.range;
    file.sizeText = label.textContent;
  } catch (error) {
    status(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Check size";
  }
}

async function startDownload(file, button) {
  button.disabled = true;
  button.textContent = "Starting…";
  try {
    const result = await send({
      type: "AVD_DOWNLOAD", tabId: activeTabId,
      url: file.url, mimeType: file.mimeType, filename: file.filename
    });
    if (!result?.ok) throw new Error(result?.error || "Download failed.");
    button.textContent = "Started";
    status("Download started. Progress is shown in Download manager.");
    await refreshDownloads();
  } catch (error) {
    button.disabled = false;
    button.textContent = "Retry";
    status(error.message, true);
  }
}

async function startAllDownloads() {
  const button = $("downloadAll");
  const downloadableFiles = directFiles.filter(file => !file.protectedPlayback);
  const protectedCount = directFiles.length - downloadableFiles.length;
  if (!downloadableFiles.length) {
    status(protectedCount
      ? "All detected direct sources are marked as protected playback; no downloads were started."
      : "No direct media files were found.");
    return;
  }
  button.disabled = true;
  let started = 0;
  let failed = 0;
  for (const file of downloadableFiles) {
    try {
      const result = await send({
        type: "AVD_DOWNLOAD", tabId: activeTabId,
        url: file.url, mimeType: file.mimeType, filename: file.filename
      });
      if (result?.ok) started++;
      else failed++;
    } catch {
      failed++;
    }
  }
  button.disabled = false;
  status("Started " + started + " download(s)" + (failed ? "; " + failed + " could not start." : ".") +
    (protectedCount ? " Skipped " + protectedCount + " protected source(s)." : ""));
  await refreshDownloads();
}

function streamLabel(stream, variant, index) {
  if (stream.kind === "dash") {
    const size = variant.width && variant.height ? variant.width + "×" + variant.height : "Video track";
    return (variant.name ? variant.name + " · " : "") + size +
      (variant.bandwidth ? " · " + Math.round(variant.bandwidth / 1000) + " kbps" : "") +
      (variant.codecs ? " · " + variant.codecs : "") + " · #" + (index + 1);
  }
  return (variant.name ? variant.name + " · " : "") +
    (variant.height ? variant.height + "p" : "Unknown resolution") +
    (variant.frameRate ? " · " + variant.frameRate + " fps" : "") +
    (variant.bandwidth ? " · " + Math.round(variant.bandwidth / 1000) + " kbps" : "");
}

function renderStreamCard(entry) {
  const card = document.createElement("article");
  card.className = "card";
  card.append(textElement("p", "file-title", entry.title ||
    (entry.mediaType === "audio" ? "Streaming audio" : "Streaming video")));
  card.append(textElement("p", "file-url",
    entry.filename + " · " + (entry.mediaType || "media").toUpperCase() + " · " + entry.kind.toUpperCase()));
  const analyze = textElement("button", "secondary",
    entry.protectedPlayback ? "Protected playback" : (entry.parsed ? "Re-analyze" : "Analyze manifest"));
  analyze.type = "button";
  const resultBox = document.createElement("div");
  resultBox.className = "stream-result";
  if (entry.protectedPlayback) {
    analyze.disabled = true;
    const warning = textElement("p", "hint error",
      "This player exposes browser EME keys. AVD will not download or decrypt its media.");
    resultBox.append(warning);
  }
  analyze.addEventListener("click", async () => {
    analyze.disabled = true;
    analyze.textContent = "Requesting access…";
    try {
      const permitted = await requestOriginPermission(entry.url);
      if (!permitted) throw new Error("Host permission was not granted.");
      const result = await send({ type: "AVD_ANALYZE_STREAM", url: entry.url });
      if (!result?.ok) throw new Error(result?.error || "Manifest analysis failed.");
      entry.parsed = result.parsed;
      entry.finalUrl = result.finalUrl;
      renderStreamOptions(entry, resultBox);
      status(entry.parsed.protected
        ? "Protected/encrypted stream detected. AVD will not decrypt or download it."
        : "Manifest analyzed. Select quality, audio and subtitle tracks.");
    } catch (error) {
      status(error.message, true);
    } finally {
      analyze.disabled = false;
      analyze.textContent = entry.parsed ? "Re-analyze" : "Analyze manifest";
    }
  });
  card.append(analyze, resultBox);
  if (entry.parsed) renderStreamOptions(entry, resultBox);
  return card;
}

function renderStreamOptions(entry, box) {
  box.replaceChildren();
  const parsed = entry.parsed;
  if (parsed.protected || entry.protectedPlayback) {
    const warning = textElement("p", "hint error",
      parsed.message || "Protected media detected. AVD cannot decrypt or bypass its access controls.");
    warning.classList.add("error");
    box.append(warning);
    return;
  }

  const variants = parsed.variants || [];
  const allAudios = parsed.audioTracks || [];
  const audios = parsed.kind.startsWith("hls")
    ? allAudios.filter(track => track.url)
    : allAudios;
  const allSubtitles = parsed.subtitleTracks || [];
  const subtitles = entry.mediaType === "audio" ? [] : (parsed.kind.startsWith("hls")
    ? allSubtitles.filter(track => track.url)
    : allSubtitles);

  const grid = document.createElement("div");
  grid.className = "stream-selects";
  let videoSelect = null;
  if (variants.length) {
    const videoLabel = document.createElement("label");
    videoLabel.className = "field";
    videoLabel.append(textElement("span", "", "Quality / video track"));
    videoSelect = document.createElement("select");
    variants.forEach((variant, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = streamLabel(entry, variant, index);
      videoSelect.append(option);
    });
    const best = variants.reduce((bestIndex, item, i) =>
      (item.bandwidth || 0) > (variants[bestIndex].bandwidth || 0) ? i : bestIndex, 0);
    videoSelect.value = String(best);
    videoLabel.append(videoSelect);
    grid.append(videoLabel);
  } else {
    grid.append(textElement("p", "hint",
      entry.mediaType === "audio" ? "Audio-only stream detected." : "Single/main media rendition detected."));
  }

  const audioLabel = document.createElement("label");
  audioLabel.className = "field";
  audioLabel.append(textElement("span", "", "Audio track"));
  const audioSelect = document.createElement("select");
  audioLabel.append(audioSelect);
  grid.append(audioLabel);

  let subtitleSelect = null;
  if (entry.mediaType === "audio") {
    grid.append(textElement("p", "hint", "Subtitle muxing is not available for audio-only output."));
  } else if (!allSubtitles.length) {
    grid.append(textElement("p", "hint", "Subtitles/captions: none declared in this manifest."));
  } else {
    const subtitleLabel = document.createElement("label");
    subtitleLabel.className = "field";
    subtitleLabel.append(textElement("span", "", "Subtitle / captions"));
    subtitleSelect = document.createElement("select");
    subtitleLabel.append(subtitleSelect);
    grid.append(subtitleLabel);
  }

  function activeVariant() {
    return videoSelect ? variants[Number(videoSelect.value)] || null : null;
  }

  function fillTrackOptions(select, tracks, noTrackLabel, labelPrefix) {
    const previous = select.value;
    select.replaceChildren();
    const none = document.createElement("option");
    none.value = "-1";
    none.textContent = noTrackLabel;
    select.append(none);
    tracks.forEach((track, index) => {
      const option = document.createElement("option");
      option.value = String(Number.isInteger(track.index) ? track.index : index);
      option.textContent = (track.name || track.language || labelPrefix + " " + (index + 1)) +
        (track.language && track.language !== "und" ? " · " + track.language : "") +
        (track.forced ? " · Forced" : "");
      select.append(option);
    });
    const hasPrevious = tracks.some((track, index) =>
      String(Number.isInteger(track.index) ? track.index : index) === previous);
    if (hasPrevious) {
      select.value = previous;
    } else {
      const defaultTrack = tracks.find(track => track.isDefault);
      if (defaultTrack) select.value = String(defaultTrack.index);
    }
  }

  function syncTrackGroups() {
    const variant = activeVariant();
    const audioTracks = variant?.audioGroup
      ? audios.filter(track => track.groupId === variant.audioGroup)
      : audios;
    const subtitleTracks = variant?.subtitleGroup
      ? subtitles.filter(track => track.groupId === variant.subtitleGroup)
      : subtitles;
    fillTrackOptions(audioSelect, audioTracks, "Default / in-band audio", "Audio");
    if (subtitleSelect) {
      fillTrackOptions(subtitleSelect, subtitleTracks, "No subtitles", "Subtitle");
    }
  }

  if (videoSelect) videoSelect.addEventListener("change", syncTrackGroups);
  syncTrackGroups();

  const hint = textElement("p", "hint",
    parsed.message + " Only authorized, unencrypted streams can be muxed. Some codecs/providers may not be supported by FFmpeg.");
  const mux = textElement("button", "download-button", "Mux selected stream");
  mux.type = "button";
  mux.addEventListener("click", async () => {
    mux.disabled = true;
    mux.textContent = "Starting helper…";
    try {
      const chosenVideo = videoSelect ? variants[Number(videoSelect.value)] || null : null;
      const chosenAudioIndex = Number(audioSelect.value);
      const chosenAudio = chosenAudioIndex >= 0
        ? audios.find(track => Number(track.index) === chosenAudioIndex) || null
        : null;
      const chosenSubtitleIndex = subtitleSelect ? Number(subtitleSelect.value) : -1;
      const chosenSubtitle = chosenSubtitleIndex >= 0
        ? subtitles.find(track => Number(track.index) === chosenSubtitleIndex) || null
        : null;
      const subtitleUrl = parsed.kind.startsWith("hls") ? (chosenSubtitle?.url || "") : "";
      const subtitleTrack = parsed.kind === "dash" ? (chosenSubtitle?.index ?? -1) : -1;
      const streamUrls = [
        entry.url, chosenVideo?.url || "", chosenAudio?.url || "", subtitleUrl
      ].filter(Boolean);
      const origins = [...new Set(streamUrls.map(url => new URL(url).origin + "/*"))];
      const granted = await chrome.permissions.request({
        permissions: ["nativeMessaging"],
        origins
      });
      if (!granted) throw new Error("Native Messaging and selected stream host permissions were not granted.");
      const audioOnly = entry.mediaType === "audio";
      const result = await send({
        type: "AVD_MUX_STREAM",
        url: entry.url,
        variantUrl: chosenVideo?.url || entry.url,
        audioUrl: chosenAudio?.url || "",
        subtitleUrl,
        subtitleTrack,
        mediaType: entry.mediaType || "video",
        videoTrack: chosenVideo?.index || 0,
        audioTrack: chosenAudio?.index ?? 0,
        filename: entry.filename.replace(/\.(m3u8|mpd|mp4|m4a)$/i, audioOnly ? ".m4a" : ".mp4")
      });
      if (!result?.ok) throw new Error(result?.error || "Native FFmpeg helper failed.");
      status("Saved stream: " + result.filename);
      await refreshDownloads();
    } catch (error) {
      status(error.message + " See native-host/README.md.", true);
    } finally {
      mux.disabled = false;
      mux.textContent = "Mux selected stream";
    }
  });
  box.append(grid, hint, mux);
}

function renderStreams() {
  ui.streams.replaceChildren();
  ui.streamCount.textContent = String(streamEntries.length);
  ui.streamsSection.hidden = streamEntries.length === 0;
  for (const entry of streamEntries) ui.streams.append(renderStreamCard(entry));
}

async function scanPage() {
  ui.scan.disabled = true;
  ui.scan.textContent = "Scanning…";
  try {
    const tab = await getActiveTab();
    if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) {
      throw new Error("Open an HTTP or HTTPS webpage first.");
    }
    activeTabId = tab.id;
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["media-rules.js", "content.js"]
    });
    const result = await chrome.tabs.sendMessage(tab.id, { type: "AVD_SCAN" });
    directFiles = result.files || [];
    streamEntries = (result.streams || []).map(stream => ({ ...stream }));
    renderFiles();
    renderStreams();
    status("Found " + directFiles.length + " direct media/subtitle file(s) and " +
      streamEntries.length + " stream manifest(s). " +
      (result.unsupportedCount ? result.unsupportedCount + " media player(s) were unsupported." : "") +
      (result.protectedPlayerCount ? " " + result.protectedPlayerCount + " player(s) report protected playback." : "") +
      (result.isYouTubePage ? " YouTube: use its official Download option where available, or YouTube Studio for your own uploads." : ""));
  } catch (error) {
    status(error.message || "Could not scan this page.", true);
  } finally {
    ui.scan.disabled = false;
    ui.scan.textContent = "Scan This Page";
  }
}

function actionButton(label, action, id, danger = false) {
  const button = textElement("button", "small-button" + (danger ? " danger" : ""), label);
  button.type = "button";
  button.addEventListener("click", async () => {
    try {
      if (action === "show") {
        await chrome.downloads.show(id);
      } else {
        const result = await send({ type: "AVD_DOWNLOAD_ACTION", downloadId: id, action });
        if (!result?.ok) throw new Error(result?.error || "Action failed.");
      }
      await refreshDownloads();
    } catch (error) {
      status(error.message, true);
    }
  });
  return button;
}

async function refreshDownloads() {
  try {
    const result = await send({ type: "AVD_GET_DOWNLOADS" });
    if (!result?.ok) throw new Error(result?.error || "Could not read downloads.");
    ui.manager.replaceChildren();

    if (result.muxProgress) {
      const muxCard = document.createElement("article");
      muxCard.className = "download-card";
      const active = result.muxProgress.active;
      muxCard.append(textElement("p", "download-name",
        active ? "FFmpeg stream muxing" :
        result.muxProgress.error ? "FFmpeg helper error" : "FFmpeg mux complete"));
      muxCard.append(textElement("p", "hint",
        active ? "Processed media time: " + (result.muxProgress.outTime || "Preparing…") :
        (result.muxProgress.error || result.muxProgress.filename || "")));
      ui.manager.append(muxCard);
    }

    if (!result.downloads.length && !result.muxProgress) {
      ui.manager.append(textElement("p", "empty", "No AVD downloads yet."));
      return;
    }

    result.downloads.forEach(download => {
      const card = document.createElement("article");
      card.className = "download-card";
      const top = document.createElement("div");
      top.className = "download-top";
      const fileName = String(download.filename || "Media download").split(/[\\/]/).pop();
      top.append(textElement("span", "download-name", fileName));
      top.append(textElement("span", "download-state " + download.state, download.state));
      const total = Number(download.totalBytes);
      const received = Number(download.bytesReceived || 0);
      const percent = total > 0 ? Math.min(100, received / total * 100) : 0;
      const track = document.createElement("div");
      track.className = "progress-track";
      const bar = document.createElement("div");
      bar.className = "progress-bar";
      bar.style.width = percent + "%";
      track.append(bar);
      const stats = document.createElement("div");
      stats.className = "download-stats";
      const percentText = total > 0 ? percent.toFixed(1) + "%" : bytes(received) + " received";
      stats.append(
        textElement("span", "", percentText + " · " + bytes(received) + " / " + bytes(total)),
        textElement("span", "", download.state === "in_progress" ? formatSpeed(download) : "")
      );
      const actions = document.createElement("div");
      actions.className = "download-actions";
      if (download.state === "in_progress" && !download.paused) {
        actions.append(actionButton("Pause", "pause", download.id));
      } else if (download.state === "in_progress" && download.paused) {
        actions.append(actionButton("Resume", "resume", download.id));
      }
      if (["in_progress", "interrupted"].includes(download.state)) {
        actions.append(actionButton("Cancel", "cancel", download.id, true));
      }
      if (download.state === "complete") {
        actions.append(actionButton("Show in folder", "show", download.id));
      }
      card.append(top, track, stats, actions);
      ui.manager.append(card);
    });
  } catch (error) {
    ui.manager.replaceChildren(textElement("p", "empty", error.message));
  }
}

async function loadSettings() {
  const data = await chrome.storage.local.get({
    avdSettings: { saveAs: true, subfolder: "AVD", theme: "dark" }
  });
  const settings = data.avdSettings || {};
  ui.saveAs.checked = settings.saveAs !== false;
  ui.subfolder.value = settings.subfolder || "AVD";
  ui.theme.value = settings.theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = ui.theme.value;
}
async function saveSettings() {
  try {
    await chrome.storage.local.set({
      avdSettings: {
        saveAs: ui.saveAs.checked,
        subfolder: ui.subfolder.value.trim(),
        theme: ui.theme.value
      }
    });
    document.documentElement.dataset.theme = ui.theme.value;
    status("Settings saved.");
  } catch (error) {
    status(error.message, true);
  }
}

$("settingsToggle").addEventListener("click", () => {
  ui.settingsPanel.hidden = !ui.settingsPanel.hidden;
});
$("saveSettings").addEventListener("click", saveSettings);
$("resetSettings").addEventListener("click", async () => {
  await chrome.storage.local.set({ avdSettings: { saveAs: true, subfolder: "AVD", theme: "dark" } });
  await loadSettings();
  status("Settings reset.");
});
ui.theme.addEventListener("change", () => {
  document.documentElement.dataset.theme = ui.theme.value;
});
ui.scan.addEventListener("click", scanPage);
$("downloadAll").addEventListener("click", startAllDownloads);
$("refreshDownloads").addEventListener("click", refreshDownloads);

(async () => {
  await loadSettings();
  await refreshDownloads();
  refreshTimer = setInterval(refreshDownloads, 1600);
})();
window.addEventListener("unload", () => {
  if (refreshTimer) clearInterval(refreshTimer);
});
