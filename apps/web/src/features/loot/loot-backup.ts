import {
  lootTypes,
  mergeTracker,
  type LootType,
  type Totals,
} from "./loot-data.ts";

/**
 * All saved loot in one file. Kills and Loot Tracker's totals are kept apart in
 * it, so that adding it merges them like the files they came from.
 */
export type Backup = {
  /** Character names by account hash. */
  characters: Record<string, string>;
  /** Item names from the logs, by ID. */
  items: Record<string, string>;
  sources: {
    character: string;
    type: LootType;
    name: string;
    /** Sorted, in the format `decodeKill` reads. */
    kills: string[];
    tracker: Totals[];
  }[];
};

const format = "osrskit-loot";
const version = 1;

// The format comes first, as `isBackup` only reads the start of a file.
export const writeBackup = (backup: Backup) =>
  JSON.stringify({ format, version, ...backup });

/** Tells a backup from the plugin's export, whatever it is called. */
export const isBackup = async (file: Blob) =>
  /^\s*\{\s*"format"\s*:\s*"osrskit-loot"/.test(
    // One that cannot be read is explained where it is opened.
    await file
      .slice(0, 200)
      .text()
      .catch(() => ""),
  );

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const names = (value: unknown) =>
  Object.fromEntries(
    Object.entries(isObject(value) ? value : {}).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );

const amount = String.raw`-?\d+(?:\.\d+)?`;
const stack = String.raw`-?\d+:` + amount;
const killFormat = new RegExp(
  String.raw`^\d{10};` + amount + ";" + stack + "(?:," + stack + ")*$",
);
const isKill = (value: unknown): value is string =>
  typeof value === "string" && killFormat.test(value);

const isCount = (value: unknown) =>
  Number.isFinite(value) && Number(value) >= 0;
const isTotals = (value: unknown): value is Totals =>
  isObject(value) &&
  [value.kills, value.first, value.last].every(isCount) &&
  Array.isArray(value.items) &&
  value.items.every(
    (item) =>
      Array.isArray(item) &&
      item.length === 2 &&
      Number.isInteger(item[0]) &&
      Number.isFinite(item[1]),
  );

/**
 * Reads a backup. Undefined if it is not one, or from a newer version of the
 * site. Counts the records in it that cannot be read.
 */
export function readBackup(
  text: string,
): (Backup & { skipped: number }) | undefined {
  let backup: unknown;
  try {
    backup = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (
    !isObject(backup) ||
    backup.format !== format ||
    backup.version !== version
  )
    return undefined;
  let skipped = 0;
  function valid<T>(values: unknown, check: (value: unknown) => value is T) {
    const all = list(values);
    const kept = all.filter(check);
    skipped += all.length - kept.length;
    return kept;
  }
  const sources: Backup["sources"] = [];
  for (const source of valid(backup.sources, isObject)) {
    const { character, type, name } = source;
    if (
      typeof character !== "string" ||
      !character ||
      typeof name !== "string" ||
      !name ||
      !lootTypes.includes(type as LootType)
    ) {
      skipped++;
      continue;
    }
    sources.push({
      character,
      type: type as LootType,
      name,
      kills: valid(source.kills, isKill).sort(),
      tracker: mergeTracker(
        valid(source.tracker, isTotals).map(
          ({ kills, first, last, items }) => ({
            kills,
            first,
            last,
            items,
          }),
        ),
      ),
    });
  }
  return {
    characters: names(backup.characters),
    items: names(backup.items),
    sources,
    skipped,
  };
}
