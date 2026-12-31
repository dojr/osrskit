/**
 * Records, days and trips from Loot Logger's kills. Loot Tracker only has totals
 * without dates, so nothing in here comes from it.
 */
import { utcMediumDateFormat } from "../../shared/time.ts";
import type { Valuation } from "../storage/log-sort.ts";
import { decodeKill } from "./loot-data.ts";

/** What one of an item is worth in both ways. Undefined if it has no price. */
export type Worth = (id: number) => { price?: number; alch?: number };

export type BestDrop = {
  id: number;
  quantity: number;
  value: number;
  /** In seconds, as in the logs. 0 when it has no date. */
  time: number;
};
export type BestKill = {
  items: [number, number][];
  value: number;
  time: number;
};
export type YearLoot = {
  items: Map<number, number>;
  drop: Record<Valuation, BestDrop | undefined>;
  kill: Record<Valuation, BestKill | undefined>;
};
/** A kill with a date. Small, as there can be a hundred thousand of them. */
export type DatedKill = {
  time: number;
  /** Its source's place in the list. */
  source: number;
} & Record<Valuation, number>;

const valuations = ["price", "alch"] as const;
const daySeconds = 86_400;
export const dayOf = (time: number) => Math.floor(time / daySeconds);
export const yearOf = (day: number) =>
  new Date(day * daySeconds * 1000).getUTCFullYear();

/** Reads a source's kills. Those without a date are only in year 0. */
export function readKills(kills: string[], source: number, worth: Worth) {
  const dated: DatedKill[] = [];
  const years = new Map<number, YearLoot>();
  // Looked up once for each item, as most kills drop the same few.
  const known = new Map<number, ReturnType<Worth>>();
  let day = -1;
  let year = 0;
  for (const text of kills) {
    const { time, items } = decodeKill(text);
    if (time && dayOf(time) !== day) {
      day = dayOf(time);
      year = yearOf(day);
    }
    let loot = years.get(time ? year : 0);
    if (!loot) {
      loot = {
        items: new Map(),
        drop: { price: undefined, alch: undefined },
        kill: { price: undefined, alch: undefined },
      };
      years.set(time ? year : 0, loot);
    }
    const total = { price: 0, alch: 0 };
    for (const [id, quantity] of items) {
      loot.items.set(id, (loot.items.get(id) ?? 0) + quantity);
      let each = known.get(id);
      if (!each) known.set(id, (each = worth(id)));
      for (const by of valuations) {
        const value = (each[by] ?? 0) * quantity;
        total[by] += value;
        if (value > (loot.drop[by]?.value ?? 0))
          loot.drop[by] = { id, quantity, value, time };
      }
    }
    for (const by of valuations)
      if (total[by] > (loot.kill[by]?.value ?? 0))
        loot.kill[by] = { items, value: total[by], time };
    if (time) dated.push({ time, source, ...total });
  }
  return { dated, years };
}
export type SourceKills = ReturnType<typeof readKills>;

/** The largest of what `pick` takes from each year, and which source it is from. */
export function best<Found extends { value: number }>(
  sources: Pick<SourceKills, "years">[],
  pick: (loot: YearLoot) => Found | undefined,
  year?: number,
) {
  let most: { source: number; found: Found } | undefined;
  sources.forEach(({ years }, source) => {
    for (const [at, loot] of years) {
      const found = pick(loot);
      if (
        found &&
        (year === undefined || at === year) &&
        found.value > (most?.found.value ?? 0)
      )
        most = { source, found };
    }
  });
  return most;
}

/* ---------- Trips ---------- */

/** Breaks up to this long are part of any trip, such as to bank. */
const shortBreak = 10 * 60;
/** Gaps longer than this say nothing about how long a kill takes. */
const longestKill = 60 * 60;
/** Fewer timed kills than this could all be exceptions. */
const enoughGaps = 5;

/** The middle one, or undefined if there are none. */
export function median(values: number[]) {
  if (!values.length) return undefined;
  const sorted = Float64Array.from(values).sort();
  const middle = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** How long each kill took, from those with another before it by at most `limit`. */
function killTimes(times: number[], limit: number) {
  const taken: number[] = [];
  for (let from = 0; from < times.length;) {
    // Several monsters can die at once, and then share the time it took.
    let to = from;
    while (times[to] === times[from]) to++;
    const gap = from ? times[from] - times[from - 1] : Infinity;
    if (gap <= limit)
      for (let i = from; i < to; i++) taken.push(gap / (to - from));
    from = to;
  }
  return taken;
}

export type Pace = {
  /** The median time per kill in seconds, if there are enough to tell. */
  typical?: number;
  /** A longer time than this without loot ends a trip. */
  limit: number;
};
/** How fast a source is killed, from the times of its kills in order. */
export function paceOf(times: number[]): Pace {
  const usual = (limit: number) => {
    const taken = killTimes(times, limit);
    return taken.length < enoughGaps ? undefined : median(taken);
  };
  const limit = Math.max(shortBreak, 2 * (usual(longestKill) ?? 0));
  return { typical: usual(limit), limit };
}

export type Trip = {
  start: number;
  kills: number;
  value: number;
  /** In seconds, with the usual time for the first kill, as only its end is known. */
  length: number;
  /** Kills by source. */
  sources: Map<number, number>;
};

/** Splits kills, which must be in order, where nothing was looted for too long. */
export function findTrips(
  kills: DatedKill[],
  /** In the order of `source`. */
  paces: Pace[],
  by: Valuation,
) {
  const trips: Trip[] = [];
  let trip: Trip | undefined;
  let last = 0;
  for (const { time, source, [by]: value } of kills) {
    const { typical = 0, limit } = paces[source];
    // A raid can take longer than a break between other kills.
    if (!trip || time - last > limit) {
      trip = {
        start: time,
        kills: 0,
        value: 0,
        length: typical,
        sources: new Map(),
      };
      trips.push(trip);
    } else trip.length += time - last;
    trip.kills++;
    trip.value += value;
    trip.sources.set(source, (trip.sources.get(source) ?? 0) + 1);
    last = time;
  }
  return trips;
}

export const minimumTrip = { minutes: 15, kills: 3 };
/** Undefined for a trip so short that one drop would decide it. */
export const perHour = ({ kills, value, length }: Trip) =>
  kills >= minimumTrip.kills && length >= minimumTrip.minutes * 60
    ? (value * 3600) / length
    : undefined;

/** GP per hour over every trip that is long enough, and how long those were. */
export function averagePerHour(trips: Trip[]) {
  const long = trips.filter((trip) => perHour(trip) !== undefined);
  const length = long.reduce((total, trip) => total + trip.length, 0);
  const value = long.reduce((total, trip) => total + trip.value, 0);
  return length ? { gp: (value * 3600) / length, length } : undefined;
}

export const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
export const gpText = (value: number) => compact.format(value) + " GP";
export const dayText = (day: number) =>
  utcMediumDateFormat.format(day * daySeconds * 1000);

/** A length in its two largest units, such as "2h 5m". */
export function lengthText(seconds: number) {
  if (seconds < 10 && !Number.isInteger(seconds))
    return Math.max(seconds, 0.1).toFixed(1) + "s";
  const pair = (all: number, large: string, small: string) =>
    Math.floor(all / 60) + large + (all % 60 ? " " + (all % 60) + small : "");
  const whole = Math.round(seconds);
  if (whole < 60) return whole + "s";
  if (whole < 3600) return pair(whole, "m", "s");
  const minutes = Math.round(whole / 60);
  return minutes < 6000
    ? pair(minutes, "h", "m")
    : Math.round(minutes / 60).toLocaleString("en-US") + "h";
}

/* ---------- Days and sources ---------- */

export type Count = { kills: number; value: number };
/** What each source gave in these kills. */
export function countSources(kills: DatedKill[], by: Valuation) {
  const sources = new Map<number, Count>();
  for (const { source, [by]: value } of kills) {
    const count = sources.get(source) ?? { kills: 0, value: 0 };
    count.kills++;
    count.value += value;
    sources.set(source, count);
  }
  return sources;
}

/** `top` is the source with the most value, or kills if nothing had a price. */
export type Day = Count & { top: number };
/** The years with kills, newest first. */
export const yearsOf = (kills: DatedKill[]) =>
  [
    ...new Set([...new Set(kills.map(({ time }) => dayOf(time)))].map(yearOf)),
  ].reverse();
export function killsIn(kills: DatedKill[], year: number) {
  const from = Date.UTC(year, 0) / 1000;
  const to = Date.UTC(year + 1, 0) / 1000;
  return kills.filter(({ time }) => time >= from && time < to);
}

/** What was looted on each day since 1970, from kills in order. */
export function countDays(kills: DatedKill[], by: Valuation) {
  const days = new Map<number, Day>();
  for (let from = 0; from < kills.length;) {
    const day = dayOf(kills[from].time);
    let to = from;
    let value = 0;
    while (to < kills.length && dayOf(kills[to].time) === day)
      value += kills[to++][by];
    const [[top]] = [...countSources(kills.slice(from, to), by)].sort(
      ([, a], [, b]) => b.value - a.value || b.kills - a.kills,
    );
    days.set(day, { kills: to - from, value, top });
    from = to;
  }
  return days;
}

/** How dark to draw a day, from 1 to 4, by which quarter of the days it is in. */
export function shades(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const edges = [0.25, 0.5, 0.75].map(
    (part) => sorted[Math.floor((sorted.length - 1) * part)],
  );
  return (value: number) => 1 + edges.filter((edge) => value > edge).length;
}

/** The days of each month in a year, in weeks that start on Monday. */
export const monthsOf = (year: number) =>
  Array.from({ length: 12 }, (_, month) => {
    const first = Date.UTC(year, month) / 1000 / daySeconds;
    const next = Date.UTC(year, month + 1) / 1000 / daySeconds;
    return {
      /** Empty places before the 1st. Day 0 was a Thursday. */
      offset: (((first + 3) % 7) + 7) % 7,
      days: Array.from({ length: next - first }, (_, i) => first + i),
    };
  });
