import { crc32, deflateSync, inflateSync } from "node:zlib";
import {
  iconData,
  iconPixels,
  iconSize,
  paintItems,
  type Drawn,
} from "../../shared/item-image.ts";

// Drawn here rather than uploaded with the export, so that links cannot be used
// to publish other pictures. Cloudflare's free plan allows little time for each
// request, so this only does what the item icons need.

/** Image pixels to a game pixel. */
const scale = 3;

/** An icon's RGBA pixels. Undefined for anything that is not an icon. */
export function readIcon(png: Uint8Array<ArrayBuffer>) {
  const parts = iconData(png);
  return (
    parts &&
    iconPixels(inflateSync(Buffer.concat(parts), { maxOutputLength: iconSize }))
  );
}

function chunk(type: string, data: Uint8Array) {
  const bytes = Buffer.alloc(data.length + 12);
  bytes.writeUInt32BE(data.length, 0);
  bytes.write(type, 4, "latin1");
  bytes.set(data, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), data.length + 8);
  return bytes;
}

/** A PNG of the items in a grid. */
export function drawItems(items: Drawn[]) {
  const { width, height, pixels } = paintItems(items);
  // Enlarged so that apps do not blur it. Repeated lines are stored as no
  // difference from the line above, which leaves little to compress.
  const stride = width * scale * 3 + 1;
  const lines = new Uint8Array(stride * height * scale);
  for (let y = 0; y < height; y++) {
    let to = y * scale * stride + 1;
    for (let from = y * width * 3; from < (y + 1) * width * 3; from += 3)
      for (let i = 0; i < scale; i++) {
        lines[to++] = pixels[from];
        lines[to++] = pixels[from + 1];
        lines[to++] = pixels[from + 2];
      }
    for (let i = 1; i < scale; i++) lines[(y * scale + i) * stride] = 2;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width * scale, 0);
  header.writeUInt32BE(height * scale, 4);
  // 8 bits each of RGB.
  header.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(lines, { level: 1 })),
    chunk("IEND", new Uint8Array()),
  ]);
}
