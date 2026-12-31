import { z } from "zod";
import { sumDay, type Day, type Place } from "./history.ts";

// What untrusted text has to be to count as history.
const amount = z.number().nonnegative();
const stack = z.tuple([z.int(), z.string().min(1), z.int(), amount.optional()]);
const placesSchema = z.array(
  z.tuple([z.string().min(1), z.string().min(1), z.array(stack)]),
);

const format = "osrskit-history";
const version = 1;

const fileSchema = z.object({
  format: z.literal(format),
  version: z.literal(version),
  days: z.array(z.unknown()),
});
/** A day in a backup, with its items compressed and written as base64. */
const savedDaySchema = z.object({
  character: z.string().min(1),
  day: z.iso.date(),
  time: amount,
  priced: amount.optional(),
  places: z.base64(),
});

// Every day has all of its own items, so that no day depends on another. A large
// account's are about 50 KB, or 15 KB compressed.
const through = (data: BlobPart, stream: CompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer();
export const pack = (places: Place[]) =>
  through(JSON.stringify(places), new CompressionStream("gzip"));
/** Throws if it is not what `pack` makes. */
export async function unpack(packed: ArrayBuffer): Promise<Place[]> {
  const bytes = await through(packed, new DecompressionStream("gzip"));
  return placesSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
}

/** A day with its items as they are saved. */
export type PackedDay = { day: Day; packed: ArrayBuffer };

const toText = (packed: ArrayBuffer) =>
  btoa(
    Array.from(new Uint8Array(packed), (byte) =>
      String.fromCharCode(byte),
    ).join(""),
  );
const fromText = (text: string) =>
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0)).buffer;

/** All history in one file. The format comes first, to tell it from others. */
export const writeHistory = (days: PackedDay[]) =>
  JSON.stringify({
    format,
    version,
    days: days.map(({ day: { character, day, time, priced }, packed }) => ({
      character,
      day,
      time,
      priced,
      // Totals are left out, as they are added up from these.
      places: toText(packed),
    })),
  });

/** Tells a backup of history from the plugin's export and other backups. */
export const isHistory = async (file: Blob) =>
  /^\s*\{\s*"format"\s*:\s*"osrskit-history"/.test(
    // One that cannot be read is explained where it is opened.
    await file
      .slice(0, 200)
      .text()
      .catch(() => ""),
  );

async function readDay(value: unknown): Promise<PackedDay | undefined> {
  const saved = savedDaySchema.safeParse(value);
  if (!saved.success) return undefined;
  const { places: text, ...day } = saved.data;
  try {
    const packed = fromText(text);
    const places = await unpack(packed);
    return { day: sumDay({ ...day, places }), packed };
  } catch {
    // Its items are damaged.
    return undefined;
  }
}

/**
 * Reads a backup. Undefined if it is not one, or from a newer version of the
 * site. Counts the days in it that cannot be read.
 */
export async function readHistory(
  text: string,
): Promise<{ days: PackedDay[]; skipped: number } | undefined> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return undefined;
  }
  const backup = fileSchema.safeParse(json);
  if (!backup.success) return undefined;
  const days: PackedDay[] = [];
  // One at a time, as years of them would be a lot to unpack at once.
  for (const saved of backup.data.days) {
    const day = await readDay(saved);
    if (day) days.push(day);
  }
  return { days, skipped: backup.data.days.length - days.length };
}
