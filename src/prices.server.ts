import type { Item } from "./data.server";

type Price = { id: number; name: string; price: number };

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
type Lookup = ReturnType<typeof lookup>;

/** Guide prices, as RuneLite shows them. */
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
  return lookup(await response.json());
}

/** High alchemy values of tradeable items, from the OSRS Wiki. */
async function loadAlchs() {
  const response = await fetch(
    "https://prices.runescape.wiki/api/v1/osrs/mapping",
    {
      signal: AbortSignal.timeout(2500),
      // The wiki turns away default user agents.
      headers: { "User-Agent": "item-value-lookup" },
    },
  );
  if (!response.ok) throw new Error("High alch values unavailable");
  const items: { id: number; name: string; highalch?: number }[] =
    await response.json();
  return lookup(
    items.map(({ id, name, highalch }) => ({ id, name, price: highalch ?? 0 })),
  );
}

/** Keeps a result for an hour, or retries after a minute. Coins always count. */
function cached(load: () => Promise<Lookup>) {
  let result: Promise<Lookup>;
  let expires = 0;
  return () => {
    if (Date.now() >= expires) {
      expires = Date.now() + 60 * 60_000;
      result = load().catch(() => {
        expires = Date.now() + 60_000;
        return lookup([]);
      });
    }
    return result;
  };
}
const getPrices = cached(loadPrices);
const getAlchs = cached(loadAlchs);

/** Sets each item's prices, and an icon if it is only known by name. */
export async function fillPrices(rows: Item[]) {
  const [prices, alchs] = await Promise.all([getPrices(), getAlchs()]);
  for (const row of rows) {
    row.price = prices.price(row);
    row.alch = alchs.price(row);
    if (!row.item_id)
      row.iconId ??= prices.id(row.item_name) ?? alchs.id(row.item_name);
  }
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
