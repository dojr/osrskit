import type { TimelineShot } from "../timeline/timeline.ts";
import { readKind, type ShotKind } from "./shot-kinds.ts";

/**
 * What a picture was taken for, as the server lists it. Read its kind with
 * `readKind`, as the page can be older than the server.
 */
export type ScreenshotRow = [
  taken: string,
  kind: string,
  title: string,
  hash: string,
  number: number | null,
  value: number | null,
  width: number,
  height: number,
  tier: string | null,
];
/** The last one of a list, which the next list goes on from. */
export type ScreenshotCursor = [
  taken: string,
  kind: string,
  title: string,
  hash: string,
];
type Pictured = {
  /** What it is called on the page and in its address. */
  id: string;
  /** On the player's own clock, such as "2026-12-02T11:46:28". */
  taken: string;
  /** Everything it was taken for, such as two levels at once. */
  events: { kind: ShotKind; title: string; detail: string }[];
};
/** One in the account. */
export type SavedScreenshot = Pictured & {
  /** Of the picture, which is also its ID. */
  hash: string;
  width: number;
  height: number;
  /** The IDs of those in the folder that it stands for. */
  same?: string[];
};
/** One that is only in the folder. */
export type FolderScreenshot = Pictured & {
  hash?: undefined;
  shot: TimelineShot;
};
export type Screenshot = SavedScreenshot | FolderScreenshot;

export const screenshotTabs = {
  levels: { label: "Levels", kinds: ["level"] },
  collection: { label: "Collection log", kinds: ["collection", "pet"] },
  bosses: { label: "Bosses", kinds: ["boss", "chest"] },
  clues: { label: "Clues", kinds: ["clue"] },
  drops: { label: "Drops", kinds: ["drop", "kingdom"] },
  tasks: { label: "Tasks", kinds: ["combat-task", "league-task", "diary"] },
  quests: { label: "Quests", kinds: ["quest"] },
  deaths: { label: "Deaths", kinds: ["death"] },
  // And every kind that is not listed above.
  other: { label: "Other", kinds: [] },
} satisfies Record<string, { label: string; kinds: ShotKind[] }>;
export type ScreenshotTab = keyof typeof screenshotTabs;

const tabs = new Map<ShotKind, ScreenshotTab>(
  Object.entries(screenshotTabs).flatMap(([tab, { kinds }]) =>
    kinds.map((kind) => [kind, tab as ScreenshotTab] as const),
  ),
);
export const tabOf = (kind: ShotKind): ScreenshotTab =>
  tabs.get(kind) ?? "other";
export const inTab = ({ events }: Screenshot, tab: ScreenshotTab) =>
  events.some(({ kind }) => tabOf(kind) === tab);
/** Whether all it shows is a death, which there can be thousands of. */
export const isDeath = ({ events }: Screenshot) =>
  events.every(({ kind }) => kind === "death");

const fmt = (count: number) => count.toLocaleString("en-US");

/** Of every kind that `describe` has no case for, which the compiler checks. */
const details = {
  collection: "Collection log",
  "league-task": "League task",
  chest: "Chest",
  quest: "Quest",
  pet: "",
  kingdom: "",
  manual: "",
  other: "",
  maxed: "",
  "about-99": "",
};
function describe(
  kind: ShotKind,
  title: string,
  number: number | null,
  value: number | null,
  tier: string | null,
) {
  switch (kind) {
    case "level":
      // Dink's way to say that it cannot go any higher.
      return { title, detail: number === 127 ? "200M XP" : "Level " + number };
    case "boss":
      return { title, detail: "Kill count: " + fmt(number ?? 0) };
    case "clue":
      return {
        title: title + " clue",
        detail: "Completed: " + fmt(number ?? 0),
      };
    case "drop":
      return {
        title: (number ?? 1) > 1 ? `${title} x ${fmt(number!)}` : title,
        detail: value === null ? "Drop" : fmt(value) + " GP",
      };
    case "death":
      return { title, detail: value === null ? "" : `Lost ${fmt(value)} GP` };
    case "combat-task":
      return { title, detail: tier ? tier + " combat task" : "Combat task" };
    case "diary":
      return { title, detail: tier ? tier + " diary" : "Diary" };
    default:
      return { title: title || "Screenshot", detail: details[kind] };
  }
}

/** What to call one that is not in the account yet. */
export const describeEvent = ({
  kind,
  title,
  number,
  value,
  tier,
}: {
  kind: ShotKind;
  title: string;
  number: number | null;
  value: number | null;
  tier?: string | null;
}) => describe(kind, title, number, value, tier ?? null);

/** Puts together what the same picture was taken for. Keeps the order. */
export function toScreenshots(rows: ScreenshotRow[]) {
  const pictures = new Map<string, SavedScreenshot>();
  for (const row of rows) {
    const [taken, saved, title, hash, number, value, width, height, tier] = row;
    const kind = readKind(saved);
    const event = { kind, ...describe(kind, title, number, value, tier) };
    const picture = pictures.get(hash);
    if (picture) picture.events.push(event);
    else
      pictures.set(hash, {
        ...{ id: hash, hash, width, height, taken },
        events: [event],
      });
  }
  return [...pictures.values()];
}

/**
 * A short number for one in the folder, the same on every visit. It goes in the
 * page's address, which the server can see, so it does not say any names.
 */
function folderId({ id, folder, kind }: TimelineShot) {
  // The same however far up the chosen folder is.
  const text = [folder, kind, id.slice(id.lastIndexOf("/") + 1)].join("/");
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return [a, b].map((part) => (part >>> 0).toString(36)).join("-");
}

/** Puts those in the folder between the account's. What is in both is there once. */
export function withFolder(
  saved: SavedScreenshot[],
  shots: TimelineShot[],
  /** Finds the hash of the account's, for one that is in both. */
  savedAs: (shot: TimelineShot) => string | undefined,
): Screenshot[] {
  if (!shots.length) return saved;
  const same = new Map<string, string[]>();
  const others: FolderScreenshot[] = [];
  for (const shot of shots) {
    const id = folderId(shot);
    const hash = savedAs(shot);
    if (hash) same.set(hash, [...(same.get(hash) ?? []), id]);
    else
      others.push({
        ...{ id, taken: shot.taken, shot },
        events: [{ kind: shot.kind, ...describeEvent(shot) }],
      });
  }
  return [
    ...saved.map((picture) => {
      const ids = same.get(picture.hash);
      return ids ? { ...picture, same: ids } : picture;
    }),
    ...others,
  ].sort((a, b) => (a.taken === b.taken ? 0 : a.taken < b.taken ? 1 : -1));
}
/** Whether it is the one with this ID, or stands for it. */
export const isPicture = (picture: Screenshot, id?: string) =>
  picture.id === id ||
  (picture.hash !== undefined && !!id && !!picture.same?.includes(id));

/** Whether every word is in what it was taken for. */
export function matchesSearch({ events }: Screenshot, search: string) {
  const text = events
    .map(({ title, detail }) => title + " " + detail)
    .join(" ")
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** The month it was taken in, such as "2026-12". */
export const monthOf = ({ taken }: Screenshot) => taken.slice(0, 7);

/** Splits a list by month. Keeps the order. */
export function byMonth(pictures: Screenshot[]) {
  const months = new Map<string, Screenshot[]>();
  for (const picture of pictures) {
    const month = monthOf(picture);
    const list = months.get(month);
    if (list) list.push(picture);
    else months.set(month, [picture]);
  }
  return [...months];
}
