import { readOsrskit } from "./osrskit-storage.server";
import { deathValues, fillPrices } from "./prices.server";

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
  /** Bank tab, where 0 is the main one. */
  tab?: number;
  /** Also listed under where it is really kept, so full lists skip this one. */
  copy?: boolean;
  /** The stacks this one combines, when they are kept in several locations. */
  parts?: Item[];
};

/** A storage that can be listed even with nothing in it. */
export type StorageInfo = {
  category: string;
  name: string;
  /** Known to be empty when it has no items. */
  observed: boolean;
  updated?: string;
  /** The plugin imported this record and has not observed it directly yet. */
  imported?: boolean;
};

export async function snapshot() {
  const { character, rows, storages, modified } = await readOsrskit();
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
  await fillPrices(rows);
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
    modified,
  };
}

/** The boats in the plugin export with what is in their cargo holds. */
export async function ships() {
  const { character, rows, boats, modified } = await readOsrskit();
  const cargo = rows.filter((row) => row.category === "sailing");
  await fillPrices(cargo);
  return {
    character,
    ships: boats.map((boat) => ({
      ...boat,
      cargo: cargo.filter((row) => row.storage === boat.storage.name),
    })),
    now: Date.now(),
    modified,
  };
}
