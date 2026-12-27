// Puts a character's screenshots in order as a story of their progress. It only
// goes by RuneLite's file names, so all it knows is what they were taken for.
import { nameKey } from "./players.ts";
import {
  folderCharacter,
  worth,
  type PriceOf,
  type Shot,
  type ShotEvent,
} from "./runelite-screenshots.ts";
import { describeEvent } from "./screenshot-list.ts";

/** A screenshot, which can only be shown while its folder can be read. */
export type TimelineShot = Omit<Shot, "read"> & Partial<Pick<Shot, "read">>;
/** Something worth showing, with what to call it. */
export type Highlight = {
  shot: TimelineShot;
  title: string;
  /** Such as "4.4M GP". */
  detail: string;
};
/** A skill and when it was first seen at each level, by day of the timeline. */
export type Skill = { name: string; steps: [day: number, level: number][] };
export type LevelGain = {
  skill: string;
  /** Unless this is the first that is known of it. */
  from?: number;
  to: number;
};
export type Day = {
  /** Such as "2026-12-02". */
  date: string;
  gains: LevelGain[];
  /** Everything else, apart from deaths. */
  others: Highlight[];
  deaths: number;
};
export type Month = {
  /** Such as "2026-12". */
  month: string;
  gains: LevelGain[];
  /** The best first. */
  highlights: Highlight[];
  days: Day[];
  deaths: number;
  /** Those that begin and end in it. */
  gaps: Gap[];
};
/** Days without screenshots, both included. */
export type Gap = { from: string; to: string; days: number };
export type Timeline = {
  start: string;
  /** From the start to the last day, which is this one. */
  end: number;
  /** Both in order, with a gap between the months it reaches across. */
  parts: ({ month: Month } | { gap: Gap })[];
  skills: Skill[];
  /** By day of the timeline, for those that have any. */
  deaths: Map<number, number>;
  activity: Map<number, number>;
  /** What the replay stops at, in order. */
  scenes: (Highlight & { day: number })[];
  total: number;
  deathTotal: number;
  daysPlayed: number;
  gaps: Gap[];
  /** A level that went down, as when two characters were put together. */
  mixedUp?: { skill: string; from: number; to: number; date: string };
};

const dayMs = 86_400_000;
const time = ({ taken }: ShotEvent) => Date.parse(taken + "Z");
const dateOf = ({ taken }: ShotEvent) => taken.slice(0, 10);
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / dayMs);

/** Shorter ones are ordinary breaks. */
const gapDays = 14;
/** RuneLite takes one for each thing that happens, such as a drop being new. */
const sameMoment = 10_000;

/** In order, without those that are there twice. */
function inOrder(shots: TimelineShot[]) {
  const seen = new Set<string>();
  const ordered = shots
    .filter(({ taken, kind, title, number, value }) => {
      const key = [taken, kind, title, number, value].join("\n");
      return !seen.has(key) && seen.add(key);
    })
    // Two levels at once can be taken in the same second.
    .sort((a, b) =>
      a.taken === b.taken
        ? (a.number ?? 0) - (b.number ?? 0)
        : a.taken < b.taken
          ? -1
          : 1,
    );
  // Some deaths are taken twice, once under each name.
  const deaths = ordered.filter(({ title }) => title === "Death").map(time);
  return ordered.filter(
    (shot) =>
      shot.title !== "Doom Death" ||
      !deaths.some((death) => Math.abs(death - time(shot)) <= 2000),
  );
}

const compact = (value: number) =>
  value >= 1e9
    ? (value / 1e9).toFixed(2) + "B"
    : value >= 1e6
      ? (value / 1e6).toFixed(1) + "M"
      : value >= 1e4
        ? Math.round(value / 1e3) + "K"
        : value.toLocaleString("en-US");

function describe(shot: TimelineShot, pet?: string): Highlight {
  const { kind, title, number, value } = shot;
  const { title: name, detail } = describeEvent(shot);
  const as = (title: string, detail = "") => ({ shot, title, detail });
  switch (kind) {
    case "level":
      return title === "Combat"
        ? as("Combat level " + number)
        : as(`${number} ${title}`);
    case "boss":
      return number === 1 ? as("First " + title) : as(title, detail);
    case "clue":
      return number === 1 ? as(`First ${name}`) : as(name, detail);
    case "drop":
      return as(name, value === null ? "" : compact(value) + " GP");
    case "manual":
      return as(title || "Your own screenshot");
    case "pet":
      return as(pet ?? "A new pet", pet ? "Pet" : "");
    default:
      return as(name, detail);
  }
}

/** How much it says about a month, up to 100. Nothing for what never does. */
function interest(shot: TimelineShot, price: PriceOf) {
  const best = worth(shot, price);
  if (best) return best;
  const { kind, title, number, value } = shot;
  // Up to what is worth uploading, which begins at 1M.
  const coins = (value: number) =>
    value >= 1e5 ? 5 + 40 * Math.log10(value / 1e5) : 0;
  switch (kind) {
    case "boss":
      return number === 1 ? 65 : number && number % 500 === 0 ? 45 : 0;
    case "quest":
      return 30;
    case "level":
      if (title === "Combat") return number === 100 ? 45 : 8;
      return number && number % 10 === 0 ? number / 3 : 2;
    case "clue":
      return number === 1 ? 25 : 1;
    case "drop":
      return coins(value ?? 0);
    case "collection":
      return Math.max(4, coins(price(title) ?? 0));
    case "manual":
      return 6;
    case "death":
      return 0;
    default:
      return 1;
  }
}

function gainsOf(shots: TimelineShot[], known: Map<string, number>) {
  const gains = new Map<string, LevelGain>();
  const first = new Map<string, number>();
  for (const { kind, title, number } of shots) {
    if (kind !== "level" || title === "Combat" || number === null) continue;
    const gain = gains.get(title);
    if (gain) gain.to = number;
    else gains.set(title, { skill: title, from: known.get(title), to: number });
    if (!first.has(title)) first.set(title, known.get(title) ?? number - 1);
    known.set(title, number);
  }
  const most = ({ skill, to }: LevelGain) => to - first.get(skill)!;
  return [...gains.values()].sort((a, b) => most(b) - most(a) || b.to - a.to);
}

function groupBy<T>(list: T[], keyOf: (value: T) => string) {
  const groups = new Map<string, T[]>();
  for (const value of list) {
    const key = keyOf(value);
    const group = groups.get(key);
    if (group) group.push(value);
    else groups.set(key, [value]);
  }
  return groups;
}

type Ranked = { shot: TimelineShot; score: number };
/** The best of them, which are all at least this far apart. */
function pickApart(
  ranked: Ranked[],
  most: number,
  apart: number,
  different?: (shot: TimelineShot) => string,
) {
  const picked: TimelineShot[] = [];
  for (const { shot } of ranked) {
    if (picked.length === most) break;
    if (
      picked.every(
        (other) =>
          Math.abs(time(other) - time(shot)) > apart &&
          // The same item again says less than something else.
          (different ? different(other) !== different(shot) : true),
      )
    )
      picked.push(shot);
  }
  return picked;
}

/** Makes a timeline of one character's screenshots, if there are any. */
export function buildTimeline(
  shots: TimelineShot[],
  price: PriceOf = () => undefined,
): Timeline | undefined {
  const all = inOrder(shots);
  if (!all.length) return;
  const start = dateOf(all[0]);
  const end = daysBetween(start, dateOf(all[all.length - 1]));
  const dayOf = (shot: TimelineShot) => daysBetween(start, dateOf(shot));

  // RuneLite does not say which pet it was, but the collection log may.
  const logged = all.filter(({ kind }) => kind === "collection");
  const highlight = (shot: TimelineShot) =>
    describe(
      shot,
      shot.kind === "pet"
        ? logged.find(
            (other) => Math.abs(time(other) - time(shot)) <= sameMoment,
          )?.title
        : undefined,
    );

  const skills = new Map<string, Skill>();
  let mixedUp: Timeline["mixedUp"];
  const deaths = new Map<number, number>();
  const activity = new Map<number, number>();
  for (const shot of all) {
    const day = dayOf(shot);
    activity.set(day, (activity.get(day) ?? 0) + 1);
    if (shot.kind === "death") deaths.set(day, (deaths.get(day) ?? 0) + 1);
    const { kind, title, number } = shot;
    if (kind !== "level" || title === "Combat" || number === null) continue;
    const skill = skills.get(title) ?? { name: title, steps: [] };
    skills.set(title, skill);
    const last = skill.steps.at(-1)?.[1];
    if (last !== undefined && number < last)
      mixedUp ??= { skill: title, from: last, to: number, date: dateOf(shot) };
    if (number !== last) skill.steps.push([day, number]);
  }

  const dates = [...groupBy(all, dateOf).keys()];
  const gaps = dates.slice(1).flatMap((date, i): Gap[] => {
    const days = daysBetween(dates[i], date) - 1;
    return days < gapDays
      ? []
      : [{ from: addDays(dates[i], 1), to: addDays(date, -1), days }];
  });

  const ranked = all
    .map((shot) => ({ shot, score: interest(shot, price) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  const rankedIn = groupBy(ranked, ({ shot }) => shot.taken.slice(0, 7));

  const parts: Timeline["parts"] = [];
  const known = new Map<string, number>();
  const knownByDay = new Map<string, number>();
  let before: string | undefined;
  for (const [month, inMonth] of groupBy(all, ({ taken }) =>
    taken.slice(0, 7),
  )) {
    // From the last day with any in the month before it.
    const gap = gaps.find(({ from, to }) => {
      const next = addDays(to, 1);
      return (
        before !== undefined &&
        addDays(from, -1).startsWith(before) &&
        next.startsWith(month)
      );
    });
    if (gap) parts.push({ gap });
    parts.push({
      month: {
        month,
        gains: gainsOf(inMonth, known),
        highlights: pickApart(
          rankedIn.get(month) ?? [],
          6,
          sameMoment,
          // Pets are all called the same, and each level is a new one.
          ({ kind, title, taken }) =>
            kind === "pet" || kind === "level" ? taken : title,
        ).map(highlight),
        days: [...groupBy(inMonth, dateOf)].map(([date, inDay]) => ({
          date,
          gains: gainsOf(inDay, knownByDay),
          others: inDay
            .filter(
              ({ kind, title }) =>
                kind !== "death" && (kind !== "level" || title === "Combat"),
            )
            .map(highlight),
          deaths: inDay.filter(({ kind }) => kind === "death").length,
        })),
        deaths: inMonth.filter(({ kind }) => kind === "death").length,
        gaps: gaps.filter(
          ({ from, to }) =>
            addDays(from, -1).startsWith(month) &&
            addDays(to, 1).startsWith(month),
        ),
      },
    });
    before = month;
  }

  return {
    start,
    end,
    parts,
    skills: [...skills.values()],
    deaths,
    activity,
    // Often enough to have something new to see, but not a blur.
    scenes: pickApart(ranked, 60, Math.max(1, end / 110) * dayMs)
      .sort((a, b) => time(a) - time(b))
      .map((shot) => ({ ...highlight(shot), day: dayOf(shot) })),
    total: all.length,
    deathTotal: all.filter(({ kind }) => kind === "death").length,
    daysPlayed: dates.length,
    gaps,
    mixedUp,
  };
}

/** What a skill's level was on a day, as far as is known. */
export function levelOn({ steps }: Skill, day: number) {
  let level: number | undefined;
  for (const [from, to] of steps) {
    if (from > day) break;
    level = to;
  }
  return level;
}

/** Which character each folder is of, by the folder that others belong to. */
export type Merged = Record<string, string>;
export type TimelineCharacter = {
  /** The folder that the others belong to. */
  id: string;
  /** The folder that was used last, which has their latest name. */
  latest: string;
  folders: string[];
  shots: TimelineShot[];
};

/** Everyone in the folders, whoever played last first. */
export function charactersOf(
  shots: TimelineShot[],
  merged: Merged,
): TimelineCharacter[] {
  const newest = shots.toSorted((a, b) => (a.taken < b.taken ? 1 : -1));
  return [...groupBy(newest, ({ folder }) => merged[folder] ?? folder)].map(
    ([id, shots]) => ({
      id,
      latest: shots[0].folder,
      folders: [...groupBy(shots, ({ folder }) => folder).keys()],
      shots,
    }),
  );
}

/**
 * Puts folders together that are known to be of one character, by the names of
 * each, the latest first. Only those that `isNew` go to another.
 */
export function guessMerged(
  folders: string[],
  names: string[][],
  isNew: (folder: string) => boolean = () => true,
) {
  const keyOf = (folder: string) => nameKey(folderCharacter(folder));
  const merged: Merged = {};
  for (const folder of folders) {
    const key = keyOf(folder);
    const known = names
      .map((list) => list.map(nameKey))
      .find((list) => list.includes(key)) ?? [key];
    const [first] = folders
      .filter((other) => known.includes(keyOf(other)))
      .sort((a, b) => known.indexOf(keyOf(a)) - known.indexOf(keyOf(b)));
    if (first !== folder && isNew(folder)) merged[folder] = first;
  }
  return merged;
}

/** Moves a folder to another character, or back to one of its own. */
export function moveFolder(merged: Merged, folder: string, to?: string) {
  const next: Merged = {};
  // The rest stay together when the one they belong to leaves.
  const left = Object.keys(merged).filter((other) => merged[other] === folder);
  const heir = to === undefined ? left[0] : to;
  for (const [other, id] of Object.entries(merged)) {
    if (other === folder) continue;
    const now = id === folder ? heir : id;
    if (now !== undefined && now !== other) next[other] = now;
  }
  if (to !== undefined && to !== folder) next[folder] = to;
  return next;
}
