import type { ShotEvent } from "./runelite-screenshots.ts";

/** How many pictures an account can have that were uploaded on the site. */
export const maxUploads = 100;
/** What a picture and its thumbnail can be, in bytes. */
export const maxPicture = 4 * 1024 * 1024;
export const maxThumbnail = 512 * 1024;
/** What the file can be from browsers that cannot make either. */
export const maxOriginal = 16 * 1024 * 1024;

export type UploadAbout = ShotEvent & {
  character: string;
  /** The SHA-256 of the file that RuneLite saved. */
  hash: string;
};
export type UploadResult = "saved" | "rejected";

const kinds = new Set([
  "level",
  "quest",
  "death",
  "pet",
  "collection",
  "combat-task",
  "league-task",
  "boss",
  "chest",
  "clue",
  "drop",
  "kingdom",
  "manual",
  "other",
]);
const isCount = (value: unknown) =>
  value === null || (Number.isSafeInteger(value) && (value as number) >= 0);

/** What the browser says about a picture. Throws for anything it would not. */
export function readAbout(text: unknown): UploadAbout {
  const about: UploadAbout | null =
    typeof text === "string" && text.length < 2000 ? JSON.parse(text) : null;
  if (
    typeof about?.character !== "string" ||
    // With the special world they were in, if any.
    !/^[a-z\d](?:[a-z\d _-]{0,10}[a-z\d])?(?: \([\w' -]{1,40}\))?$/i.test(
      about.character,
    ) ||
    typeof about.hash !== "string" ||
    !/^[0-9a-f]{64}$/.test(about.hash) ||
    !kinds.has(about.kind) ||
    typeof about.title !== "string" ||
    about.title.length > 120 ||
    typeof about.taken !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(about.taken) ||
    Number.isNaN(Date.parse(about.taken + "Z")) ||
    !isCount(about.number) ||
    !isCount(about.value)
  )
    throw Error("Invalid request");
  return about;
}

const text = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(...bytes.subarray(at, at + 4));

/** How large a WebP file's picture is, or nothing if it is not one. */
export function webpSize(bytes: Uint8Array) {
  if (
    bytes.length < 30 ||
    text(bytes, 0) !== "RIFF" ||
    text(bytes, 8) !== "WEBP"
  )
    return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let size: [width: number, height: number] | undefined;
  switch (text(bytes, 12)) {
    case "VP8 ":
      size = [
        view.getUint16(26, true) & 0x3fff,
        view.getUint16(28, true) & 0x3fff,
      ];
      break;
    case "VP8L": {
      const bits = view.getUint32(21, true);
      size = [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
      break;
    }
    case "VP8X":
      size = [
        (view.getUint32(24, true) & 0xffffff) + 1,
        (view.getUint32(26, true) >>> 8) + 1,
      ];
  }
  return size?.[0] && size[1] ? { width: size[0], height: size[1] } : undefined;
}
