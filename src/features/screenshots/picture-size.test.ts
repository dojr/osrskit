import assert from "node:assert/strict";
import { test } from "node:test";
import { pictureSize } from "./picture-size.ts";

const png = [
  ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  ...[0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52],
  ...[0, 0, 5, 0xef, 0, 0, 3, 0x22],
];
const start = [0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2];
const frame = [0xff, 0xc0, 0, 17, 8, 3, 0x22, 5, 0xef, 3];

test("reads the size of a PNG and a JPEG", () => {
  const size = { width: 1519, height: 802 };
  assert.deepEqual(pictureSize(Uint8Array.from(png)), {
    type: "image/png",
    ...size,
  });
  for (const rest of [frame, [0xff, ...frame], [0xff, 0xc4, 0, 3, 9, ...frame]])
    assert.deepEqual(pictureSize(Uint8Array.from([...start, ...rest])), {
      type: "image/jpeg",
      ...size,
    });
});

test("does not take other files for one", () => {
  for (const bytes of [
    [],
    png.slice(0, 20),
    [...png.slice(0, 16), ...Array(8).fill(0)],
    start,
    [...start, 0, ...frame],
    [...start, 0xff, 0xe1, 0xff, 0xff, ...frame],
    [...Buffer.from("RIFF\0\0\0\0WEBPVP8 ............")],
  ])
    assert.equal(pictureSize(Uint8Array.from(bytes)), undefined);
});
