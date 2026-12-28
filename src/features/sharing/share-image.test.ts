import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { drawItems, readIcon } from "./share-image.server.ts";

const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const bytes = Buffer.alloc(body.length + 8);
  bytes.writeUInt32BE(data.length, 0);
  bytes.set(body, 4);
  bytes.writeUInt32BE(crc32(body), body.length + 4);
  return bytes;
};
/** An icon stored with a different filter on each line. */
function encode(pixels: Uint8Array, width = 36) {
  const stride = width * 4;
  const lines = Buffer.alloc((stride + 1) * 32);
  const at = (x: number, y: number) =>
    x < 0 || y < 0 ? 0 : pixels[y * stride + x];
  for (let y = 0; y < 32; y++) {
    const filter = y % 5;
    lines[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const [a, b, c] = [at(x - 4, y), at(x, y - 1), at(x - 4, y - 1)];
      const p = a + b - c;
      const nearest = [a, b, c].reduce((best, next) =>
        Math.abs(p - next) < Math.abs(p - best) ? next : best,
      );
      const guess = [0, a, b, (a + b) >> 1, nearest][filter];
      lines[y * (stride + 1) + 1 + x] = at(x, y) - guess;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(32, 4);
  header.set([8, 6], 8);
  const data = deflateSync(lines);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    // Split, as larger images are.
    chunk("IDAT", data.subarray(0, 100)),
    chunk("IDAT", data.subarray(100)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const noise = Uint8Array.from(
  { length: 36 * 32 * 4 },
  (_, i) => (i * i * 7 + i * 13) >> 3,
);

test("reads icons whichever way their lines are stored", () => {
  assert.deepEqual(readIcon(encode(noise)), noise);
});

test("ignores anything that is not an icon", () => {
  assert.equal(readIcon(Buffer.from("<!doctype html>")), undefined);
  assert.equal(readIcon(encode(new Uint8Array(40 * 32 * 4), 40)), undefined);
});

test("draws a row for every eight items", () => {
  const icon = new Uint8Array(36 * 32 * 4).fill(255);
  const sizes = [1, 8, 9, 32].map((count) => {
    const png = drawItems(Array(count).fill({ icon, quantity: "12K" }));
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  });
  assert.deepEqual(sizes, [
    [1074, 180],
    [1074, 180],
    [1074, 288],
    [1074, 504],
  ]);
});

test("leaves the slot empty when an icon is unavailable", () => {
  const png = drawItems([{ quantity: "" }]);
  const length = png.readUInt32BE(33);
  const lines = inflateSync(png.subarray(41, 41 + length));
  assert.equal(lines.length, (1074 * 3 + 1) * 180);
});
