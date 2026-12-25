import { crc32, deflateSync, inflateSync } from "node:zlib";

// Drawn here rather than uploaded with the export, so that links cannot be used
// to publish other pictures. Cloudflare's free plan allows little time for each
// request, so this only does what the item icons need.

/** An icon's RGBA pixels, and the quantity to write on it. */
export type Drawn = { icon?: Uint8Array; quantity: string };

const iconWidth = 36;
const iconHeight = 32;
const columns = 8;
const gapX = 6;
const gapY = 4;
const padding = 14;
/** Image pixels to a game pixel. */
const scale = 3;

const width = columns * (iconWidth + gapX) - gapX + 2 * padding;
const heightOf = (items: number) =>
  Math.ceil(items / columns) * (iconHeight + gapY) - gapY + 2 * padding;

type Color = readonly [red: number, green: number, blue: number];
// From osrs.css, where they have the same names.
const borderOuter: Color = [0x38, 0x30, 0x23];
const borderInner: Color = [0x5a, 0x52, 0x45];
const stone: Color = [0x49, 0x40, 0x34];
const shadow: Color = [0, 0, 0];
const yellow: Color = [0xff, 0xff, 0];
const white: Color = [0xff, 0xff, 0xff];
const green: Color = [0, 0xff, 0];

/** The characters of RuneScape Plain 11 that quantities use, with their spacing. */
const glyphs: Record<string, string[]> = {
  "0": [
    "  ###  ",
    " #   # ",
    " #   # ",
    " #   # ",
    " #   # ",
    " #   # ",
    " #   # ",
    "  ###  ",
  ],
  "1": ["  # ", " ## ", "  # ", "  # ", "  # ", "  # ", "  # ", " ###"],
  "2": [
    "  ###  ",
    " #   # ",
    "     # ",
    "    #  ",
    "   #   ",
    "  #    ",
    " #     ",
    " ##### ",
  ],
  "3": [
    "  ##  ",
    " #  # ",
    "    # ",
    "  ##  ",
    "    # ",
    "    # ",
    " #  # ",
    "  ##  ",
  ],
  "4": [" #   ", " #   ", " #   ", " # # ", " # # ", " ####", "   # ", "   # "],
  "5": [
    " #### ",
    " #    ",
    " #    ",
    " ###  ",
    "    # ",
    "    # ",
    " #  # ",
    "  ##  ",
  ],
  "6": [
    "   ##  ",
    "  #  # ",
    " #     ",
    " # ##  ",
    " ##  # ",
    " #   # ",
    " #   # ",
    "  ###  ",
  ],
  "7": [
    " #### ",
    "    # ",
    "   #  ",
    "   #  ",
    "  #   ",
    "  #   ",
    " #    ",
    " #    ",
  ],
  "8": [
    "  ###  ",
    " #   # ",
    " #   # ",
    "  ###  ",
    " #   # ",
    " #   # ",
    " #   # ",
    "  ###  ",
  ],
  "9": [
    "  ###  ",
    " #   # ",
    " #   # ",
    "  #  # ",
    "   ### ",
    "     # ",
    "     # ",
    "     # ",
  ],
  K: [
    " #    ",
    " #  # ",
    " # #  ",
    " ##   ",
    " ##   ",
    " # #  ",
    " #  # ",
    " #   #",
  ],
  M: [
    " #    # ",
    " ##  ## ",
    " # ## # ",
    " #    # ",
    " #    # ",
    " #    # ",
    " #    # ",
    " #    # ",
  ],
};

const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const typeOf = (png: Uint8Array, at: number) =>
  String.fromCharCode(...png.subarray(at + 4, at + 8));

/**
 * The pixels of one of RuneLite's item icons, which all have the same size and
 * format. Undefined for anything else.
 */
export function readIcon(png: Uint8Array) {
  if (png.length < 33 || !signature.every((byte, i) => png[i] === byte)) return;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (
    view.getUint32(16) !== iconWidth ||
    view.getUint32(20) !== iconHeight ||
    // 8 bits each of RGBA, and not interlaced.
    view.getUint32(24) !== 0x08060000 ||
    png[28] !== 0
  )
    return;
  const parts: Uint8Array[] = [];
  for (let at = 8; at + 12 <= png.length; at += 12 + view.getUint32(at))
    if (typeOf(png, at) === "IDAT")
      parts.push(png.subarray(at + 8, at + 8 + view.getUint32(at)));
  const stride = iconWidth * 4;
  const size = (stride + 1) * iconHeight;
  const data = inflateSync(Buffer.concat(parts), { maxOutputLength: size });
  if (data.length !== size) return;
  // Each byte is stored as the difference from a guess based on its neighbours.
  const pixels = new Uint8Array(stride * iconHeight);
  for (let y = 0; y < iconHeight; y++) {
    const filter = data[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x;
      const left = x >= 4 ? pixels[at - 4] : 0;
      const up = y ? pixels[at - stride] : 0;
      const corner = x >= 4 && y ? pixels[at - stride - 4] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const toLeft = Math.abs(up - corner);
        const toUp = Math.abs(left - corner);
        const toCorner = Math.abs(left + up - 2 * corner);
        guess =
          toLeft <= toUp && toLeft <= toCorner
            ? left
            : toUp <= toCorner
              ? up
              : corner;
      }
      pixels[at] = data[y * (stride + 1) + 1 + x] + guess;
    }
  }
  return pixels;
}

function chunk(type: string, data: Uint8Array) {
  const bytes = Buffer.alloc(data.length + 12);
  bytes.writeUInt32BE(data.length, 0);
  bytes.write(type, 4, "latin1");
  bytes.set(data, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), data.length + 8);
  return bytes;
}

/** A PNG of the items in a grid, as the site and the game show them. */
export function drawItems(items: Drawn[]) {
  const height = heightOf(items.length);
  const canvas = new Uint8Array(width * height * 3);
  const set = (x: number, y: number, color: Color) =>
    canvas.set(color, (y * width + x) * 3);
  // The window's frame and background, each drawn over the one before.
  [borderOuter, borderInner, borderInner, borderOuter, stone].forEach(
    (color, inset) => {
      const line = Buffer.alloc((width - 2 * inset) * 3, Buffer.from(color));
      for (let y = inset; y < height - inset; y++)
        canvas.set(line, (y * width + inset) * 3);
    },
  );

  function write(text: string, left: number, top: number, color: Color) {
    for (const character of text) {
      const glyph = glyphs[character];
      if (!glyph) continue;
      glyph.forEach((line, y) => {
        for (let x = 0; x < line.length; x++)
          if (line[x] === "#") set(left + x, top + y, color);
      });
      left += glyph[0].length;
    }
  }
  items.forEach(({ icon, quantity }, i) => {
    const left = padding + (i % columns) * (iconWidth + gapX);
    const top = padding + Math.floor(i / columns) * (iconHeight + gapY);
    for (let y = 0; icon && y < iconHeight; y++) {
      let from = y * iconWidth * 4;
      let to = ((top + y) * width + left) * 3;
      for (let x = 0; x < iconWidth; x++, from += 4, to += 3) {
        const alpha = icon[from + 3] / 255;
        if (!alpha) continue;
        for (let c = 0; c < 3; c++)
          canvas[to + c] =
            icon[from + c] * alpha + canvas[to + c] * (1 - alpha);
      }
    }
    const color = quantity.endsWith("M")
      ? green
      : quantity.endsWith("K")
        ? white
        : yellow;
    write(quantity, left + 1, top + 2, shadow);
    write(quantity, left, top + 1, color);
  });

  // Enlarged so that apps do not blur it. Repeated lines are stored as no
  // difference from the line above, which leaves little to compress.
  const stride = width * scale * 3 + 1;
  const lines = new Uint8Array(stride * height * scale);
  for (let y = 0; y < height; y++) {
    let to = y * scale * stride + 1;
    for (let from = y * width * 3; from < (y + 1) * width * 3; from += 3)
      for (let i = 0; i < scale; i++) {
        lines[to++] = canvas[from];
        lines[to++] = canvas[from + 1];
        lines[to++] = canvas[from + 2];
      }
    for (let i = 1; i < scale; i++) lines[(y * scale + i) * stride] = 2;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width * scale, 0);
  header.writeUInt32BE(height * scale, 4);
  // 8 bits each of RGB.
  header.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from(signature),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(lines, { level: 1 })),
    chunk("IEND", new Uint8Array()),
  ]);
}
