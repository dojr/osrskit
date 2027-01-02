import { skillsAt } from "../character/hiscores.ts";
import type { ShotKind } from "../screenshots/shot-kinds.ts";
import {
  dateOf,
  dayMs,
  groupBy,
  skillLevel,
  time,
  type LevelGain,
  type MaxedAnswers,
  type Timeline,
  type TimelineShot,
} from "./timeline-types.ts";

/** What only happens once, so another one right after it is the same. */
const once = new Set<ShotKind>([
  "level",
  "collection",
  "pet",
  "quest",
  "boss",
  "clue",
  "combat-task",
  "league-task",
  "diary",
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
export function inOrder(shots: TimelineShot[]) {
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

/** From here on, the others may only be missing their screenshot. */
const nearlyMaxed = 18;

/**
 * Finds when they maxed. No screenshot is named after that, so it gets one of its
 * own with the picture of the 99 that did it. Some 99s may have no screenshot, so
 * `answers` has what is known from elsewhere.
 */
export function findMaxed(shots: TimelineShot[], answers: MaxedAnswers) {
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

export function gainsOf(shots: TimelineShot[], known: Map<string, number>) {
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
