import { createServerFn } from "@tanstack/react-start";
import type { Item } from "./data";
import { priceLists } from "./prices.server";

/** What an item is worth each, which is 0 if unknown. */
export type Price = { id: number; name: string; price: number };

const loadPrices = createServerFn({ method: "GET" }).handler(() =>
  priceLists(),
);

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
    price: (item: Item) =>
      item.item_id === "995"
        ? 1
        : (byId.get(item.item_id) ?? byName.get(item.item_name)),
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
    lookups = loadPrices()
      .catch(() => ({ prices: [], alchs: [] }))
      .then(({ prices, alchs }) => {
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
    row.price = prices.price(row);
    row.alch = alchs.price(row);
    if (!row.item_id)
      row.iconId ??= prices.id(row.item_name) ?? alchs.id(row.item_name);
  }
  return complete;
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
