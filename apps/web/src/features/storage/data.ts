import { formatTimestamp, parseExport } from "./export-file";
import { deathValues, fillPrices, type Lookups } from "../../shared/prices";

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
  /** Whether a STASH unit is built, if the export says so. */
  built?: boolean;
};

/**
 * What the pages show, from the text of a storage.json last changed then. Throws
 * if it is anything else.
 */
export function readSnapshot(text: string, modified: number, prices?: Lookups) {
  const { from, character, rows, storages, boats } = parseExport(text);
  fillPrices(rows, prices);
  const cargo = rows.filter((row) => row.category === "sailing");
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
    from,
    character,
    rows,
    storages,
    values: deathValues(rows),
    /** Undefined while they load, when only coins and platinum tokens have a value. */
    prices,
    /** The boats with what is in their cargo holds. */
    ships: boats.map((boat) => ({
      ...boat,
      cargo: cargo.filter((row) => row.storage === boat.storage.name),
    })),
    // The export's own updatedAt is when the storage last changed instead.
    saved: formatTimestamp(new Date(modified).toISOString()),
  };
}
export type Snapshot = ReturnType<typeof readSnapshot>;
