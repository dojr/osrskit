import { recovered, reportOutage } from "../monitoring/report.server";

// Connecting sometimes stalls for 5 seconds before it succeeds.
const timeoutMs = 8000;

/** Fetches a public list, which Cloudflare keeps for an hour if it succeeds. */
async function fetchList(
  name: string,
  url: string,
  signal = AbortSignal.timeout(timeoutMs),
): Promise<Response> {
  const response = await fetch(url, {
    signal,
    // The wiki turns away default user agents.
    headers: { "User-Agent": "item-value-lookup" },
    cf: { cacheTtlByStatus: { "200-299": 60 * 60, "300-599": -1 } },
  } as RequestInit);
  const outage = "list-" + name;
  if (!response.ok) {
    const error = new Error("List unavailable: " + url);
    reportOutage(outage, error, { surface: "handled", operation: outage });
    throw error;
  }
  recovered(outage);
  return response;
}

/**
 * Passes a list on as it arrives. The browser reads it, as doing so here takes
 * more time than Cloudflare's free plan allows for a request.
 */
const passOn = (list: Response) =>
  new Response(list.body, {
    headers: {
      "Content-Type": "application/json",
      // So reloading the page does not download the lists again.
      "Cache-Control": "public, max-age=3600",
    },
  });

/** Guide prices, as RuneLite shows them. */
export async function guidePrices() {
  const signal = AbortSignal.timeout(timeoutMs);
  const bootstrap = await fetchList(
    "bootstrap",
    "https://static.runelite.net/bootstrap.json",
    signal,
  );
  const { version }: { version: string } = await bootstrap.json();
  return passOn(
    await fetchList(
      "prices",
      `https://api.runelite.net/runelite-${encodeURIComponent(version)}/item/prices.js`,
      signal,
    ),
  );
}

const wikiData = async (module: string) =>
  passOn(
    await fetchList(
      module,
      `https://oldschool.runescape.wiki/?title=Module:${module}/data.json&action=raw&ctype=application%2Fjson`,
    ),
  );
// Together these are the wiki's item list without the parts that are not used,
// which are most of it: https://prices.runescape.wiki/api/v1/osrs/mapping
/** Tradeable items' IDs by their wiki name. */
export const tradeableIds = () => wikiData("GEIDs");
/** Tradeable items' high alchemy values by their wiki name. */
export const highAlchs = () => wikiData("GEHighAlchs");

/** Every item's name by ID, noted and untradeable ones included. */
export const itemNames = async () =>
  passOn(
    await fetchList(
      "names",
      "https://static.runelite.net/cache/item/names.json",
    ),
  );
