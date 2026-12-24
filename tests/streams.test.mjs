import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../stream-parser.js", import.meta.url), "utf8");
const context = { URL };
vm.runInNewContext(source, context);
const parser = context.AVDStreamParser;

test("parses HLS variants, resolution and bandwidth", () => {
  const playlist = [
    "#EXTM3U",
    "#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=1280x720,CODECS=\"avc1.4d401f,mp4a.40.2\",AUDIO=\"aud\"",
    "720/index.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=854x480",
    "480/index.m3u8"
  ].join("\n");
  const result = parser.parseHls(playlist, "https://cdn.example.test/master.m3u8");
  assert.equal(result.variants.length, 2);
  assert.equal(result.variants[0].height, 720);
  assert.equal(result.variants[0].url, "https://cdn.example.test/720/index.m3u8");
});

test("parses alternate HLS audio renditions", () => {
  const playlist = [
    "#EXTM3U",
    "#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"aud\",NAME=\"English\",LANGUAGE=\"en\",DEFAULT=YES,URI=\"audio/en.m3u8\"",
    "#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=1280x720,AUDIO=\"aud\"",
    "video/720.m3u8"
  ].join("\n");
  const result = parser.parseHls(playlist, "https://cdn.example.test/master.m3u8");
  assert.equal(result.audioTracks[0].name, "English");
  assert.equal(result.audioTracks[0].url, "https://cdn.example.test/audio/en.m3u8");
});

test("reports encrypted HLS playlists as protected without exposing a download option", () => {
  const playlist = "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"\n#EXTINF:5,\nseg.ts";
  const result = parser.parseHls(playlist, "https://cdn.example.test/live.m3u8");
  assert.equal(result.protected, true);
  assert.equal(result.encrypted, true);
  assert.match(result.protectionScheme, /AES-128/);
  assert.equal(result.variants.length, 0);
});

test("allows unencrypted HLS method NONE", () => {
  const result = parser.parseHls(
    "#EXTM3U\n#EXT-X-KEY:METHOD=NONE\n#EXTINF:5,\nseg.ts",
    "https://cdn.example.test/live.m3u8"
  );
  assert.equal(result.kind, "hls-media");
  assert.equal(result.protected, false);
});

test("parses DASH video/audio representations", () => {
  const mpd = [
    "<MPD><Period>",
    '<AdaptationSet contentType="video" mimeType="video/mp4">',
    '<Representation id="v1" bandwidth="2200000" width="1920" height="1080" codecs="avc1"/>',
    '<Representation id="v2" bandwidth="900000" width="1280" height="720"/>',
    "</AdaptationSet>",
    '<AdaptationSet contentType="audio" mimeType="audio/mp4" lang="en">',
    '<Representation id="a1" bandwidth="128000" codecs="mp4a"/>',
    "</AdaptationSet></Period></MPD>"
  ].join("");
  const result = parser.parseDash(mpd);
  assert.equal(result.variants.length, 2);
  assert.equal(result.variants[0].height, 1080);
  assert.equal(result.audioTracks[0].id, "a1");
});

test("reports protected DASH manifests without offering a download", () => {
  const mpd = '<MPD><Period><ContentProtection schemeIdUri="urn:mpeg:dash:mp4protection"/></Period></MPD>';
  const result = parser.parseDash(mpd);
  assert.equal(result.protected, true);
  assert.equal(result.encrypted, true);
  assert.equal(result.protectionScheme, "DASH ContentProtection");
});


test("parses HLS subtitle renditions and language metadata", () => {
  const playlist = [
    "#EXTM3U",
    "#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID=\"subs\",NAME=\"English\",LANGUAGE=\"en\",DEFAULT=YES,FORCED=NO,URI=\"captions/en.m3u8\"",
    "#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=1280x720,SUBTITLES=\"subs\"",
    "video/720.m3u8"
  ].join("\n");
  const result = parser.parseHls(playlist, "https://cdn.example.test/master.m3u8");
  assert.equal(result.subtitleTracks.length, 1);
  assert.equal(result.subtitleTracks[0].name, "English");
  assert.equal(result.subtitleTracks[0].language, "en");
  assert.equal(result.subtitleTracks[0].isDefault, true);
  assert.equal(result.subtitleTracks[0].url, "https://cdn.example.test/captions/en.m3u8");
  assert.equal(result.variants[0].subtitleGroup, "subs");
});

test("parses DASH text subtitle representations", () => {
  const mpd = [
    "<MPD><Period>",
    '<AdaptationSet contentType="text" mimeType="application/mp4" lang="en" codecs="wvtt">',
    '<Representation id="sub-en" bandwidth="5000"/>',
    "</AdaptationSet></Period></MPD>"
  ].join("");
  const result = parser.parseDash(mpd);
  assert.equal(result.subtitleTracks.length, 1);
  assert.equal(result.subtitleTracks[0].id, "sub-en");
  assert.equal(result.subtitleTracks[0].language, "en");
  assert.equal(result.subtitleTracks[0].index, 0);
});

test("detects HLS session-key protection", () => {
  const result = parser.getHlsProtection("#EXTM3U\\n#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES");
  assert.equal(result.protected, true);
});
\ntest("rejects malformed manifests and unsafe relative URLs", () => {
  assert.throws(() => parser.parseHls("not a playlist", "https://cdn.example.test/a.m3u8"));
  assert.equal(parser.resolveUrl("https://cdn.example.test/a.m3u8", "javascript:alert(1)"), null);
});
