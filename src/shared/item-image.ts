// Draws items as the site and the game show them. Both the server and the browser
// use this, and each reads and writes image files in its own way.

/** An icon's RGBA pixels, and the quantity to write on it. */
export type Drawn = { icon?: Uint8Array; quantity: string };

const iconWidth = 36;
const iconHeight = 32;
const columns = 8;
const gapX = 6;
const gapY = 4;
export const padding = 14;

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
 * The compressed part of one of RuneLite's item icons, which all have the same
 * size and format. Undefined for anything else.
 */
export function iconData(png: Uint8Array<ArrayBuffer>) {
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
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 8; at + 12 <= png.length; at += 12 + view.getUint32(at))
    if (typeOf(png, at) === "IDAT")
      parts.push(png.subarray(at + 8, at + 8 + view.getUint32(at)));
  return parts;
}

const iconStride = iconWidth * 4;
/** The size of that part once it is decompressed. */
export const iconSize = (iconStride + 1) * iconHeight;

/** An icon's RGBA pixels, from that part once it is decompressed. */
export function iconPixels(data: Uint8Array) {
  if (data.length !== iconSize) return;
  // Each byte is stored as the difference from a guess based on its neighbours.
  const pixels = new Uint8Array(iconStride * iconHeight);
  for (let y = 0; y < iconHeight; y++) {
    const filter = data[y * (iconStride + 1)];
    for (let x = 0; x < iconStride; x++) {
      const at = y * iconStride + x;
      const left = x >= 4 ? pixels[at - 4] : 0;
      const up = y ? pixels[at - iconStride] : 0;
      const corner = x >= 4 && y ? pixels[at - iconStride - 4] : 0;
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
      pixels[at] = data[y * (iconStride + 1) + 1 + x] + guess;
    }
  }
  return pixels;
}

/**
 * The items in a grid, as RGB with one pixel to a game pixel. `header` leaves that
 * much room above them.
 */
export function paintItems(items: Drawn[], header = 0) {
  const height = heightOf(items.length) + header;
  const canvas = new Uint8Array(width * height * 3);
  const set = (x: number, y: number, color: Color) =>
    canvas.set(color, (y * width + x) * 3);
  // The window's frame and background, each drawn over the one before.
  [borderOuter, borderInner, borderInner, borderOuter, stone].forEach(
    (color, inset) => {
      const line = new Uint8Array((width - 2 * inset) * 3).map(
        (_, i) => color[i % 3],
      );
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
    const top =
      header + padding + Math.floor(i / columns) * (iconHeight + gapY);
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
  return { width, height, pixels: canvas };
}
