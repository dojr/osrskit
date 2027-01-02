import type { Item } from "./data";
import sets from "./costume-sets.json" with { type: "json" };
import singles from "./costume-singles.json" with { type: "json" };

// Piece order follows the OSRS Wiki costume room furniture tables.
// https://oldschool.runescape.wiki/w/Costume_room (CC BY-NC-SA 3.0)
export type MissingPiece = {
  name: string;
  id: string;
  /** Set when it may not be missing, as nothing has looked yet. */
  unread?: boolean;
  /** Where it is, if it is owned but kept somewhere else. */
  owned?: string;
};
export type LogSection = {
  name: string;
  items: Item[];
  slots?: (Item | MissingPiece)[];
  /** Shown under the name. */
  note?: string;
  /** Heading to list the section under. */
  group?: string;
};

const catalog = new Map<string, MissingPiece[]>();
type Slot = { name: string; order: number };
const membership = new Map<string, Slot[]>();
const byId = new Map<string, Slot[]>();
const locations = new Map<string, string[]>();

function addSet(name: string, pieces: Record<string, number>) {
  catalog.set(
    name,
    Object.entries(pieces).map(([piece, id], order) => {
      const key = piece.toLowerCase();
      const choices = membership.get(key) ?? [];
      choices.push({ name, order });
      membership.set(key, choices);
      const matches = byId.get(String(id)) ?? [];
      matches.push({ name, order });
      byId.set(String(id), matches);
      return { name: piece, id: String(id) };
    }),
  );
}
for (const [location, groups] of Object.entries(sets)) {
  locations.set(location, Object.keys(groups));
  for (const [name, pieces] of Object.entries(groups)) addSet(name, pieces);
}

// Graceful recolours share names. Inventory IDs are spaced by two for
// earlier colours and by three starting with Agility Arena.
const graceful = new Map([
  [11850, "Original"],
  [13579, "Arceuus"],
  [13591, "Piscarilius"],
  [13603, "Lovakengj"],
  [13615, "Shayzien"],
  [13627, "Hosidius"],
  [13667, "Kourend"],
  [21061, "Agility Arena"],
  [24743, "Hallowed"],
  [25069, "Trailblazer"],
  [27444, "Adventurer"],
  [30045, "Varlamore"],
  [35039, "Fremennik"],
]);
for (const [start, colour] of graceful) {
  const name = `Graceful (${colour})`;
  const parts = ["hood", "cape", "top", "legs", "gloves", "boots"];
  addSet(
    name,
    Object.fromEntries(
      parts.map((part, i) => [
        "Graceful " + part,
        start + i * (start < 21061 ? 2 : 3),
      ]),
    ),
  );
  locations.get("POH Magic Wardrobe")!.push(name);
}

const aliases = new Map([
  ["steel platelegs", "ardougne knight platelegs"],
  ["farmer's shirt", "farmer's jacket"],
  ["smiths gloves (i)", "smiths gloves"],
  ["woodcut. cape", "woodcutting cape"],
]);

/** Remembers what was found for an item, as that never changes. */
const perItem = <T>(find: (item: Item) => T) => {
  const found = new Map<string, T>();
  return (item: Item) => {
    const key = item.item_id + "/" + item.item_name;
    const known = found.get(key);
    if (known !== undefined) return known;
    const value = find(item);
    found.set(key, value);
    return value;
  };
};

const choicesFor = perItem((item): Slot[] => {
  const exact = byId.get(item.item_id);
  if (exact) return exact;
  if (item.item_name.startsWith("Graceful ")) return [];
  const key = item.item_name.toLowerCase();
  const base = key.replace(/ ?(?:\(l\))?\((?:or|t)\)$/, "");
  return membership.get(key) ?? membership.get(aliases.get(base) ?? base) ?? [];
});

// What the furniture takes on its own. Items that hold others are left out, as
// it is not known what happens to those, and so are ones that share a name.
const singleHomes = new Map<string, string>();
for (const [location, names] of Object.entries(singles))
  for (const name of names) singleHomes.set(name.toLowerCase(), location);

function singleFor(item: Item) {
  const key = item.item_name.toLowerCase();
  const base = key.replace(/ \((?:l|or)\)$/, "");
  const name = [key, base].find((name) => singleHomes.has(name));
  return name && { name, location: singleHomes.get(name)! };
}

const setLocations = new Map(
  [...locations].flatMap(([location, sets]) =>
    sets.map((set) => [set, location] as const),
  ),
);
const locationOf = (set: string) => setLocations.get(set)!;

/** The spots that an item could take in the costume room. */
const spots = perItem((item) => {
  const single = singleFor(item);
  return [
    ...choicesFor(item).map(({ name, order }) => ({
      key: `${name}/${order}`,
      location: locationOf(name),
    })),
    ...(single ? [{ key: single.name, location: single.location }] : []),
  ];
});

/** Whether a piece of costume room furniture takes something. */
export const takesCostume = (location: string, item: Item) =>
  spots(item).some((spot) => spot.location === location);

/** Whether something is in every spot that an item could take. */
export function alreadyStored(stored: Item[], item: Item) {
  const taken = new Set(stored.flatMap(spots).map(({ key }) => key));
  const own = spots(item);
  return own.length > 0 && own.every(({ key }) => taken.has(key));
}

/** The costume furniture. */
export const furniture = [...locations.keys()];
/** Whether pieces can be taken out of there, unlike the rest of the house. */
export const inCostumeRoom = (storage: string) =>
  locations.has(storage) || storage === "POH Uncategorised";

/**
 * The costume room pieces whose set is not all in there. A piece shared by
 * several sets only needs one of them.
 */
export function incompletePieces(rows: Item[]) {
  const stored = rows
    .filter(({ storage }) => inCostumeRoom(storage))
    .map((item) => ({ item, choices: choicesFor(item) }));
  const present = new Map<string, Set<number>>();
  for (const { name, order } of stored.flatMap(({ choices }) => choices))
    present.set(name, (present.get(name) ?? new Set()).add(order));
  return new Set(
    stored
      .filter(
        ({ choices }) =>
          choices.length &&
          choices.every(
            ({ name }) => present.get(name)!.size < catalog.get(name)!.length,
          ),
      )
      .map(({ item }) => item),
  );
}

/**
 * The sets that would be complete if these items were put with what is already
 * stored, each with the ones that would go in. What is stored on its own counts
 * as a set of one. Pieces that are already there are left out, as an Ultimate
 * Ironman can only store one of each.
 */
export function completableSets(stored: Item[], extra: Item[]) {
  const choices = (items: Item[]) =>
    items.map((item) => ({ item, slots: choicesFor(item) }));
  const had = choices(stored);
  const added = choices(extra);
  const alone = new Map<string, { location: string; item: Item }>();
  for (const item of extra) {
    const single = singleFor(item);
    if (single && !alone.has(single.name) && !alreadyStored(stored, item))
      alone.set(single.name, { location: single.location, item });
  }
  const whole = [...catalog].flatMap(([name, pieces]) => {
    const inSet = (from: typeof had, order: number) =>
      from.find(({ slots }) =>
        slots.some((slot) => slot.name === name && slot.order === order),
      )?.item;
    const items: Item[] = [];
    for (const order of pieces.keys()) {
      if (inSet(had, order)) continue;
      const item = inSet(added, order);
      if (!item) return [];
      items.push(item);
    }
    return items.length ? [{ name, location: locationOf(name), items }] : [];
  });
  return [
    ...whole,
    ...[...alone.values()].map(({ location, item }) => ({
      name: item.item_name,
      location,
      items: [item],
    })),
  ];
}

export function houseSets(
  items: Item[],
  location: string,
  rows: Item[],
): LogSection[] {
  const choices = items.map(choicesFor);
  // Shared pieces count for each applicable set, but display only once.
  const present = new Map<string, Set<number>>();
  for (const { name, order } of choices.flat()) {
    const stored = present.get(name) ?? new Set();
    stored.add(order);
    present.set(name, stored);
  }
  const groups = new Map<string, { item: Item; order: number }[]>();
  const other: Item[] = [];
  items.forEach((item, i) => {
    const best = choices[i].toSorted(
      (a, b) => present.get(b.name)!.size - present.get(a.name)!.size,
    )[0];
    if (!best) {
      other.push(item);
      return;
    }
    const group = groups.get(best.name) ?? [];
    group.push({ item, order: best.order });
    groups.set(best.name, group);
  });
  const result: LogSection[] = [];
  const empty: LogSection[] = [];
  const names = new Set([...groups.keys(), ...(locations.get(location) ?? [])]);
  // A cape may be on a hanger and sets may be under Uncategorised.
  const elsewhere = new Set(
    rows
      .filter((row) => row.category === "poh" && row.storage !== location)
      .flatMap(choicesFor)
      .map((slot) => slot.name),
  );
  // Sets follow their first stored piece. Empty ones keep the furniture's order.
  for (const name of names) {
    const pieces = groups.get(name) ?? [];
    if (!pieces.length && elsewhere.has(name)) continue;
    const slots = catalog
      .get(name)!
      .flatMap<Item | MissingPiece>((piece, order) => {
        const matches = pieces
          .filter((entry) => entry.order === order)
          .map((entry) => entry.item);
        if (matches.length) return matches;
        if (pieces.length && present.get(name)?.has(order)) return [];
        return [piece];
      });
    (pieces.length ? result : empty).push({
      name,
      items: pieces.map((entry) => entry.item),
      slots,
    });
  }
  if (other.length)
    result.push({
      name: result.length || empty.length ? "Other items" : "",
      items: other,
    });
  return result.concat(empty);
}
