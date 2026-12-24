import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { storageIcons } from "./storage-icons";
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

/** Read the contents and timestamp from the same export, even during a save. */
export async function readOsrskit() {
  const file = await open(
    join(homedir(), ".runelite", "plugin-data", "osrskit", "storage.json"),
    "r",
  );
  try {
    const { mtime } = await file.stat();
    return {
      ...parseStorage(JSON.parse(await file.readFile("utf8"))),
      modified: formatTimestamp(mtime.toISOString()),
    };
  } finally {
    await file.close();
  }
}

function formatTimestamp(iso: string) {
  return iso.slice(0, 16).replace("T", " ") + " UTC";
}

function parseStorage({ version, character, containers }: Export) {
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
    const updated = updatedAt ? formatTimestamp(updatedAt) : "";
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
        iconId: item.id > 0 ? undefined : storageIcons.get(item.name),
        noted: item.noted ? "True" : "False",
        quantity: item.quantity,
        tab: item.tab,
        potion: item.potion,
        updated,
      });
  }
  return { character, rows, storages, boats };
}
