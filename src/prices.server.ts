import type { Item } from "./data.server";

type Price = { id: number; name: string; price: number };

async function loadPrices() {
  const signal = AbortSignal.timeout(2500);
  const bootstrap = await fetch("https://static.runelite.net/bootstrap.json", {
    signal,
  });
  if (!bootstrap.ok) throw new Error("RuneLite version unavailable");
  const { version } = await bootstrap.json();
  const response = await fetch(
    `https://api.runelite.net/runelite-${encodeURIComponent(version)}/item/prices.js`,
    { signal },
  );
  if (!response.ok) throw new Error("RuneLite prices unavailable");
  const prices: Price[] = await response.json();
  const byId = new Map<string, number>();
  const byName = new Map<string, number | undefined>();
  for (const { id, name, price } of prices) {
    if (!Number.isFinite(price) || price <= 0) continue;
    byId.set(String(id), price);
    // Notes and worn variants may have a separate ID but share a tradeable name.
    byName.set(name, byName.has(name) ? undefined : price);
  }
  return { byId, byName };
}

let cached: ReturnType<typeof loadPrices> | undefined;
let expires = 0;
function getPrices() {
  if (!cached || Date.now() >= expires) {
    expires = Date.now() + 60 * 60_000;
    cached = loadPrices().catch((error) => {
      expires = Date.now() + 60_000;
      throw error;
    });
  }
  return cached;
}

/** Sets each item's price where one is known. */
export async function fillPrices(rows: Item[]) {
  const prices = await getPrices().catch(() => undefined);
  for (const row of rows)
    row.price =
      row.item_id === "995"
        ? 1
        : (prices?.byId.get(row.item_id) ?? prices?.byName.get(row.item_name));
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
