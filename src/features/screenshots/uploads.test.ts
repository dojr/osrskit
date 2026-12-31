import assert from "node:assert/strict";
import { test } from "node:test";
import { readAbout, webpSize } from "./uploads.ts";

const about = {
  character: "Iron Al",
  hash: "a".repeat(64),
  kind: "level",
  title: "Attack",
  number: 99,
  value: null,
  taken: "2026-12-02T11:46:28",
};
const send = (change: object) =>
  readAbout(JSON.stringify({ ...about, ...change }));

test("reads what the browser says about a picture", () => {
  assert.deepEqual(send({}), about);
  assert.equal(send({ character: "Al (Demonic Pacts League)" }).number, 99);
});

test("refuses anything that the page would not send", () => {
  for (const change of [
    { character: "" },
    { character: "far too long a name" },
    { character: "Al (<b>)" },
    { hash: "../" + "a".repeat(61) },
    { kind: "spam" },
    { title: "a".repeat(121) },
    { taken: "today" },
    { taken: "2026-13-02T11:46:28" },
    { number: -1 },
    { number: "99" },
    { value: 1.5 },
  ])
    assert.throws(() => send(change), JSON.stringify(change));
  assert.throws(() => readAbout(null));
  assert.throws(() => readAbout("null"));
});

// The start of a file with a picture of 1131 x 1040, in each of its formats.
const webp = (format: string, rest: number[]) =>
  Uint8Array.from([
    ...Buffer.from("RIFF\0\0\0\0WEBP" + format + "\0\0\0\0"),
    ...rest,
    ...Array(20).fill(0),
  ]);

test("reads the size of each kind of WebP file", () => {
  const size = { width: 1131, height: 1040 };
  assert.deepEqual(
    webpSize(webp("VP8 ", [0, 0, 0, 0x9d, 1, 0x2a, 0x6b, 4, 0x10, 4])),
    size,
  );
  const bits = 1130 | (1039 << 14);
  assert.deepEqual(
    webpSize(
      webp("VP8L", [
        0x2f,
        bits & 255,
        (bits >> 8) & 255,
        (bits >> 16) & 255,
        bits >>> 24,
      ]),
    ),
    size,
  );
  assert.deepEqual(
    webpSize(webp("VP8X", [0, 0, 0, 0, 0x6a, 4, 0, 0x0f, 4, 0])),
    size,
  );
});

test("does not take other files for one", () => {
  assert.equal(webpSize(new Uint8Array(10)), undefined);
  assert.equal(webpSize(Uint8Array.from(Buffer.alloc(40, "PNG"))), undefined);
  assert.equal(webpSize(webp("VP8 ", [])), undefined);
});
