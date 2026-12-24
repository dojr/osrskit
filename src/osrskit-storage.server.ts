import { readFile } from "node:fs/promises";
import { stashLabel } from "./stash";
import type { Item, StorageInfo } from "./data.server";

/** A boat's fittings, by name. Parts it does not have are left out. */
export type Boat = {
  slot: number;
  name?: string;
  type?: string;
  port?: string;
  capsized: boolean;
  hp: number;
  maxHp: number;
  hull?: string;
  keel?: string;
  sail?: string;
  steering?: string;
  trim?: string;
  flag?: string;
  brazier?: string;
  facilities: { slot: number; name: string }[];
};

/** The parts of the companion plugin's storage.json (version 1) shown here. */
type Export = {
  version: number;
  /** Whose storage this is. */
  character?: string;
  containers: {
    category: string;
    name: string;
    /** False until the plugin has seen inside the container. */
    observed: boolean;
    updatedAt?: string;
    /** Set while the record is one the plugin copied from DWMS. */
    imported?: boolean;
    items: {
      id: number;
      name: string;
      noted: boolean;
      quantity: number;
      tab?: number;
      potion?: Item["potion"];
    }[];
    boat?: Boat;
  }[];
};

/** Reads the export into the same rows as the DWMS snapshot. */
export async function readOsrskit(file: string) {
  const { version, character, containers }: Export = JSON.parse(
    await readFile(file, "utf8"),
  );
  if (version !== 1 || !Array.isArray(containers))
    throw Error("Unsupported storage.json");
  const rows: Item[] = [];
  const storages: StorageInfo[] = [];
  const boats: (Boat & { storage: StorageInfo })[] = [];
  for (const {
    category,
    name,
    observed,
    updatedAt,
    imported,
    items,
    boat,
  } of containers) {
    // Boats are exported under their own name. Unnamed ones keep the numbered one.
    const numbered = boat && "Sailing Boat " + boat.slot;
    const storage =
      numbered && name !== numbered
        ? numbered + " · " + name
        : stashLabel(name);
    // The same format as DWMS, "YYYY-MM-DD HH:MM UTC".
    const updated = updatedAt
      ? updatedAt.slice(0, 16).replace("T", " ") + " UTC"
      : "";
    const info = { category, name: storage, observed, updated, imported };
    storages.push(info);
    if (boat) boats.push({ ...boat, storage: info });
    for (const item of items)
      rows.push({
        category,
        storage,
        // Points and other counters have no item, which is exported as 0.
        item_id: item.id > 0 ? String(item.id) : "",
        item_name: item.name,
        noted: item.noted ? "True" : "False",
        quantity: item.quantity,
        tab: item.tab,
        potion: item.potion,
        updated,
      });
  }
  return { character, rows, storages, boats };
}
