import { faceValue } from "../features/storage/log-sort";
import { createServerFn } from "@tanstack/react-start";
import type { Item } from "../features/storage/data";
import {
  guidePrices,
  highAlchs,
  itemNames,
  tradeableIds,
} from "./prices.server";

/** What an item is worth each, which is 0 if unknown. */
export type Price = { id: number; name: string; price: number };

const loadGuidePrices = createServerFn({ method: "GET" }).handler(() =>
  guidePrices(),
);
const loadTradeableIds = createServerFn({ method: "GET" }).handler(() =>
  tradeableIds(),
);
const loadHighAlchs = createServerFn({ method: "GET" }).handler(() =>
  highAlchs(),
);
const loadNames = createServerFn({ method: "GET" }).handler(() => itemNames());

/** Public price lists. One that is unavailable is empty. */
async function loadPrices() {
  const [prices, alchs] = await Promise.all([
    loadGuidePrices()
      .then((list): Promise<Price[]> => list.json())
      .catch(() => []),
    Promise.all(
      [loadTradeableIds(), loadHighAlchs()].map((loading) =>
        loading.then((list): Promise<Record<string, number>> => list.json()),
      ),
    )
      .then(([ids, alchs]) =>
        Object.entries(ids)
          // When the list was last updated.
          .filter(([name]) => !name.startsWith("%"))
          .map(([name, id]): Price => ({ id, name, price: alchs[name] ?? 0 })),
      )
      .catch(() => []),
  ]);
  return { prices, alchs };
}

/** The game does not always agree with itself, such as on "Blue moon spear" and "Blue Moon spear". */
const sameCase = (name: string) => name.toLowerCase();

function lookup(prices: Price[]) {
  const byId = new Map<string, number>();
  const byName = new Map<string, number | undefined>();
  const ids = new Map<string, string>();
  for (const { id, name: written, price } of prices) {
    const idStr = String(id);
    const name = sameCase(written);
    // Items sharing a name (e.g. charged/uncharged variants) still share a usable icon.
    if (!ids.has(name)) ids.set(name, idStr);
    if (!Number.isFinite(price) || price <= 0) continue;
    byId.set(idStr, price);
    // Notes and worn variants may have a separate ID but share a tradeable name.
    byName.set(name, byName.has(name) ? undefined : price);
  }
  return {
    price: (id: string, name: string) =>
      faceValue(id) ?? byId.get(id) ?? byName.get(sameCase(name)),
    /** An icon ID for this item name, falling back to uncharged/empty tradeable variants. */
    id: (written: string) => {
      const name = sameCase(written);
      return (
        ids.get(name) ??
        ids.get(name + " (u)") ??
        ids.get(name + " (uncharged)") ??
        ids.get(name + " (empty)")
      );
    },
  };
}

export type Lookups = Record<"prices" | "alchs", ReturnType<typeof lookup>> & {
  /** False if a price list was unavailable, so values are too low. */
  complete: boolean;
};
const none: Lookups = {
  prices: lookup([]),
  alchs: lookup([]),
  complete: false,
};

/** The last complete price lists, to use until newer ones arrive. */
export let known: Lookups | undefined;
let lookups: Promise<Lookups> | undefined;
let expires = 0;
/** Keeps complete price lists for an hour, and longer if newer ones fail. */
export function getLookups() {
  if (!lookups || Date.now() >= expires) {
    expires = Date.now() + 60 * 60_000;
    lookups = loadPrices().then(({ prices, alchs }) => {
      const complete = prices.length > 0 && alchs.length > 0;
      const next = { prices: lookup(prices), alchs: lookup(alchs), complete };
      if (complete) return (known = next);
      expires = 0;
      return known ?? next;
    });
  }
  return lookups;
}

/**
 * Sets each item's prices, and an icon if it is only known by name. Coins and platinum tokens count
 * even without price lists.
 */
export function fillPrices(rows: Item[], { prices, alchs } = none) {
  for (const row of rows) {
    row.price = prices.price(row.item_id, row.item_name);
    row.alch = alchs.price(row.item_id, row.item_name);
    if (!row.item_id)
      row.iconId ??= prices.id(row.item_name) ?? alchs.id(row.item_name);
  }
}

/** An item's name, guide price and high alch value. */
export type ItemInfo = [name: string, price?: number, alch?: number];
export type ItemList = {
  /** `name` is for items that are not listed. */
  find: (id: number, name?: string) => ItemInfo;
  /** False if a price list was unavailable, so values are too low. */
  priced: boolean;
  /** Whether names were available too. If not, load it again later. */
  complete: boolean;
};

let names: Promise<Record<string, string>> | undefined;
/** Keeps the names once they were available, as they rarely change. */
const getNames = () =>
  (names ??= loadNames()
    .then((list): Promise<Record<string, string>> => list.json())
    .catch((): Record<string, string> => ({}))
    .then((all) => {
      if (!("995" in all)) names = undefined;
      return all;
    }));

/** Finds an item's ID by its name, also for those that cannot be traded. */
export async function loadIds() {
  const ids = new Map<string, string>();
  // From the lowest. Later ones are mostly notes, recolors and other variants.
  for (const [id, written] of Object.entries(await getNames())) {
    const name = sameCase(written);
    if (!ids.has(name)) ids.set(name, id);
  }
  return (name: string) => ids.get(sameCase(name));
}

/** Every item by ID, for loot, which does not come with values. */
export async function loadItems(): Promise<ItemList> {
  const [{ prices, alchs, complete }, names] = await Promise.all([
    getLookups(),
    getNames(),
  ]);
  return {
    find(number, fallback) {
      const id = String(number);
      const name = names[id] ?? fallback ?? "Item " + id;
      return [name, prices.price(id, name), alchs.price(id, name)];
    },
    priced: complete,
    complete: complete && "995" in names,
  };
}

export function deathValues(rows: Item[]) {
  const values: Record<string, { gp: number; unpriced: string[] }> = {};
  for (const item of rows) {
    if (item.category !== "death") continue;
    const value = (values[item.storage] ??= { gp: 0, unpriced: [] });
    if (item.price) value.gp += item.price * item.quantity;
    else value.unpriced.push(item.item_name);
  }
  return values;
}
