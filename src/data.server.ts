import { stashLabel } from "./stash";
import { dwmsIcons } from "./dwms-icons";
import { dwmsStorages } from "./dwms-storages";
import { boatNames } from "./boats.server";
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

export async function snapshot() {
  const file = "data/dwms-items.csv";
  const rows: Item[] = parse(await readFile(file, "utf8"), {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    cast: (v, c) => (c.column === "quantity" ? Number(v) : v),
  });
  if (
    !rows.length ||
    rows.some(
      (r) =>
        !r.storage ||
        !r.category ||
        !r.item_name ||
        !Number.isSafeInteger(r.quantity),
    )
  )
    throw Error("Invalid snapshot");
  const boats = await boatNames();
  const label = (storage: string) =>
    boats[storage] ? storage + " · " + boats[storage] : storage;
  for (const row of rows)
    row.storage =
      row.category === "stash" ? stashLabel(row.storage) : label(row.storage);
  const storages = Object.entries(dwmsStorages).flatMap(([category, names]) =>
    names.map((name) => ({ category, name: label(name) })),
  );
  // The optional sync cache may be absent or mid-refresh.
  await Promise.all([fillIcons(rows).catch(() => {}), fillPrices(rows)]);
  return {
    rows,
    storages,
    values: deathValues(rows),
    // Ages are relative to this, so server and browser render the same text.
    now: Date.now(),
    modified:
      (await stat(file)).mtime.toISOString().slice(0, 16).replace("T", " ") +
      " UTC",
  };
}
