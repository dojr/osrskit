import type { Item } from "./data";
import type { LogSection } from "./house-sets";

export const alphabetical = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

const labels = {
  stored: "Stored order",
  name: "Name",
  quantity: "Quantity",
  value: "Value",
  updated: "Recently updated",
  complete: "Most complete",
};
export type LogSort = keyof typeof labels;

/** Sorts that rank items against each other, so categories would only get in the way. */
export const isRanking = (sort: LogSort) =>
  sort === "quantity" || sort === "value" || sort === "updated";

/** Which GP value to show and rank by. */
export type Valuation = "price" | "alch";
/** Its coins can only be spent on fees, so totals of what is owned skip them. */
export const deathsCoffer = "Death's Coffer";
/** Stored separately from the coffers, so its coins aren't in the coins category. */
const collectionBox = "Grand Exchange Collection Box";
/** What coins and platinum tokens are worth each, by item ID. */
export const faceValue = (id: string) =>
  id === "995" ? 1 : id === "13204" ? 1000 : undefined;

/** Money for the GP total, added up for each place it is in. */
export function balances(rows: Item[]) {
  const places = new Map<
    string,
    { category: string; storage: string; gp: number }
  >();
  for (const { category, storage, item_id, quantity, copy } of rows) {
    const worth = faceValue(item_id);
    if (
      copy ||
      !worth ||
      storage === deathsCoffer ||
      !(
        category === "coins" ||
        category === "death" ||
        storage === collectionBox
      )
    )
      continue;
    const place = places.get(storage) ?? { category, storage, gp: 0 };
    place.gp += worth * quantity;
    places.set(storage, place);
  }
  return [...places.values()];
}

export const itemValue = (item: Item, by: Valuation) =>
  (item[by] ?? 0) * item.quantity;
export const totalValue = (items: Item[], by: Valuation) =>
  items.reduce((total, item) => total + itemValue(item, by), 0);

/** The sorts that can tell the current view's items apart. The first is the default. */
export function sortOptions(view: "location" | "bank" | "house" | "mixed") {
  const sorts: LogSort[] = {
    location: ["name", "quantity", "value", "stored"] as const,
    // Arranged by its owner, so that comes first.
    bank: ["stored", "name", "quantity", "value"] as const,
    house: ["name", "complete", "value", "stored"] as const,
    mixed: ["name", "quantity", "value", "updated", "stored"] as const,
  }[view].slice();
  return sorts.map((value) => ({
    value,
    label: view === "bank" && value === "stored" ? "Bank order" : labels[value],
  }));
}

const byName = (a: Item, b: Item) =>
  alphabetical.compare(a.item_name, b.item_name) ||
  alphabetical.compare(a.storage, b.storage);

/** Ties keep a readable order: by name when ranking, otherwise as stored. */
export function sortItems(items: Item[], sort: LogSort, by: Valuation) {
  switch (sort) {
    case "name":
      return items.toSorted(byName);
    case "quantity":
      return items.toSorted((a, b) => b.quantity - a.quantity || byName(a, b));
    case "value":
      return items.toSorted(
        (a, b) => itemValue(b, by) - itemValue(a, by) || byName(a, b),
      );
    case "updated":
      // "YYYY-MM-DD HH:MM UTC" sorts as text, and items without a time go last.
      return items.toSorted(
        (a, b) =>
          alphabetical.compare(b.updated, a.updated) ||
          alphabetical.compare(a.storage, b.storage),
      );
    default:
      return items;
  }
}

/** The bank as the game shows it, with the main tab first. */
export function bankTabs(items: Item[]): LogSection[] {
  return Array.from({ length: 10 }, (_, tab) => ({
    name: tab ? "Tab " + tab : "Main tab",
    items: items.filter((item) => item.tab === tab),
  })).filter((section) => section.items.length);
}

export const potionStorage = "Potion Storage";
/** Potion Storage as the game groups it, plus the vials it counts in each heading. */
export function potionSections(items: Item[]): LogSection[] {
  const group = ({ item_id, item_name, potion }: Item) =>
    potion?.favourite
      ? "Favourites"
      : item_id === "229"
        ? "Vials"
        : item_name.endsWith("(unf)")
          ? "Unfinished Potions"
          : "Potions";
  return ["Favourites", "Potions", "Unfinished Potions", "Vials"]
    .map((name) => ({
      name,
      items: items.filter((item) => group(item) === name),
    }))
    .filter((section) => section.items.length);
}

/** Sorts costume sets, keeping stored sets, then loose items, then empty sets. */
export function sortSets(sections: LogSection[], sort: LogSort, by: Valuation) {
  if (sort === "stored") return sections;
  const group = ({ items, slots }: LogSection) =>
    slots ? (items.length ? 0 : 2) : 1;
  const missing = ({ slots = [] }: LogSection) =>
    slots.filter((piece) => "id" in piece).length / slots.length;
  const value = ({ items }: LogSection) => totalValue(items, by);
  return sections.toSorted(
    (a, b) =>
      group(a) - group(b) ||
      (sort === "complete" ? missing(a) - missing(b) : 0) ||
      (sort === "value" ? value(b) - value(a) : 0) ||
      alphabetical.compare(a.name, b.name),
  );
}
