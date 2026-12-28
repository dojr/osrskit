// Puts a character's screenshots in order as a story of their progress. All it
// goes by is what they were taken for, as said by RuneLite's file names or the
// account.
import type { PriceOf } from "../screenshots/runelite-screenshots.ts";
import {
  charactersOf,
  guessMerged,
  moveSource,
  sourcesOf,
} from "./timeline-characters.ts";
import { findMaxed, findSame, gainsOf, inOrder } from "./timeline-events.ts";
import {
  coins,
  describe,
  interest,
  itemTier,
  pickApart,
} from "./timeline-highlights.ts";
import {
  about99,
  addDays,
  dateOf,
  daysBetween,
  groupBy,
  isItem,
  isLookedUp,
  isQuest,
  looked99,
  sameMoment,
  skillLevel,
  time,
  type Day,
  type Gap,
  type Highlight,
  type LevelGain,
  type MaxedAnswers,
  type Merged,
  type Month,
  type Source,
  type Timeline,
  type TimelineCharacter,
  type TimelineShot,
} from "./timeline-types.ts";

export {
  charactersOf,
  coins,
  findSame,
  guessMerged,
  isItem,
  isLookedUp,
  isQuest,
  itemTier,
  looked99,
  moveSource,
  skillLevel,
  sourcesOf,
  type Day,
  type Gap,
  type Highlight,
  type LevelGain,
  type MaxedAnswers,
  type Merged,
  type Month,
  type Source,
  type Timeline,
  type TimelineCharacter,
  type TimelineShot,
};

/** Shorter ones are ordinary breaks. */
const gapDays = 14;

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
