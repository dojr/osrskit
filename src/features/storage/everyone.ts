import type { Item } from "./data";
import {
  deathsCoffer,
  faceValue,
  itemValue,
  totalValue,
  type Valuation,
} from "./log-sort.ts";

/** A character with an open export. */
export type Member = {
  id: string;
  label: string;
  rows: Item[];
};

/** What a character owns. Coins in Death's Coffer cannot be withdrawn. */
export function sumWealth(rows: Item[], by: Valuation) {
  const owned = rows.filter(
    ({ copy, storage }) => !copy && storage !== deathsCoffer,
  );
  return {
    value: totalValue(owned, by),
    /** In GP, with platinum tokens. */
    coins: owned.reduce(
      (total, { item_id, quantity }) =>
        total + (faceValue(item_id) ?? 0) * quantity,
      0,
    ),
  };
}

export type SharedItem = {
  key: string;
  id: string;
  name: string;
  category: string;
  /** Everyone's together. */
  quantity: number;
  value: number;
  /** Who has it, and where. */
  owners: {
    id: string;
    label: string;
    places: { category: string; storage: string; quantity: number }[];
  }[];
};

/**
 * Everyone's items, with the most valuable first. Told apart by name, as notes
 * have an ID of their own. What is in Death's Coffer is listed by itself, and is
 * worth nothing.
 */
export function shareItems(members: Member[], by: Valuation): SharedItem[] {
  const items = new Map<string, SharedItem>();
  for (const { id, label, rows } of members)
    for (const row of rows) {
      const { category, storage, quantity } = row;
      if (row.copy || !quantity) continue;
      const locked = storage === deathsCoffer;
      const key = (locked ? "coffer/" : "item/") + row.item_name;
      let item = items.get(key);
      if (!item)
        items.set(
          key,
          (item = {
            key,
            id: row.item_id || row.iconId || "",
            name: row.item_name,
            category,
            quantity: 0,
            value: 0,
            owners: [],
          }),
        );
      item.quantity += quantity;
      if (!locked) item.value += itemValue(row, by);
      let owner = item.owners.at(-1);
      if (owner?.id !== id)
        item.owners.push((owner = { id, label, places: [] }));
      const same = owner.places.find(
        (place) => place.category === category && place.storage === storage,
      );
      if (same) same.quantity += quantity;
      else owner.places.push({ category, storage, quantity });
    }
  for (const { owners } of items.values())
    for (const { places } of owners)
      places.sort((a, b) => b.quantity - a.quantity);
  return [...items.values()].sort(
    (a, b) =>
      b.value - a.value ||
      b.quantity - a.quantity ||
      a.name.localeCompare(b.name, "en"),
  );
}

/** Finds items by name, ID or location, as the Storage Log does. */
export const matchItems = (items: SharedItem[], term: string) =>
  items.filter(
    ({ id, name, owners }) =>
      name.toLowerCase().includes(term) ||
      id === term ||
      owners.some(({ places }) =>
        places.some(({ storage }) => storage.toLowerCase().includes(term)),
      ),
  );
