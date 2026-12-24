(() => {
  "use strict";

  function parseAttributes(line) {
    const result = {};
    const source = line.includes(":") ? line.slice(line.indexOf(":") + 1) : line;
    const regex = /([A-Z0-9-]+)=("(?:[^"]*)"|[^,]*)/gi;
    let match;
    while ((match = regex.exec(source))) {
      result[match[1].toUpperCase()] = match[2].replace(/^"|"$/g, "");
    }
    return result;
  }

  function resolveUrl(base, value) {
    try {
      const url = new URL(String(value || "").trim(), base);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        return null;
      }
      return url.href;
    } catch {
      return null;
    }
  }

  function getHlsProtection(text) {
    if (/#EXT-X-SESSION-KEY\b/i.test(text)) {
      return { protected: true, scheme: "HLS session key", message: "An HLS session key was detected." };
    }
    const lines = String(text).split(/\r?\n/);
    for (const line of lines) {
      if (!/^#EXT-X-KEY\s*:/i.test(line)) continue;
      const attrs = parseAttributes(line);
      const method = String(attrs.METHOD || "unknown").toUpperCase();
      if (method !== "NONE") {
        return {
          protected: true,
          scheme: "HLS " + method,
          message: "HLS encryption was detected (" + method + ")."
        };
      }
    }
    return { protected: false, scheme: "", message: "" };
  }

  function assertUnencryptedHls(text) {
    const result = getHlsProtection(text);
    if (result.protected) throw new Error(result.message);
  }

  function parseHls(text, manifestUrl) {
    if (typeof text !== "string" || text.length > 5_000_000 ||
        !/^\s*#EXTM3U/m.test(text)) {
      throw new Error("Invalid or oversized HLS playlist.");
    }

    const protection = getHlsProtection(text);
    if (protection.protected) {
      return {
        kind: "hls-protected",
        variants: [],
        audioTracks: [],
        subtitleTracks: [],
        segmentCount: 0,
        encrypted: true,
        protected: true,
        protectionScheme: protection.scheme,
        message: protection.message + " AVD can identify this stream but cannot decrypt or download it."
      };
    }

    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const variants = [];
    const audioTracks = [];
    const subtitleTracks = [];
    let pending = null;
    let segmentCount = 0;

    for (const line of lines) {
      if (line.startsWith("#EXT-X-STREAM-INF:")) {
        pending = parseAttributes(line);
        continue;
      }
      if (line.startsWith("#EXT-X-MEDIA:")) {
        const attrs = parseAttributes(line);
        if (attrs.TYPE === "AUDIO") {
          const audioUrl = attrs.URI ? resolveUrl(manifestUrl, attrs.URI) : null;
          audioTracks.push({
            index: audioTracks.length,
            name: attrs.NAME || "Audio " + (audioTracks.length + 1),
            language: attrs.LANGUAGE || "und",
            groupId: attrs["GROUP-ID"] || "",
            isDefault: attrs.DEFAULT === "YES",
            url: audioUrl,
            inBand: !audioUrl
          });
        } else if (attrs.TYPE === "SUBTITLES") {
          const subtitleUrl = attrs.URI ? resolveUrl(manifestUrl, attrs.URI) : null;
          subtitleTracks.push({
            index: subtitleTracks.length,
            name: attrs.NAME || "Subtitle " + (subtitleTracks.length + 1),
            language: attrs.LANGUAGE || "und",
            groupId: attrs["GROUP-ID"] || "",
            isDefault: attrs.DEFAULT === "YES",
            forced: attrs.FORCED === "YES",
            autoSelect: attrs.AUTOSELECT === "YES",
            url: subtitleUrl
          });
        }
        continue;
      }
      if (line.startsWith("#EXTINF:")) segmentCount++;
      if (!line.startsWith("#") && pending) {
        const resolution = /^(\d+)x(\d+)$/i.exec(pending.RESOLUTION || "");
        const url = resolveUrl(manifestUrl, line);
        if (!url) throw new Error("HLS contains an invalid variant URL.");
        variants.push({
          index: variants.length,
          url,
          name: pending.NAME || "",
          width: resolution ? Number(resolution[1]) : null,
          height: resolution ? Number(resolution[2]) : null,
          frameRate: Number(pending["FRAME-RATE"] || 0) || null,
          bandwidth: Number(pending["AVERAGE-BANDWIDTH"] || pending.BANDWIDTH || 0),
          codecs: pending.CODECS || "",
          audioGroup: pending.AUDIO || "",
          subtitleGroup: pending.SUBTITLES || ""
        });
        pending = null;
      }
    }

    return {
      kind: variants.length ? "hls-master" : "hls-media",
      variants,
      audioTracks,
      subtitleTracks,
      segmentCount,
      encrypted: false,
      protected: false,
      message: variants.length
        ? "Select a rendition, audio track and optional subtitle track."
        : "Unencrypted HLS media playlist detected."
    };
  }

  function hasDashProtection(text) {
    return /<ContentProtection\b/i.test(text) ||
      /urn:mpeg:dash:mp4protection/i.test(text) ||
      /urn:uuid:[0-9a-f-]{32,36}/i.test(text);
  }

  function parseDash(text) {
    if (typeof text !== "string" || text.length > 5_000_000 ||
        !/<MPD\b/i.test(text)) {
      throw new Error("Invalid or oversized DASH MPD manifest.");
    }
    if (hasDashProtection(text)) {
      return {
        kind: "dash-protected",
        variants: [],
        audioTracks: [],
        subtitleTracks: [],
        segmentCount: null,
        encrypted: true,
        protected: true,
        protectionScheme: "DASH ContentProtection",
        message: "DASH ContentProtection was detected. AVD can identify this stream but cannot decrypt or download it."
      };
    }

    const videos = [];
    const audios = [];
    const subtitles = [];
    const adaptationRegex = /<AdaptationSet\b([^>]*)>([\s\S]*?)<\/AdaptationSet>/gi;
    let adaptation;
    while ((adaptation = adaptationRegex.exec(text))) {
      const adaptationAttrs = parseXmlAttributes(adaptation[1]);
      const block = adaptation[2];
      const typeHint = (adaptationAttrs.contentType || adaptationAttrs.mimeType || "").toLowerCase();
      const representationRegex = /<Representation\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Representation>)/gi;
      let representation;
      while ((representation = representationRegex.exec(block))) {
        const attrs = parseXmlAttributes(representation[1]);
        const mime = (attrs.mimeType || adaptationAttrs.mimeType || typeHint).toLowerCase();
        const codecs = attrs.codecs || adaptationAttrs.codecs || "";
        const language = adaptationAttrs.lang || adaptationAttrs["xml:lang"] || "und";
        const isSubtitle = typeHint === "text" || typeHint === "subtitle" ||
          /text\/|ttml|vtt|stpp|wvtt|application\/mp4.*subtitle/i.test(mime + " " + codecs);
        const isAudio = !isSubtitle && (mime.includes("audio") || typeHint === "audio");
        const isVideo = !isSubtitle && (mime.includes("video") || typeHint === "video" ||
          Number(attrs.width || 0) > 0 || Number(attrs.height || 0) > 0);
        if (!isAudio && !isVideo && !isSubtitle) continue;
        if (isSubtitle) {
          subtitles.push({
            id: attrs.id || "",
            index: subtitles.length,
            bandwidth: Number(attrs.bandwidth || 0),
            codecs,
            mimeType: mime,
            language,
            name: adaptationAttrs.label || attrs.id || language,
            forced: String(adaptationAttrs[ "s:role" ] || adaptationAttrs.role || "").toLowerCase() === "forced-subtitle"
          });
          continue;
        }
        const track = {
          id: attrs.id || "",
          index: isAudio ? audios.length : videos.length,
          bandwidth: Number(attrs.bandwidth || 0),
          width: Number(attrs.width || 0) || null,
          height: Number(attrs.height || 0) || null,
          codecs,
          mimeType: mime,
          language
        };
        (isAudio ? audios : videos).push(track);
      }
    }
    if (!videos.length && !audios.length && !subtitles.length) {
      throw new Error("No selectable DASH audio/video/subtitle representations found.");
    }
    return {
      kind: "dash",
      variants: videos,
      audioTracks: audios,
      subtitleTracks: subtitles,
      segmentCount: null,
      encrypted: false,
      protected: false,
      message: "Unprotected DASH representations detected."
    };
  }

  function parseXmlAttributes(source) {
    const result = {};
    const regex = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*"([^"]*)"/g;
    let match;
    while ((match = regex.exec(source))) result[match[1]] = match[2];
    return result;
  }

  function parse(text, manifestUrl, kind) {
    return kind === "hls" ? parseHls(text, manifestUrl) : parseDash(text);
  }

  globalThis.AVDStreamParser = Object.freeze({
    parse,
    parseHls,
    parseDash,
    resolveUrl,
    getHlsProtection,
    hasDashProtection,
    assertUnencryptedHls
  });
})();
