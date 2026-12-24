import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(
  new URL("../media-rules.js", import.meta.url),
  "utf8"
);

const context = { URL };
vm.runInNewContext(source, context);
const rules = context.AVDMediaRules;

test("accepts a direct MP4 URL with a query token", () => {
  const result = rules.getDirectMediaInfo(
    "https://cdn.example.test/video.mp4?token=abc"
  );

  assert.equal(result.extension, "mp4");
  assert.equal(result.filename, "video.mp4");
  assert.equal(result.url, "https://cdn.example.test/video.mp4?token=abc");
});

test("accepts direct WebM files", () => {
  const result = rules.getDirectMediaInfo(
    "https://media.example.test/clip.webm"
  );

  assert.equal(result.extension, "webm");
});

test("accepts an extensionless URL only with an allowed video MIME type", () => {
  const result = rules.getDirectMediaInfo(
    "https://media.example.test/download?id=42",
    "video/mp4; codecs=avc1"
  );

  assert.equal(result.extension, "mp4");
  assert.equal(result.filename, "download.mp4");
});

test("rejects HLS, DASH and media segments", () => {
  for (const extension of ["m3u8", "mpd", "m4s", "ts", "key"]) {
    assert.equal(
      rules.getDirectMediaInfo(`https://media.example.test/file.${extension}`),
      null
    );
  }
});

test("rejects blob, data and unsupported protocols", () => {
  assert.equal(
    rules.getDirectMediaInfo("blob:https://example.test/1234"),
    null
  );
  assert.equal(
    rules.getDirectMediaInfo("data:video/mp4;base64,AAAA"),
    null
  );
  assert.equal(
    rules.getDirectMediaInfo("ftp://example.test/video.mp4"),
    null
  );
});

test("rejects unknown file extensions and credentialed URLs", () => {
  assert.equal(
    rules.getDirectMediaInfo("https://example.test/archive.zip"),
    null
  );
  assert.equal(
    rules.getDirectMediaInfo("https://user:pass@example.test/video.mp4"),
    null
  );
});

test("sanitizes Windows-invalid filename characters and reserved names", () => {
  assert.equal(
    rules.sanitizeFilename("bad:name?.mp4", "mp4"),
    "bad_name_.mp4"
  );
  assert.equal(
    rules.sanitizeFilename("CON.mp4", "mp4"),
    "_CON.mp4"
  );
});

test("removes URL fragments from download URLs", () => {
  const result = rules.getDirectMediaInfo(
    "https://example.test/movie.mp4#chapter-2"
  );

  assert.equal(result.url, "https://example.test/movie.mp4");
});
