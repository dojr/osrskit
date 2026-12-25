// Connecting sometimes stalls for 5 seconds before it succeeds.
const timeoutMs = 8000;

/** Fetches a public list, which Cloudflare keeps for an hour if it succeeds. */
async function fetchList(
  url: string,
  signal = AbortSignal.timeout(timeoutMs),
): Promise<Response> {
  const response = await fetch(url, {
    signal,
    // The wiki turns away default user agents.
    headers: { "User-Agent": "item-value-lookup" },
    cf: { cacheTtlByStatus: { "200-299": 60 * 60, "300-599": -1 } },
  } as RequestInit);
  if (!response.ok) throw new Error("List unavailable: " + url);
  return response;
}

/**
 * Passes a list on as it arrives. The browser reads it, as doing so here takes
 * more time than Cloudflare's free plan allows for a request.
 */
const passOn = (list: Response) =>
  new Response(list.body, { headers: { "Content-Type": "application/json" } });

/** Guide prices, as RuneLite shows them. */
export async function guidePrices() {
  const signal = AbortSignal.timeout(timeoutMs);
  const bootstrap = await fetchList(
    "https://static.runelite.net/bootstrap.json",
    signal,
  );
  const { version }: { version: string } = await bootstrap.json();
  return passOn(
    await fetchList(
      `https://api.runelite.net/runelite-${encodeURIComponent(version)}/item/prices.js`,
      signal,
    ),
  );
}

/** Tradeable items with their high alchemy values, from the OSRS Wiki. */
export const tradeableItems = async () =>
  passOn(await fetchList("https://prices.runescape.wiki/api/v1/osrs/mapping"));

/** Every item's name by ID, noted and untradeable ones included. */
export const itemNames = async () =>
  passOn(await fetchList("https://static.runelite.net/cache/item/names.json"));
