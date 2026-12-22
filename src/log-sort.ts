import type { Item } from "./data.server";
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
export const itemValue = (item: Item, by: Valuation) =>
  (item[by] ?? 0) * item.quantity;
export const totalValue = (items: Item[], by: Valuation) =>
  items.reduce((total, item) => total + itemValue(item, by), 0);

/** The sorts that can tell the current view's items apart. The first is the default. */
export function sortOptions(view: "location" | "house" | "mixed") {
  const sorts: LogSort[] = {
    location: ["name", "quantity", "value", "stored"] as const,
    house: ["name", "complete", "value", "stored"] as const,
    mixed: ["name", "quantity", "value", "updated", "stored"] as const,
  }[view].slice();
  return sorts.map((value) => ({ value, label: labels[value] }));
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
