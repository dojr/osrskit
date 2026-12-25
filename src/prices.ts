import { createServerFn } from "@tanstack/react-start";
import type { Item } from "./data";
import { guidePrices, itemNames, tradeableItems } from "./prices.server";

/** What an item is worth each, which is 0 if unknown. */
export type Price = { id: number; name: string; price: number };

const loadGuidePrices = createServerFn({ method: "GET" }).handler(() =>
  guidePrices(),
);
const loadTradeableItems = createServerFn({ method: "GET" }).handler(() =>
  tradeableItems(),
);
const loadNames = createServerFn({ method: "GET" }).handler(() => itemNames());

/** Public price lists. One that is unavailable is empty. */
async function loadPrices() {
  const [prices, alchs] = await Promise.all([
    loadGuidePrices()
      .then((list): Promise<Price[]> => list.json())
      .catch(() => []),
    loadTradeableItems()
      .then((list): Promise<(Omit<Price, "price"> & { highalch?: number })[]> =>
        list.json(),
      )
      .then((items) =>
        items.map(({ id, name, highalch }) => ({
          id,
          name,
          price: highalch ?? 0,
        })),
      )
      .catch(() => []),
  ]);
  return { prices, alchs };
}

function lookup(prices: Price[]) {
  const byId = new Map<string, number>();
  const byName = new Map<string, number | undefined>();
  const ids = new Map<string, string>();
  for (const { id, name, price } of prices) {
    const idStr = String(id);
    // Items sharing a name (e.g. charged/uncharged variants) still share a usable icon.
    if (!ids.has(name)) ids.set(name, idStr);
    if (!Number.isFinite(price) || price <= 0) continue;
    byId.set(idStr, price);
    // Notes and worn variants may have a separate ID but share a tradeable name.
    byName.set(name, byName.has(name) ? undefined : price);
  }
  return {
    price: (id: string, name: string) =>
      id === "995" ? 1 : (byId.get(id) ?? byName.get(name)),
    /** An icon ID for this item name, falling back to uncharged/empty tradeable variants. */
    id: (name: string) =>
      ids.get(name) ??
      ids.get(name + " (u)") ??
      ids.get(name + " (uncharged)") ??
      ids.get(name + " (empty)"),
  };
}

type Lookups = Record<"prices" | "alchs", ReturnType<typeof lookup>> & {
  complete: boolean;
};

let lookups: Promise<Lookups> | undefined;
let expires = 0;
/** Keeps complete price lists for an hour. Coins count even without them. */
function getLookups() {
  if (!lookups || Date.now() >= expires) {
    expires = Date.now() + 60 * 60_000;
    lookups = loadPrices().then(({ prices, alchs }) => {
      const complete = prices.length > 0 && alchs.length > 0;
      if (!complete) expires = 0;
      return { prices: lookup(prices), alchs: lookup(alchs), complete };
    });
  }
  return lookups;
}

/**
 * Sets each item's prices, and an icon if it is only known by name. Returns
 * whether the price lists were available.
 */
export async function fillPrices(rows: Item[]) {
  const { prices, alchs, complete } = await getLookups();
  for (const row of rows) {
    row.price = prices.price(row.item_id, row.item_name);
    row.alch = alchs.price(row.item_id, row.item_name);
    if (!row.item_id)
      row.iconId ??= prices.id(row.item_name) ?? alchs.id(row.item_name);
  }
  return complete;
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
