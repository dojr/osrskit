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

/** Keeps a result for an hour, or retries after a minute. */
function cached(load: () => Promise<Price[]>) {
  let result: Promise<Price[]>;
  let expires = 0;
  return () => {
    if (Date.now() >= expires) {
      expires = Date.now() + 60 * 60_000;
      result = load().catch(() => {
        expires = Date.now() + 60_000;
        return [];
      });
    }
    return result;
  };
}
const getPrices = cached(loadPrices);
const getAlchs = cached(loadAlchs);

/** Public price lists. The browser looks items up, so none are sent here. */
export async function priceLists() {
  const [prices, alchs] = await Promise.all([getPrices(), getAlchs()]);
  return { prices, alchs };
}
