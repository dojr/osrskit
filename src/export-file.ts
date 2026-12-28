import { storageIcons } from "./storage-icons";
import { characterName } from "./players";
import { stashLabel } from "./stash";
import type { Item, StorageInfo } from "./data";
import type { Place } from "./favourites";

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
export type Export = {
  version: number;
  /** Whose storage this is. */
  character?: string;
  /** The special worlds it is from, such as "Deadman". Not set for the main game. */
  mode?: string;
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
    deathbank?: { type: string; locked: boolean };
    /** Minutes of being logged in until it is gone, as of when it was saved. */
    deathpile?: { minutesLeft?: number };
  }[];
};

export function formatTimestamp(iso: string) {
  return iso.slice(0, 16).replace("T", " ") + " UTC";
}

/** What a container is called on the site. */
function storageName({
  name,
  boat,
}: Pick<Export["containers"][number], "name" | "boat">) {
  // Boats are exported under their own name. Unnamed ones keep the numbered one.
  const numbered = boat && "Sailing Boat " + boat.slot;
  return numbered && name !== numbered
    ? numbered + " · " + name
    : stashLabel(name);
}

/** A copy of an export's text to share, without what was not asked for. */
export function shareableExport(
  text: string,
  { named, place }: { named: boolean; place?: Place },
) {
  const { character, mode, containers, ...rest }: Export = JSON.parse(text);
  return JSON.stringify({
    ...rest,
    ...(named && { character, mode }),
    containers: place
      ? containers
          .filter(
            (container) =>
              container.category === place.category &&
              storageName(container) === place.name,
          )
          // Only the cargo hold was asked for, not the boat and where it is.
          .map(({ boat, ...container }) => ({
            ...container,
            name: storageName({ name: container.name, boat }),
          }))
      : containers,
  });
}

/** Reads the plugin's storage.json. Throws if the text is anything else. */
export function parseExport(text: string) {
  const { version, character, mode, containers }: Export = JSON.parse(text);
  if (version !== 1 || !Array.isArray(containers))
    throw Error("Unsupported storage.json");
  const rows: Item[] = [];
  const storages: StorageInfo[] = [];
  const boats: (Boat & { storage: StorageInfo })[] = [];
  for (const container of containers) {
    const { category, observed, updatedAt, imported, items, boat } = container;
    const storage = storageName(container);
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
  if (
    rows.some(
      ({ category, storage, item_name, quantity }) =>
        ![category, storage, item_name].every(
          (text) => typeof text === "string" && text,
        ) || !Number.isSafeInteger(quantity),
    )
  )
    throw Error("Invalid storage.json");
  return {
    character: characterName({ character, mode }),
    rows,
    storages,
    boats,
  };
}
