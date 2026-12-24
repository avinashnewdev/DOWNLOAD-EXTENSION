import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../media-rules.js", import.meta.url), "utf8");
const context = { URL };
vm.runInNewContext(source, context);
const rules = context.AVDMediaRules;

test("accepts common direct video containers", () => {
  for (const extension of ["mkv", "avi", "wmv", "flv", "mpeg", "mpg", "3gp", "3g2", "m2v", "ogm", "mxf", "f4v"]) {
    const result = rules.classifyMedia("https://cdn.example.test/movie." + extension);
    assert.equal(result.kind, "file");
    assert.equal(result.mediaType, "video");
    assert.equal(result.extension, extension);
  }
});

test("accepts direct MP4 URL with signed query", () => {
  const result = rules.classifyMedia("https://cdn.example.test/movie.mp4?token=abc");
  assert.equal(result.kind, "file");
  assert.equal(result.extension, "mp4");
  assert.equal(result.filename, "movie.mp4");
});

test("accepts direct WebM and extensionless video MIME", () => {
  assert.equal(rules.classifyMedia("https://media.example.test/clip.webm").extension, "webm");
  const extensionless = rules.classifyMedia(
    "https://media.example.test/download?id=42", "video/mp4; codecs=avc1"
  );
  assert.equal(extensionless.filename, "download.mp4");
});

test("accepts common direct audio formats", () => {
  for (const extension of ["mp3", "m4a", "aac", "wav", "flac", "opus", "ogg", "wma", "amr", "ape", "ac3", "eac3", "caf", "m4b", "dsf", "dff"]) {
    const result = rules.classifyMedia("https://cdn.example.test/track." + extension);
    assert.equal(result.kind, "file");
    assert.equal(result.mediaType, "audio");
    assert.equal(result.extension, extension);
  }
});

test("classifies extensionless audio by MIME and preserves video MIME", () => {
  const audio = rules.classifyMedia("https://cdn.example.test/play?id=1", "audio/mpeg");
  assert.equal(audio.extension, "mp3");
  assert.equal(audio.mediaType, "audio");
  const video = rules.classifyMedia("https://cdn.example.test/play?id=2", "video/mp4");
  assert.equal(video.extension, "mp4");
  assert.equal(video.mediaType, "video");
});

test("accepts direct subtitle and caption files", () => {
  for (const extension of ["vtt", "srt", "ass", "ssa", "ttml", "sbv", "scc", "lrc", "smi", "sami", "itt", "cap", "stl", "mpl", "pjs"]) {
    const result = rules.classifyMedia("https://cdn.example.test/captions." + extension);
    assert.equal(result.kind, "file");
    assert.equal(result.mediaType, "subtitle");
    assert.equal(result.extension, extension);
  }
});

test("classifies extensionless subtitles by MIME type", () => {
  const result = rules.classifyMedia("https://cdn.example.test/captions?id=1", "text/vtt");
  assert.equal(result.extension, "vtt");
  assert.equal(result.mediaType, "subtitle");
});

test("classifies HLS and DASH manifests", () => {
  assert.equal(rules.classifyMedia("https://cdn.example.test/master.m3u8").kind, "hls");
  assert.equal(rules.classifyMedia("https://cdn.example.test/manifest.mpd").kind, "dash");
});

test("rejects segments, encryption keys and unsupported extensions", () => {
  for (const ext of ["m4s", "ts", "m2ts", "key", "zip"]) {
    assert.equal(rules.classifyMedia("https://cdn.example.test/file." + ext), null);
  }
});

test("rejects blob, data, ftp and credentialed URLs", () => {
  for (const url of [
    "blob:https://example.test/123",
    "data:video/mp4;base64,AAAA",
    "ftp://example.test/video.mp4",
    "https://user:pass@example.test/video.mp4"
  ]) assert.equal(rules.classifyMedia(url), null);
});

test("sanitizes Windows reserved names and invalid characters", () => {
  assert.equal(rules.sanitizeFilename("CON.mp4", "mp4"), "_CON.mp4");
  assert.equal(rules.sanitizeFilename("bad:name?.mp4", "mp4"), "bad_name_.mp4");
});

test("removes URL fragments but preserves query tokens", () => {
  const result = rules.classifyMedia("https://example.test/movie.mp4?token=abc#chapter");
  assert.equal(result.url, "https://example.test/movie.mp4?token=abc");
});
