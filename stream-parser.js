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

  function assertUnencryptedHls(text) {
    if (/#EXT-X-SESSION-KEY\b/i.test(text) ||
        /#EXT-X-KEY\s*:\s*(?![^,\r\n]*METHOD\s*=\s*NONE)[^\r\n]*/i.test(text)) {
      throw new Error("Encrypted HLS is not supported by AVD.");
    }
  }

  function parseHls(text, manifestUrl) {
    if (typeof text !== "string" || text.length > 5_000_000 ||
        !/^\s*#EXTM3U/m.test(text)) {
      throw new Error("Invalid or oversized HLS playlist.");
    }
    assertUnencryptedHls(text);

    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const variants = [];
    const audioTracks = [];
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
            name: attrs.NAME || "Audio " + (audioTracks.length + 1),
            language: attrs.LANGUAGE || "und",
            groupId: attrs["GROUP-ID"] || "",
            isDefault: attrs.DEFAULT === "YES",
            url: audioUrl,
            inBand: !audioUrl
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
          width: resolution ? Number(resolution[1]) : null,
          height: resolution ? Number(resolution[2]) : null,
          bandwidth: Number(pending["AVERAGE-BANDWIDTH"] || pending.BANDWIDTH || 0),
          codecs: pending.CODECS || "",
          audioGroup: pending.AUDIO || ""
        });
        pending = null;
      }
    }

    return {
      kind: variants.length ? "hls-master" : "hls-media",
      variants,
      audioTracks,
      segmentCount,
      encrypted: false,
      message: variants.length
        ? "Select a rendition and optional alternate audio track."
        : "HLS media playlist detected. It can be muxed only when non-encrypted."
    };
  }

  function parseDash(text) {
    if (typeof text !== "string" || text.length > 5_000_000 ||
        !/<MPD\b/i.test(text)) {
      throw new Error("Invalid or oversized DASH MPD manifest.");
    }
    if (/<ContentProtection\b/i.test(text) ||
        /urn:mpeg:dash:mp4protection/i.test(text)) {
      throw new Error("Protected DASH content is not supported by AVD.");
    }

    const videos = [];
    const audios = [];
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
        const isAudio = mime.includes("audio") || typeHint === "audio";
        const isVideo = mime.includes("video") || typeHint === "video" ||
          Number(attrs.width || 0) > 0 || Number(attrs.height || 0) > 0;
        if (!isAudio && !isVideo) continue;
        const track = {
          id: attrs.id || "",
          index: isAudio ? audios.length : videos.length,
          bandwidth: Number(attrs.bandwidth || 0),
          width: Number(attrs.width || 0) || null,
          height: Number(attrs.height || 0) || null,
          codecs: attrs.codecs || adaptationAttrs.codecs || "",
          mimeType: mime,
          language: adaptationAttrs.lang || "und"
        };
        (isAudio ? audios : videos).push(track);
      }
    }
    if (!videos.length && !audios.length) {
      throw new Error("No selectable DASH audio/video representations found.");
    }
    return {
      kind: "dash",
      variants: videos,
      audioTracks: audios,
      segmentCount: null,
      encrypted: false,
      message: "Non-protected DASH representations detected."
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
    assertUnencryptedHls
  });
})();
