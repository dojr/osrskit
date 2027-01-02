import { queryOptions, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { faceValue } from "../features/storage/log-sort";
import { createServerFn } from "@tanstack/react-start";
import type { Item } from "../features/storage/data";
import {
  guidePrices,
  highAlchs,
  itemNames,
  tradeableIds,
} from "./prices.server";
import { getQueryClient } from "./query-client";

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

const lookupsQueryKey = ["prices", "lookups"] as const;
const itemNamesQueryKey = ["prices", "names"] as const;
const lookupsStaleMs = 60 * 60_000;
const retryIncompleteMs = 60_000;

/** The last complete price lists from the cache, to use until newer ones arrive. */
export function getKnownLookups(): Lookups | undefined {
  const cached = getQueryClient().getQueryData<Lookups>(lookupsQueryKey);
  return cached?.complete ? cached : undefined;
}

export const lookupsQueryOptions = () =>
  queryOptions({
    queryKey: lookupsQueryKey,
    queryFn: async (): Promise<Lookups> => {
      const { prices, alchs } = await loadPrices();
      const complete = prices.length > 0 && alchs.length > 0;
      const next: Lookups = {
        prices: lookup(prices),
        alchs: lookup(alchs),
        complete,
      };
      if (complete) return next;
      return getKnownLookups() ?? next;
    },
    staleTime: (query) => (query.state.data?.complete ? lookupsStaleMs : 0),
    gcTime: Infinity,
  });

/** Keeps complete price lists for an hour, and longer if newer ones fail. */
export function getLookups() {
  return getQueryClient().fetchQuery(lookupsQueryOptions());
}

/** Reads price lookups through React Query. */
export function useLookups() {
  return useQuery(lookupsQueryOptions());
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

const hasNames = (names?: Record<string, string>) => !!names && "995" in names;

const itemNamesQueryOptions = () =>
  queryOptions({
    queryKey: itemNamesQueryKey,
    queryFn: async (): Promise<Record<string, string>> => {
      try {
        const list = await loadNames();
        return (await list.json()) as Record<string, string>;
      } catch {
        return {};
      }
    },
    staleTime: (query) => (hasNames(query.state.data) ? Infinity : 0),
    gcTime: Infinity,
  });

/** Keeps the names once they were available, as they rarely change. */
const getNames = () => getQueryClient().fetchQuery(itemNamesQueryOptions());

function buildIdLookup(names: Record<string, string>) {
  const ids = new Map<string, string>();
  // From the lowest. Later ones are mostly notes, recolors and other variants.
  for (const [id, written] of Object.entries(names)) {
    const name = sameCase(written);
    if (!ids.has(name)) ids.set(name, id);
  }
  return (name: string) => ids.get(sameCase(name));
}

/** Finds an item's ID by its name, also for those that cannot be traded. */
export async function loadIds() {
  return buildIdLookup(await getNames());
}

/** Finds item icon IDs by name, cached via React Query. */
export function useItemIds() {
  const { data } = useQuery({
    ...itemNamesQueryOptions(),
    select: buildIdLookup,
  });
  return data;
}

function buildItemList(
  { prices, alchs, complete }: Lookups,
  names: Record<string, string>,
): ItemList {
  return {
    find(number, fallback) {
      const id = String(number);
      const name = names[id] ?? fallback ?? "Item " + id;
      return [name, prices.price(id, name), alchs.price(id, name)];
    },
    priced: complete,
    complete: complete && hasNames(names),
  };
}

/** Every item by ID, for loot, which does not come with values. */
export async function loadItems(): Promise<ItemList> {
  const [lookups, names] = await Promise.all([getLookups(), getNames()]);
  return buildItemList(lookups, names);
}

/** Names and prices, asked for again each minute until all are available. */
export function useItemList(): ItemList | undefined {
  const lookups = useQuery({
    ...lookupsQueryOptions(),
    refetchInterval: (query) =>
      query.state.data?.complete ? false : retryIncompleteMs,
  });
  const names = useQuery({
    ...itemNamesQueryOptions(),
    refetchInterval: (query) =>
      hasNames(query.state.data) ? false : retryIncompleteMs,
  });
  return useMemo(
    () =>
      lookups.data && names.data
        ? buildItemList(lookups.data, names.data)
        : undefined,
    [lookups.data, names.data],
  );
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
