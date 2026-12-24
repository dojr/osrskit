import { stashLabel } from "./stash";
import { dwmsIcons } from "./dwms-icons";
import { dwmsStorages } from "./dwms-storages";
import { boatNames } from "./boats.server";
import { readOsrskit } from "./osrskit-storage.server";
import { deathValues, fillPrices } from "./prices.server";
import { readFile, stat } from "node:fs/promises";
import { parse } from "csv-parse/sync";
export type Item = {
  category: string;
  storage: string;
  item_id: string;
  item_name: string;
  iconId?: string;
  noted: string;
  quantity: number;
  updated: string;
  /** Guide price and high alch value, in GP each. Untradeable items have neither. */
  price?: number;
  alch?: number;
  /** How to show a potion in Potion Storage: as its fullest dose. */
  potion?: { id: number; name: string; favourite: boolean };
  /** Bank tab, where 0 is the main one. Only the plugin records it. */
  tab?: number;
  /** Also listed under where it is really kept, so full lists skip this one. */
  copy?: boolean;
};
// Some DWMS containers record names only. Keep inferred icons separate from
// searchable item IDs and skip ambiguous names and noted variants.
async function fillIcons(rows: Item[]) {
  const missing = new Set<string>();
  for (const row of rows) {
    if (row.item_id) continue;
    row.iconId = dwmsIcons.get(row.item_name);
    if (!row.iconId) missing.add(row.item_name.toLowerCase());
  }
  if (!missing.size) return;
  const cache = await readFile(".cache/runelite-items.json", "utf8");
  const {
    names,
    notes,
  }: { names: Record<string, string>; notes: Record<string, number> } =
    JSON.parse(cache);
  const icons = new Map<string, string>();
  for (const [id, name] of Object.entries(names)) {
    const key = name.toLowerCase();
    if (!missing.has(key) || id in notes) continue;
    icons.set(key, icons.has(key) ? "" : id);
  }
  for (const row of rows) {
    const icon = icons.get(row.item_name.toLowerCase());
    if (!row.item_id && !row.iconId && icon) row.iconId = icon;
  }
}

/** A storage that can be listed even with nothing in it. */
export type StorageInfo = {
  category: string;
  name: string;
  /** Known to be empty when it has no items. DWMS exports cannot tell. */
  observed?: boolean;
  updated?: string;
  /** Copied from DWMS by the plugin, which has not seen inside it itself yet. */
  imported?: boolean;
};

async function readDwms(file: string) {
  const rows: Item[] = parse(await readFile(file, "utf8"), {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    cast: (v, c) => (c.column === "quantity" ? Number(v) : v),
  });
  if (!rows.length) throw Error("Empty snapshot");
  const boats = await boatNames();
  const label = (storage: string) =>
    boats[storage] ? storage + " · " + boats[storage] : storage;
  for (const row of rows)
    row.storage =
      row.category === "stash" ? stashLabel(row.storage) : label(row.storage);
  const storages: StorageInfo[] = Object.entries(dwmsStorages).flatMap(
    ([category, names]) =>
      names.map((name) => ({ category, name: label(name) })),
  );
  // The CSV does not say whose it is.
  return { character: "Magitek", rows, storages };
}

const sources = {
  dwms: { file: "data/dwms-items.csv", read: readDwms },
  osrskit: { file: "data/storage.json", read: readOsrskit },
};
export type Source = keyof typeof sources;

/** When a file last changed, in the format DWMS uses. */
async function modified(file: string) {
  const { mtime } = await stat(file);
  return mtime.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export async function snapshot(source: Source) {
  const { file, read } = sources[source];
  const { character, rows, storages } = await read(file);
  if (
    rows.some(
      (r) =>
        !r.storage ||
        !r.category ||
        !r.item_name ||
        !Number.isSafeInteger(r.quantity),
    )
  )
    throw Error("Invalid snapshot");
  // The optional sync cache may be absent or mid-refresh.
  await Promise.all([fillIcons(rows).catch(() => {}), fillPrices(rows)]);
  // Bank coins also count as a balance. Ultimate Ironmen have no bank, so no rows.
  const bankCoins = rows
    .filter((row) => row.category === "bank" && row.item_id === "995")
    .map((row) => ({
      ...row,
      category: "coins",
      storage: "Bank Coins",
      copy: true,
    }));
  rows.push(...bankCoins);
  return {
    character,
    rows,
    storages,
    values: deathValues(rows),
    // Ages are relative to this, so server and browser render the same text.
    now: Date.now(),
    modified: await modified(file),
  };
}

/** The boats in the plugin export with what is in their cargo holds. */
export async function ships() {
  const { file, read } = sources.osrskit;
  const { character, rows, boats } = await read(file);
  const cargo = rows.filter((row) => row.category === "sailing");
  await fillPrices(cargo);
  return {
    character,
    ships: boats.map((boat) => ({
      ...boat,
      cargo: cargo.filter((row) => row.storage === boat.storage.name),
    })),
    now: Date.now(),
    modified: await modified(file),
  };
}
