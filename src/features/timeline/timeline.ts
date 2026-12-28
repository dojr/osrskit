// Puts a character's screenshots in order as a story of their progress. All it
// goes by is what they were taken for, as said by RuneLite's file names or the
// account.
import { skillsAt } from "../character/hiscores.ts";
import { nameKey } from "../storage/players.ts";
import {
  folderCharacter,
  worth,
  type PriceOf,
  type Shot,
  type ShotEvent,
} from "../screenshots/runelite-screenshots.ts";
import { describeEvent } from "../screenshots/screenshot-list.ts";

/** A screenshot, from a folder or the account. */
export type TimelineShot = Omit<Shot, "read"> & {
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
/** Days without screenshots, both included. */
export type Gap = { from: string; to: string; days: number };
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

const dayMs = 86_400_000;
const time = ({ taken }: ShotEvent) => Date.parse(taken + "Z");
const dateOf = ({ taken }: ShotEvent) => taken.slice(0, 10);
const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / dayMs);

/** Shorter ones are ordinary breaks. */
const gapDays = 14;
/** RuneLite takes one for each thing that happens, such as a drop being new. */
const sameMoment = 10_000;

/** What only happens once, so another one right after it is the same. */
const once = new Set([
  ...["level", "collection", "pet", "quest", "boss", "clue"],
  ...["combat-task", "league-task", "diary"],
]);
/** Dink's come in a little later than RuneLite's own of the same thing. */
const twinMs = 60_000;
/** Whether the later of two that are called the same is the other one again. */
function isTwin(a: TimelineShot, b: TimelineShot) {
  const apart = time(b) - time(a);
  return (
    apart === 0 ||
    (apart <= twinMs &&
      once.has(a.kind) &&
      // All chompy bird hats are called the same. Only Dink says the price.
      (a.kind !== "collection" || (a.value === null) !== (b.value === null)))
  );
}
/** What two have to share to be of the same thing. */
const thingOf = ({ kind, title, number }: TimelineShot) =>
  [kind, kind === "pet" ? "" : title, number].join("\n");
const inTurn = (
  a: TimelineShot,
  b: TimelineShot,
): [TimelineShot, TimelineShot] => (a.taken <= b.taken ? [a, b] : [b, a]);
/** One from what both say, with the picture that is the closest by. */
const joined = (a: TimelineShot, b: TimelineShot): TimelineShot => ({
  ...a,
  // Only Dink says which pet it was.
  title: a.kind === "pet" && a.title === "Pet" ? b.title : a.title,
  tier: a.tier ?? b.tier,
  hash: a.hash ?? b.hash,
  read: a.read ?? b.read,
});

/** In order, without those that are there twice. */
function inOrder(shots: TimelineShot[]) {
  const ordered: TimelineShot[] = [];
  const latest = new Map<string, number>();
  for (const shot of shots.toSorted((a, b) =>
    a.taken === b.taken
      ? // Two levels at once can be taken in the same second.
        (a.number ?? 0) - (b.number ?? 0)
      : a.taken < b.taken
        ? -1
        : 1,
  )) {
    const key = thingOf(shot);
    const at = latest.get(key);
    const last = at === undefined ? undefined : ordered[at];
    if (last && isTwin(last, shot)) ordered[at!] = joined(last, shot);
    else latest.set(key, ordered.push(shot) - 1);
  }
  const deaths = ordered.filter(({ title }) => title === "Death");
  // Only Dink says what was lost, so that is how to tell its deaths.
  const own = deaths.filter(({ value }) => value === null);
  const paired = new Set<TimelineShot>();
  return ordered.filter((shot) => {
    // Some deaths are taken twice, once under each name.
    if (shot.title === "Doom Death")
      return !deaths.some(
        (death) => Math.abs(time(death) - time(shot)) <= 2000,
      );
    if (shot.title !== "Death" || shot.value === null) return true;
    const twin = own.find(
      (death) =>
        !paired.has(death) && Math.abs(time(death) - time(shot)) <= twinMs,
    );
    if (twin) paired.add(twin);
    return !twin;
  });
}

/**
 * Which of the account's each in the folder is, for those that are in both. It
 * is the same file, or what Dink sent of the same thing. Each is only one.
 */
export function findSame(shots: TimelineShot[], saved: TimelineShot[]) {
  const same = new Map<TimelineShot, TimelineShot>();
  const taken = new Set<TimelineShot>();
  function match(
    keyOf: (shot: TimelineShot) => string,
    fits: (shot: TimelineShot, other: TimelineShot) => boolean,
  ) {
    const left = groupBy(
      saved.filter((other) => !taken.has(other)),
      keyOf,
    );
    for (const shot of shots) {
      if (same.has(shot)) continue;
      const others = left.get(keyOf(shot));
      const at = others?.findIndex((other) => fits(shot, other)) ?? -1;
      if (at < 0) continue;
      const [other] = others!.splice(at, 1);
      taken.add(other);
      same.set(shot, other);
    }
  }
  match(
    (shot) => shot.taken + "\n" + thingOf(shot),
    () => true,
  );
  match(thingOf, (shot, other) =>
    shot.kind === "death"
      ? shot.title === "Death" &&
        (shot.value === null) !== (other.value === null) &&
        Math.abs(time(other) - time(shot)) <= twinMs
      : once.has(shot.kind) && isTwin(...inTurn(shot, other)),
  );
  return same;
}

/** The level of a skill, if it is of one. Dink also sends those above 99. */
export const skillLevel = ({ kind, title, number }: TimelineShot) =>
  kind === "level" && title !== "Combat" && number !== null && number <= 99
    ? number
    : undefined;

const about99 = "about-99";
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

/** From here on, the others may only be missing their screenshot. */
const nearlyMaxed = 18;

/**
 * What is known of a 99 that may have been the last of all, by when it was taken:
 * whether it was, or when they maxed.
 */
export type MaxedAnswers = Readonly<Record<string, boolean | string[]>>;

/**
 * Finds when they maxed. No screenshot is named after that, so it gets one of its
 * own with the picture of the 99 that did it. Some 99s may have no screenshot, so
 * `answers` has what is known from elsewhere.
 */
function findMaxed(shots: TimelineShot[], answers: MaxedAnswers) {
  // It is known already for a timeline that was shared.
  if (shots.some(({ kind }) => kind === "maxed")) return { maxed: [] };
  const maxedAt = (taken: string, shot?: TimelineShot): TimelineShot => ({
    ...(shot ?? { folder: "", value: null }),
    id: (shot?.id ?? taken) + "/maxed",
    taken: shot?.taken ?? taken,
    kind: "maxed",
    title: "Maxed",
    number: skillsAt(taken.slice(0, 10)).length * 99,
  });
  const maxed: TimelineShot[] = [];
  const done = new Map<string, TimelineShot>();
  let maybe: Timeline["maybeMaxed"];
  for (const shot of shots) {
    const level = skillLevel(shot);
    if (level === undefined || done.has(shot.title)) continue;
    // They were not done yet.
    if (maybe) maybe = { ...maybe, wasNot: true };
    if (level !== 99) continue;
    done.set(shot.title, shot);
    const all = skillsAt(dateOf(shot));
    const left = all.filter((skill) => !done.has(skill)).length;
    if (!left || answers[shot.taken] === true)
      maxed.push(maxedAt(shot.taken, shot));
    else if (all.length - left >= nearlyMaxed)
      maybe = { skill: shot.title, taken: shot.taken };
  }
  if (maxed.length || !maybe) return { maxed };
  const known = answers[maybe.taken];
  if (!Array.isArray(known)) return { maxed, maybe };
  return {
    maxed: known.map((at) => {
      const apart = (shot: TimelineShot) =>
        Math.abs(time(shot) - Date.parse(at + "Z"));
      const [closest] = [...done.values()].sort((a, b) => apart(a) - apart(b));
      return maxedAt(at, apart(closest) < dayMs ? closest : undefined);
    }),
    maybe,
  };
}

const fmt = (count: number) => count.toLocaleString("en-US");
const compact = (value: number) =>
  value >= 1e9
    ? (value / 1e9).toFixed(2) + "B"
    : value >= 999_500
      ? (value / 1e6).toFixed(1) + "M"
      : value >= 1e4
        ? Math.round(value / 1e3) + "K"
        : value.toLocaleString("en-US");

/** Such as "4.4M GP". */
export const coins = (value: number) =>
  compact(value).replace(/\.0+(?=[MB])/, "") + " GP";

const tiers = [
  ["insane", 10_000_000],
  ["high", 1_000_000],
  ["medium", 100_000],
  ["low", 20_000],
] as const;
/** How RuneLite's Ground Items colors it, unless it is worth too little. */
export const itemTier = (value: number) =>
  tiers.find(([, above]) => value > above)?.[0];

const capeNames: Record<string, string> = {
  Construction: "Construct.",
  Ranged: "Ranging",
};
const skillcape = (skill: string) => `${capeNames[skill] ?? skill} cape`;

function describe(shot: TimelineShot, price: PriceOf, pet?: string): Highlight {
  const { kind, title, number, value } = shot;
  const { title: name, detail } = describeEvent(shot);
  const as = (title: string, detail = "", item?: string, value?: number) => ({
    ...{ shot, title, detail, item },
    value: value || undefined,
  });
  switch (kind) {
    case "level":
      if (title === "Combat") return as("Combat level " + number);
      // Dink's way to say that it cannot go any higher.
      if (number === 127) return as(`200M ${title} XP`);
      return as(
        `${number} ${title}`,
        "",
        number === 99 ? skillcape(title) : undefined,
      );
    case about99:
      return {
        ...as(`99 ${title}`, "", skillcape(title)),
        since: shot.tier ?? undefined,
      };
    case "maxed":
      return as(title, `Total level ${fmt(number ?? 0)}`, "Max cape");
    case "boss":
      return number === 1 ? as("First " + title) : as(title, detail);
    case "clue":
      return number === 1 ? as(`First ${name}`) : as(name, detail);
    case "drop":
      // RuneLite wrote what it was worth at the time.
      return as(
        name,
        "Drop",
        title,
        value ?? (price(title) ?? 0) * (number ?? 1),
      );
    case "collection":
      return as(name, detail, title, price(title));
    case "manual":
      return as(title || "Your own screenshot");
    case "pet":
      if (title !== "Pet") return as(title, "Pet", title);
      return pet ? as(pet, "Pet", pet) : as("A new pet");
    default:
      return as(name, detail);
  }
}

/** Untradeable items that take luck or skill, as no price says so. */
const rares = [
  /^(abyssal|kq|vorkath's) head$/i,
  /^(alchemical hydra heads|hydra's (eye|fang|heart))$/i,
  /^(bludgeon (axon|claw|spine)|unsired)$/i,
  /^(noxious (blade|point|pommel)|araxyte fang)$/i,
  /^(thread of elidinis|breach of the scarab|eye of the corruptor)$/i,
  /^(jewel of (amascut|the sun)|cursed phalanx|remnant of .+)$/i,
  /^(metamorphic dust|xeric's (guard|warrior|sentinel|general|champion))$/i,
  /^(sinhaza|icthlarin's) shroud/i,
  /^(dragon defender|fighter torso|elite void (top|robe)|gauntlet cape)$/i,
  /^(avernic treads|celestial ring|imcando hammer)/i,
  /^(curved bone|dark claw|golden tench|jar of .+)$/i,
  / (vestige|champion scroll)$/i,
];
/** How much it says about a month, up to 100. Nothing for what never does. */
function interest(shot: TimelineShot, price: PriceOf) {
  const best = worth(shot, price);
  if (best) return best;
  const { kind, title, number, value } = shot;
  // Up to what is worth uploading, which begins at 1M.
  const coins = (value: number) =>
    value >= 1e5 ? 5 + 40 * Math.log10(value / 1e5) : 0;
  switch (kind) {
    case "maxed":
      // Before anything else.
      return 200;
    case "boss":
      return number === 1 ? 65 : number && number % 500 === 0 ? 45 : 0;
    case "quest":
      return 30;
    case "level":
      if (title === "Combat") return number === 100 ? 45 : 8;
      if (number === 127) return 90;
      return number && number % 10 === 0 ? number / 3 : 2;
    case "clue":
      return number === 1 ? 25 : 1;
    case "drop":
      return coins(value ?? 0);
    case "collection":
      // As much as one of about 3M.
      return rares.some((rare) => rare.test(title))
        ? 60
        : Math.max(4, coins(price(title) ?? 0));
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
  for (const shot of shots) {
    const { title } = shot;
    const number = skillLevel(shot);
    if (number === undefined) continue;
    const gain = gains.get(title);
    if (gain) gain.to = number;
    else gains.set(title, { skill: title, to: number });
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
// Pets are all called the same, and each level is a new one.
const sameThing = ({ kind, title, taken }: TimelineShot) =>
  kind === "pet" || kind === "level" ? taken : title;
/** The best of them, each of another moment and thing. */
function pickApart(ranked: Ranked[], most: number) {
  const picked: TimelineShot[] = [];
  for (const { shot } of ranked) {
    if (picked.length === most) break;
    if (
      picked.every(
        (other) =>
          Math.abs(time(other) - time(shot)) > sameMoment &&
          // The same item again says less than something else.
          sameThing(other) !== sameThing(shot),
      )
    )
      picked.push(shot);
  }
  return picked;
}

export const isQuest = ({ kind }: ShotEvent) => kind === "quest";
export const isItem = ({ kind }: ShotEvent) =>
  kind === "collection" || kind === "drop" || kind === "pet";

/** Makes a timeline of one character's screenshots, if there are any. */
export function buildTimeline(
  shots: TimelineShot[],
  price: PriceOf = () => undefined,
  answers: MaxedAnswers = {},
): Timeline | undefined {
  const taken = inOrder(shots.filter(({ kind }) => kind !== about99));
  if (!taken.length) return;
  const { maxed, maybe } = findMaxed(taken, answers);
  const all = maxed.length ? inOrder([...taken, ...maxed]) : taken;

  // RuneLite does not say which pet it was, but the collection log may.
  const logged = all.filter(({ kind }) => kind === "collection");
  const highlight = (shot: TimelineShot) =>
    describe(
      shot,
      price,
      shot.kind === "pet"
        ? logged.find(
            (other) => Math.abs(time(other) - time(shot)) <= sameMoment,
          )?.title
        : undefined,
    );

  const levels = new Map<string, number>();
  let mixedUp: Timeline["mixedUp"];
  for (const shot of all) {
    const { title } = shot;
    const number = skillLevel(shot);
    if (number === undefined) continue;
    const last = levels.get(title);
    if (last !== undefined && number < last)
      mixedUp ??= { skill: title, from: last, to: number, date: dateOf(shot) };
    levels.set(title, number);
  }

  const got99 = new Set(
    all.filter((shot) => skillLevel(shot) === 99).map(({ title }) => title),
  );
  const looked = shots.filter(
    ({ kind, title }) => kind === about99 && !got99.has(title),
  );
  const months = groupBy(
    [...all, ...looked].sort((a, b) => time(a) - time(b)),
    ({ taken }) => taken.slice(0, 7),
  );

  // Those that were looked up are not of a day, but do keep a month from being in
  // a gap that has nothing else.
  const alone = [...months.values()]
    .filter((inMonth) => inMonth.every((shot) => looked.includes(shot)))
    .flat();
  const dates = [...groupBy([...all, ...alone], dateOf).keys()].sort();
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
  for (const [month, everything] of months) {
    const inMonth = everything.filter((shot) => !looked.includes(shot));
    const capes = everything.filter(
      (shot) => skillLevel(shot) === 99 || looked.includes(shot),
    );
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
    const best = rankedIn.get(month) ?? [];
    const picked = pickApart(best, 6);
    const pictured = picked.slice(0, 2);
    const bestOf = (most: number, ofKind: (shot: TimelineShot) => boolean) =>
      pickApart(
        best.filter(({ shot }) => ofKind(shot)),
        most,
      ).map(highlight);
    parts.push({
      month: {
        month,
        gains: gainsOf(inMonth, known).filter(
          ({ skill, to }) =>
            to === 99 || !capes.some(({ title }) => title === skill),
        ),
        pictured: pictured.map(highlight),
        highlights: picked.slice(2).map(highlight),
        maxed: inMonth.some(({ kind }) => kind === "maxed"),
        capes: capes.map(highlight),
        quests: bestOf(3, (shot) => isQuest(shot) && !pictured.includes(shot)),
        items: bestOf(8, isItem),
        days: [...groupBy(inMonth, dateOf)].map(([date, inDay]) => ({
          date,
          gains: gainsOf(inDay, knownByDay),
          others: inDay
            .filter(
              (shot) => shot.kind !== "death" && skillLevel(shot) === undefined,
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
    parts,
    shots: [...all, ...looked],
    daysPlayed: groupBy(
      all.filter((shot) => !isLookedUp(shot)),
      dateOf,
    ).size,
    maybeMaxed: maybe,
    mixedUp,
  };
}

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
/** What a folder is called here, to compare it by. */
const keyOf = (name: string) => nameKey(folderCharacter(name));

/** Everything there are screenshots of, the latest first. */
export function sourcesOf(
  shots: TimelineShot[],
  saved: { id: string; name: string; latest: string }[],
) {
  const sources = new Map<string, Source>();
  for (const { folder, taken } of shots) {
    const source = sources.get(folder);
    if (!source) sources.set(folder, { name: folder, latest: taken, count: 1 });
    else {
      source.count++;
      if (taken > source.latest) source.latest = taken;
    }
  }
  for (const { id, name, latest } of saved) {
    const folder = [...sources.values()].find(
      (source) => keyOf(source.name) === nameKey(name),
    );
    if (!folder) sources.set(name, { name, latest, count: 0, account: id });
    else {
      folder.account = id;
      if (latest > folder.latest) folder.latest = latest;
    }
  }
  return [...sources.values()].sort((a, b) => (a.latest < b.latest ? 1 : -1));
}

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

/** Everyone there are screenshots of, whoever played last first. */
export function charactersOf(
  sources: Source[],
  merged: Merged,
): TimelineCharacter[] {
  function belongsTo(name: string) {
    const passed = [name];
    while (true) {
      const next = merged[passed.at(-1)!];
      if (next === undefined || next === passed.at(-1)) return passed.at(-1)!;
      const before = passed.indexOf(next);
      // Those that belong to each other are one.
      if (before >= 0) return passed.slice(before).sort()[0];
      passed.push(next);
    }
  }
  return [...groupBy(sources, ({ name }) => belongsTo(name))].map(
    ([id, sources]) => ({ id, sources }),
  );
}

/**
 * Puts together what is known to be of one character, by the names of each, the
 * latest first.
 */
export function guessMerged(sources: string[], names: string[][]) {
  const merged: Merged = {};
  for (const source of sources) {
    const key = keyOf(source);
    const known = names
      .map((list) => list.map(nameKey))
      .find((list) => list.includes(key)) ?? [key];
    const [first] = sources
      .filter((other) => known.includes(keyOf(other)))
      .sort((a, b) => known.indexOf(keyOf(a)) - known.indexOf(keyOf(b)));
    if (first !== source) merged[source] = first;
  }
  return merged;
}

/** Moves a source to another character, or makes it one of its own. */
export function moveSource(merged: Merged, source: string, to = source) {
  // The rest stay together when the one they belong to leaves.
  const left = Object.keys(merged).filter(
    (other) => other !== source && merged[other] === source,
  );
  const heir = to === source ? left[0] : to;
  return {
    ...merged,
    ...Object.fromEntries(left.map((other) => [other, heir])),
    [source]: to,
  };
}
