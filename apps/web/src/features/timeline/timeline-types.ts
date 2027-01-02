import type { Shot, ShotEvent } from "../screenshots/runelite-screenshots.ts";
import type { ShotKind } from "../screenshots/shot-kinds.ts";

/** A screenshot, from a folder or the account. */
export type TimelineShot = Omit<Shot, "read" | "kind"> & {
  kind: ShotKind;
  /** Of combat tasks and diaries, where that is known. */
  tier?: string | null;
  /** The picture's, if it is in the account. */
  hash?: string;
  /** Whether the picture is a copy that someone shared. */
  copy?: boolean;
  /**
   * Gets the picture, or one that is just large enough for a thumbnail. Missing
   * while its folder cannot be read.
   */
  read?: (small?: boolean) => Promise<Blob>;
};

/** Something worth showing, with what to call it. */
export type Highlight = {
  shot: TimelineShot;
  title: string;
  /** Such as "Collection log". */
  detail: string;
  /** The name of the item or pet that it is, or of what stands for it. */
  item?: string;
  /** In coins, for items that are worth any. */
  value?: number;
  /** The first day it can have been, if only a time around it is known. */
  since?: string;
};

export type LevelGain = { skill: string; to: number };

export type Day = {
  /** Such as "2026-12-02". */
  date: string;
  gains: LevelGain[];
  /** Everything else, apart from deaths. */
  others: Highlight[];
  deaths: number;
};

/** Days without screenshots, both included. */
export type Gap = { from: string; to: string; days: number };

export type Month = {
  /** Such as "2026-12". */
  month: string;
  gains: LevelGain[];
  /** The best first. Those in `pictured` have their picture on the map. */
  pictured: Highlight[];
  highlights: Highlight[];
  /** Whether the last of all skills got to 99. */
  maxed: boolean;
  /** The skills that got to 99. */
  capes: Highlight[];
  /** The best of those without their picture on the map. */
  quests: Highlight[];
  /** The best of all, also of those that have it. */
  items: Highlight[];
  days: Day[];
  deaths: number;
  /** Those that begin and end in it. */
  gaps: Gap[];
};

export type Timeline = {
  /** Both in order, with a gap between the months it reaches across. */
  parts: ({ month: Month } | { gap: Gap })[];
  /** All that it is made of, in order and each once. */
  shots: TimelineShot[];
  daysPlayed: number;
  /**
   * The last 99 that there is a screenshot of, if that is not of all but of most.
   * `wasNot` is with a lower level after it, as then another one was the last.
   */
  maybeMaxed?: { skill: string; taken: string; wasNot?: boolean };
  /** A level that went down, as when two characters were put together. */
  mixedUp?: { skill: string; from: number; to: number; date: string };
};

/**
 * What is known of a 99 that may have been the last of all, by when it was taken:
 * whether it was, or when they maxed.
 */
export type MaxedAnswers = Readonly<Record<string, boolean | string[]>>;

/** A name with screenshots, which is a folder, a character in the account or both. */
export type Source = {
  /** Such as "Zezima" or "Zezima-Deadman". */
  name: string;
  /** When the last one was taken. */
  latest: string;
  /** How many are in the folder. */
  count: number;
  /** The character's ID in the account. */
  account?: string;
};

/**
 * Which character each source is of, by the source that others belong to. One
 * that is of its own on purpose has itself.
 */
export type Merged = Record<string, string>;

export type TimelineCharacter = {
  /** The source that the others belong to. */
  id: string;
  /** The latest first, which has their latest name. */
  sources: Source[];
};

export const dayMs = 86_400_000;
/** RuneLite takes one for each thing that happens, such as a drop being new. */
export const sameMoment = 10_000;
export const about99 = "about-99" satisfies ShotKind;

export const time = ({ taken }: ShotEvent) => Date.parse(taken + "Z");
export const dateOf = ({ taken }: ShotEvent) => taken.slice(0, 10);
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / dayMs);

/** The level of a skill, if it is of one. Dink also sends those above 99. */
export const skillLevel = ({ kind, title, number }: TimelineShot) =>
  kind === "level" && title !== "Combat" && number !== null && number <= 99
    ? number
    : undefined;

/** A 99 without a screenshot, from when it may have been until when it was. */
export const looked99 = (
  skill: string,
  from: string,
  to: string,
): TimelineShot => ({
  ...{ id: about99 + "/" + skill, folder: "", kind: about99, title: skill },
  ...{ taken: to, number: 99, value: null, tier: from.slice(0, 10) },
});

/** Whether it is only known from others, and is no screenshot. */
export const isLookedUp = ({ kind }: { kind: string }) =>
  kind === "maxed" || kind === about99;

export const isQuest = ({ kind }: ShotEvent) => kind === "quest";
export const isItem = ({ kind }: ShotEvent) =>
  kind === "collection" || kind === "drop" || kind === "pet";

export function groupBy<T>(list: T[], keyOf: (value: T) => string) {
  const groups = new Map<string, T[]>();
  for (const value of list) {
    const key = keyOf(value);
    const group = groups.get(key);
    if (group) group.push(value);
    else groups.set(key, [value]);
  }
  return groups;
}
