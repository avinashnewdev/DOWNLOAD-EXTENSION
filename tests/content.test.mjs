import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const rulesSource = await readFile(new URL("../media-rules.js", import.meta.url), "utf8");
const contentSource = await readFile(new URL("../content.js", import.meta.url), "utf8");

test("scans audio players and direct audio download links", () => {
  let messageListener;
  const audioPlayer = {
    tagName: "AUDIO",
    currentSrc: "https://cdn.example.test/song.mp3",
    videoWidth: 0,
    videoHeight: 0,
    getAttribute: () => null,
    querySelectorAll: () => []
  };
  const anchor = {
    href: "https://cdn.example.test/bonus-track.flac",
    type: "audio/flac",
    textContent: "Bonus track",
    getAttribute: name => name === "download" ? "bonus-track.flac" : null
  };
  const track = {
    src: "https://cdn.example.test/captions.vtt",
    getAttribute: name => name === "label" ? "English" : name === "srclang" ? "en" : null
  };
  const context = {
    URL,
    document: {
      title: "Music page",
      querySelectorAll: selector => selector === "video, audio"
        ? [audioPlayer]
        : selector === "track[src]" ? [track]
        : selector === "a[href]" ? [anchor] : []
    },
    location: { hostname: "music.example.test" },
    chrome: {
      runtime: {
        onMessage: {
          addListener: listener => { messageListener = listener; }
        }
      }
    }
  };

  vm.runInNewContext(rulesSource, context);
  vm.runInNewContext(contentSource, context);
  let result;
  messageListener({ type: "AVD_SCAN" }, {}, value => { result = value; });

  assert.equal(result.files.length, 3);
  assert.equal(result.files[0].mediaType, "audio");
  assert.equal(result.files[0].filename, "song.mp3");
  assert.equal(result.files[1].mediaType, "subtitle");
  assert.equal(result.files[1].filename, "captions.vtt");
  assert.equal(result.files[2].mediaType, "audio");
  assert.equal(result.files[2].filename, "bonus-track.flac");
});

test("reports an HTML media player with MediaKeys", () => {
  let messageListener;
  const player = {
    tagName: "VIDEO",
    currentSrc: "https://cdn.example.test/stream.m3u8",
    mediaKeys: {},
    getAttribute: () => null,
    querySelectorAll: () => [],
    videoWidth: 1280,
    videoHeight: 720
  };
  const context = {
    URL,
    document: { title: "Protected test", querySelectorAll: selector => selector === "video, audio" ? [player] : [] },
    location: { hostname: "example.test" },
    chrome: { runtime: { onMessage: { addListener: listener => { messageListener = listener; } } } }
  };
  vm.runInNewContext(rulesSource, context);
  vm.runInNewContext(contentSource, context);
  let result;
  messageListener({ type: "AVD_SCAN" }, {}, value => { result = value; });
  assert.equal(result.protectedPlayerCount, 1);
  assert.equal(result.streams[0].protectedPlayback, true);
});

test("marks YouTube pages so the popup can show official download guidance", () => {
  let messageListener;
  const context = {
    URL,
    document: { title: "YouTube", querySelectorAll: () => [] },
    location: { hostname: "music.youtube.com" },
    chrome: { runtime: { onMessage: { addListener: listener => { messageListener = listener; } } } }
  };
  vm.runInNewContext(rulesSource, context);
  vm.runInNewContext(contentSource, context);
  let result;
  messageListener({ type: "AVD_SCAN" }, {}, value => { result = value; });
  assert.equal(result.isYouTubePage, true);
});
