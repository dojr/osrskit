// What is kept of a timeline that others can see: what each screenshot was taken
// for, from which the page builds the map again. Folders and old names are not in
// it, and of the pictures only the IDs of the copies that others may see.
import type { PriceOf } from "../screenshots/runelite-screenshots.ts";
import { readKind } from "../screenshots/shot-kinds.ts";
import type { TimelineShot } from "./timeline.ts";

type Row = [
  taken: string,
  kind: string,
  title: string,
  number: number | null,
  value: number | null,
  tier: string | null,
  picture?: string,
];
type Shared = {
  shots: Row[];
  /** What the items were worth then, as they decide what the map shows. */
  prices: Record<string, number>;
};

/** The most that one can be, which is about 30,000 screenshots. */
export const maxTimeline = 1_500_000;

/** Writes a timeline's screenshots. `copies` has the pictures' IDs by hash. */
export function writeTimeline(
  shots: TimelineShot[],
  price: PriceOf,
  copies: ReadonlyMap<string, string>,
) {
  const prices: Shared["prices"] = {};
  for (const { kind, title } of shots) {
    const worth =
      kind === "collection" || kind === "drop" ? price(title) : undefined;
    if (worth) prices[title] = worth;
  }
  return JSON.stringify({
    shots: shots.map(
      ({ taken, kind, title, number, value, tier = null, hash }): Row => {
        const picture = hash && copies.get(hash);
        return picture
          ? [taken, kind, title, number, value, tier, picture]
          : [taken, kind, title, number, value, tier];
      },
    ),
    prices,
  } satisfies Shared);
}

const isText = (value: unknown, most: number) =>
  typeof value === "string" && value.length <= most;
const isNumber = (value: unknown) =>
  value === null || (Number.isFinite(value) && (value as number) >= 0);
export const isPictureId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{16}$/.test(value);
function isRow(row: unknown) {
  if (!Array.isArray(row) || row.length < 6 || row.length > 7) return false;
  const [taken, kind, title, number, value, tier, picture] = row;
  return (
    isText(taken, 19) &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(taken) &&
    !Number.isNaN(Date.parse(taken + "Z")) &&
    isText(kind, 20) &&
    isText(title, 120) &&
    isNumber(number) &&
    isNumber(value) &&
    (tier === null || isText(tier, 20)) &&
    (picture === undefined || isPictureId(picture))
  );
}

/** Reads one. Throws for anything else, so that it cannot be kept or shown. */
export function readTimeline(text: string): Shared {
  if (text.length > maxTimeline) throw Error("Timeline too large");
  const shared = JSON.parse(text) as Shared | null;
  const { shots, prices } = shared ?? {};
  if (
    !Array.isArray(shots) ||
    !shots.length ||
    !shots.every(isRow) ||
    typeof prices !== "object" ||
    prices === null ||
    !Object.values(prices).every((price) => price !== null && isNumber(price))
  )
    throw Error("Invalid timeline");
  return { shots, prices };
}

/** What the map is built from. `read` gets one of the pictures. */
export function openTimeline(
  text: string,
  shown: string[],
  read: (picture: string, small?: boolean) => Promise<Blob>,
): { shots: TimelineShot[]; price: PriceOf } {
  const { shots, prices } = readTimeline(text);
  // Some may have been deleted since.
  const left = new Set(shown);
  return {
    shots: shots.map(
      (
        [taken, kind, title, number, value, tier, picture],
        i,
      ): TimelineShot => ({
        ...{ id: String(i), folder: "" },
        ...{ taken, kind: readKind(kind), title, number, value, tier },
        copy: true,
        read:
          picture && left.has(picture)
            ? (small) => read(picture, small)
            : undefined,
      }),
    ),
    price: (name) => (Object.hasOwn(prices, name) ? prices[name] : undefined),
  };
}

/** Where a picture on a timeline is, or its thumbnail. */
export const timelinePictureUrl = (
  id: string,
  picture: string,
  small = false,
) => `/timeline-picture/${id}/${picture}${small ? "-thumb" : ""}.webp`;
