import { z } from "zod";
import type { Snapshot } from "../storage/data";
import { deathsCoffer, faceValue } from "../storage/log-sort.ts";

/** An item as it was that day, without a price if it had none. */
type Stack = [id: number, name: string, quantity: number, price?: number];
/** Somewhere the plugin had looked inside by then, even if it was empty. */
export type Place = [category: string, name: string, stacks: Stack[]];

/** What a character had one day. What was where is saved apart from it. */
export type Day = {
  character: string;
  /** Such as "2026-12-24", where the player was. */
  day: string;
  /** When the export is from. */
  time: number;
  /** When its prices are from. Not set if there were none. */
  priced?: number;
  /** What everything was worth. Not set without prices. */
  value?: number;
  /** In GP, with platinum tokens. */
  coins: number;
  /** How many storages had been recorded. */
  recorded: number;
};

const dayMs = 86_400_000;
const datedSchema = z.object({ updatedAt: z.string() });
/**
 * When an export is from. Files get a new date when they are copied, so its own
 * comes first. That is when the storage last changed, and CSVs do not have it.
 */
export function exportTime(text: string, modified: number) {
  const parsed = datedSchema.safeParse(JSON.parse(text));
  const time = parsed.success ? Date.parse(parsed.data.updatedAt) : NaN;
  return Number.isNaN(time) ? modified : time;
}

/**
 * Whether prices from now are close enough to what they were then. An export is
 * often opened a few days later, and guide prices do not move much in a week.
 */
export const pricesFit = (time: number, now: number) => now - time < 7 * dayMs;

/** What was where, in every storage that has been looked into. */
export function takePlaces({
  rows,
  storages,
}: Pick<Snapshot, "rows" | "storages">): Place[] {
  const places = new Map<string, Place>();
  const add = (category: string, name: string) => {
    const key = category + "/" + name;
    if (!places.has(key)) places.set(key, [category, name, []]);
    return places.get(key)!;
  };
  for (const { category, name, observed } of storages)
    if (observed) add(category, name);
  for (const row of rows) {
    if (row.copy) continue;
    const { item_id, item_name, quantity, price } = row;
    const id = Number(item_id);
    add(row.category, row.storage)[2].push(
      price ? [id, item_name, quantity, price] : [id, item_name, quantity],
    );
  }
  return [...places.values()];
}

/** Sums up a day. Death's Coffer is left out, as it cannot be withdrawn. */
export function sumDay({
  places,
  ...day
}: Omit<Day, "value" | "coins" | "recorded"> & { places: Place[] }): Day {
  const stacks = places
    .filter(([, name]) => name !== deathsCoffer)
    .flatMap(([, , stacks]) => stacks);
  const total = (stacks: Stack[], price: (stack: Stack) => number) =>
    stacks.reduce((sum, stack) => sum + stack[2] * price(stack), 0);
  return {
    ...day,
    ...(day.priced !== undefined && {
      value: total(stacks, ([, , , price]) => price ?? 0),
    }),
    coins: total(stacks, ([id]) => faceValue(String(id)) ?? 0),
    recorded: places.length,
  };
}

/**
 * Whether to keep `next` for a day instead of `saved`: the last export of the
 * day, with the prices closest to it. Gives the same one in whichever order they
 * are added, so that backups can be.
 */
export function replaces(
  next: Pick<Day, "time" | "priced">,
  saved: Pick<Day, "time" | "priced">,
) {
  if (next.time !== saved.time) return next.time > saved.time;
  return (next.priced ?? Infinity) < (saved.priced ?? Infinity);
}

/** The two days to compare, by position. A week apart, unless chosen. */
export function chosenDays(
  days: Pick<Day, "day">[],
  from?: string,
  to?: string,
): [from: number, to: number] {
  const find = (day?: string) => days.findIndex((other) => other.day === day);
  const end = find(to) > 0 ? find(to) : days.length - 1;
  const start = find(from);
  if (start >= 0 && start < end) return [start, end];
  const weekAgo = new Date(Date.parse(days[end].day) - 7 * dayMs)
    .toISOString()
    .slice(0, 10);
  // The closest one before it, or the first if it is all more recent.
  const before = days.findLastIndex(({ day }) => day <= weekAgo);
  return [Math.max(before, 0), end];
}

export type Change = {
  id: number;
  name: string;
  category: string;
  quantity: number;
  price?: number;
  /** The storages it was taken from and put in. */
  from: string[];
  to: string[];
};
/** A storage that only one of the days has, with what is not explained. */
export type PlaceChange = {
  category: string;
  name: string;
  items: number;
  value: number;
};
export type Changes = {
  gained: Change[];
  lost: Change[];
  moved: Change[];
  /** First recorded in between. Its items may have been there all along. */
  appeared: PlaceChange[];
  /** No longer in the export, so nobody knows what became of its items. */
  vanished: PlaceChange[];
};

export const changeValue = ({ price, quantity }: Change) =>
  (price ?? 0) * quantity;
export const totalChange = (changes: Change[]) =>
  changes.reduce((sum, change) => sum + changeValue(change), 0);
export const totalPlaces = (places: PlaceChange[]) =>
  places.reduce((sum, { value }) => sum + value, 0);

/** Boats can be renamed, but keep their number. */
const placeKey = ([category, name]: Place) =>
  category + "/" + (category === "sailing" ? name.split(" · ")[0] : name);

/**
 * What became of everything between two days. Items that left one storage and
 * turned up in another have moved, even if only one of the days has it. What is
 * left of a storage only one day has is not a gain or a loss, as it was only
 * recorded for the first time, or no longer is. Items are told apart by name, as
 * notes and some variants have an ID of their own.
 */
export function compareDays(before: Place[], after: Place[]): Changes {
  type Side = { place: Place; quantity: number; both: boolean };
  type Entry = { id: number; category: string; price?: number } & Record<
    "out" | "in",
    Side[]
  >;
  const entries = new Map<string, Entry>();
  const quantities = (place?: Place) => {
    const quantities = new Map<string, number>();
    for (const [, name, quantity] of place?.[2] ?? [])
      quantities.set(name, (quantities.get(name) ?? 0) + quantity);
    return quantities;
  };
  // The later prices come first, as those are the ones that count now.
  for (const [category, , stacks] of [...after, ...before])
    for (const [id, name, , price] of stacks) {
      const entry = entries.get(name);
      if (entry) entry.price ??= price;
      else entries.set(name, { id, category, price, out: [], in: [] });
    }

  const byKey = (places: Place[]) =>
    new Map(
      places
        // Counted as spent, like it is in the total.
        .filter(([, name]) => name !== deathsCoffer)
        .map((place) => [placeKey(place), place]),
    );
  const [old, now] = [byKey(before), byKey(after)];
  for (const key of new Set([...old.keys(), ...now.keys()])) {
    const [was, is] = [old.get(key), now.get(key)];
    const [had, has] = [quantities(was), quantities(is)];
    for (const name of new Set([...had.keys(), ...has.keys()])) {
      const change = (has.get(name) ?? 0) - (had.get(name) ?? 0);
      if (!change) continue;
      const side = {
        place: (is ?? was)!,
        quantity: Math.abs(change),
        both: was !== undefined && is !== undefined,
      };
      entries.get(name)![change < 0 ? "out" : "in"].push(side);
    }
  }

  const changes: Changes = {
    gained: [],
    lost: [],
    moved: [],
    appeared: [],
    vanished: [],
  };
  const rest = {
    appeared: new Map<Place, PlaceChange>(),
    vanished: new Map<Place, PlaceChange>(),
  };
  const names = (sides: Side[]) => [
    ...new Set(sides.map(({ place }) => place[1])),
  ];
  for (const [name, entry] of entries) {
    const { id, category, price } = entry;
    // Matched with storages that both days have first.
    const outs = entry.out.sort((a, b) => Number(b.both) - Number(a.both));
    const ins = entry.in.sort((a, b) => Number(b.both) - Number(a.both));
    const change = (quantity: number, from: Side[], to: Side[]) => ({
      id,
      name,
      category,
      quantity,
      price,
      from: names(from),
      to: names(to),
    });
    const sum = (sides: Side[]) =>
      sides.reduce((total, { quantity }) => total + quantity, 0);
    const moved = Math.min(sum(outs), sum(ins));
    /** Takes what moved out of the sides, giving who had it and what is left. */
    const take = (sides: Side[]) => {
      let left = moved;
      const took: Side[] = [];
      const over: Side[] = [];
      for (const side of sides) {
        const part = Math.min(left, side.quantity);
        left -= part;
        if (part) took.push(side);
        if (part < side.quantity)
          over.push({ ...side, quantity: side.quantity - part });
      }
      return [took, over];
    };
    const [from, lost] = take(outs);
    const [to, gained] = take(ins);
    if (moved) changes.moved.push(change(moved, from, to));
    for (const [sides, sure, unsure] of [
      [lost, "lost", "vanished"],
      [gained, "gained", "appeared"],
    ] as const) {
      const known = sides.filter(({ both }) => both);
      if (known.length)
        changes[sure].push(
          sure === "lost"
            ? change(sum(known), known, [])
            : change(sum(known), [], known),
        );
      for (const { place, quantity, both } of sides) {
        if (both) continue;
        const [category, name] = place;
        const storage = rest[unsure].get(place) ?? {
          category,
          name,
          items: 0,
          value: 0,
        };
        storage.items++;
        storage.value += (price ?? 0) * quantity;
        rest[unsure].set(place, storage);
      }
    }
  }
  const byValue = (a: Change, b: Change) =>
    changeValue(b) - changeValue(a) ||
    b.quantity - a.quantity ||
    a.name.localeCompare(b.name, "en");
  for (const kind of ["gained", "lost", "moved"] as const)
    changes[kind].sort(byValue);
  for (const kind of ["appeared", "vanished"] as const)
    changes[kind] = [...rest[kind].values()].sort(
      (a, b) => b.value - a.value || a.name.localeCompare(b.name, "en"),
    );
  return changes;
}

/** An item as it was on the last day it was recorded. */
export type Seen = {
  id: number;
  name: string;
  category: string;
  day: string;
  quantity: number;
  price?: number;
  places: { name: string; quantity: number }[];
};

/** Adds what a day had that no later one did. Days are added latest first. */
export function addSeen(seen: Map<string, Seen>, day: string, places: Place[]) {
  for (const [category, place, stacks] of places)
    for (const [id, name, quantity, price] of stacks) {
      // Such as a counter that is at zero.
      if (!quantity) continue;
      const item = seen.get(name);
      if (!item) {
        seen.set(name, {
          id,
          name,
          category,
          day,
          quantity,
          price,
          places: [{ name: place, quantity }],
        });
        continue;
      }
      if (item.day !== day) continue;
      item.quantity += quantity;
      item.price ??= price;
      const same = item.places.find(({ name }) => name === place);
      if (same) same.quantity += quantity;
      else item.places.push({ name: place, quantity });
    }
}
