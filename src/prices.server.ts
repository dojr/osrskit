import type { Price } from "./prices";

// Connecting sometimes stalls for 5 seconds before it succeeds.
const timeoutMs = 8000;

/** Guide prices, as RuneLite shows them. */
async function loadPrices() {
  const signal = AbortSignal.timeout(timeoutMs);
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
  const items: Price[] = await response.json();
  return items.map(({ id, name, price }) => ({ id, name, price }));
}

/** High alchemy values of tradeable items, from the OSRS Wiki. */
async function loadAlchs() {
  const response = await fetch(
    "https://prices.runescape.wiki/api/v1/osrs/mapping",
    {
      signal: AbortSignal.timeout(timeoutMs),
      // The wiki turns away default user agents.
      headers: { "User-Agent": "item-value-lookup" },
    },
  );
  if (!response.ok) throw new Error("High alch values unavailable");
  const items: { id: number; name: string; highalch?: number }[] =
    await response.json();
  return items.map(({ id, name, highalch }) => ({
    id,
    name,
    price: highalch ?? 0,
  }));
}

/** Every item's name by ID as JSON, noted and untradeable ones included. */
async function loadNames() {
  const response = await fetch(
    "https://static.runelite.net/cache/item/names.json",
    { signal: AbortSignal.timeout(timeoutMs) },
  );
  if (!response.ok) throw new Error("Item names unavailable");
  return response.text();
}

/** Keeps a result for an hour, or retries after a minute. */
function cached<T>(load: () => Promise<T>, fallback: T) {
  let result: Promise<T>;
  let expires = 0;
  return () => {
    if (Date.now() >= expires) {
      expires = Date.now() + 60 * 60_000;
      result = load().catch(() => {
        expires = Date.now() + 60_000;
        return fallback;
      });
    }
    return result;
  };
}
const getPrices = cached(loadPrices, []);
const getAlchs = cached(loadAlchs, []);

/** Public price lists. The browser looks items up, so none are sent here. */
export async function priceLists() {
  const [prices, alchs] = await Promise.all([getPrices(), getAlchs()]);
  return { prices, alchs };
}

/** Sent as text, as it is long and only the browser reads it. */
export const itemNames = cached(loadNames, "{}");
