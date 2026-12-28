import type { Item } from "./data";
import sets from "./costume-sets.json" with { type: "json" };

// Piece order follows the OSRS Wiki costume room furniture tables.
// https://oldschool.runescape.wiki/w/Costume_room (CC BY-NC-SA 3.0)
export type MissingPiece = { name: string; id: string };
export type LogSection = {
  name: string;
  items: Item[];
  slots?: (Item | MissingPiece)[];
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

function choicesFor(item: Item) {
  const exact = byId.get(item.item_id);
  if (exact) return exact;
  if (item.item_name.startsWith("Graceful ")) return [];
  const key = item.item_name.toLowerCase();
  const base = key.replace(/ ?(?:\(l\))?\((?:or|t)\)$/, "");
  return membership.get(key) ?? membership.get(aliases.get(base) ?? base) ?? [];
}

/**
 * The costume room pieces whose set is not all in there. A piece shared by
 * several sets only needs one of them.
 */
export function incompletePieces(rows: Item[]) {
  const stored = rows
    .filter(
      ({ storage }) =>
        locations.has(storage) || storage === "POH Uncategorised",
    )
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
