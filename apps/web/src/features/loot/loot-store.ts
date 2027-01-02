import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { readBackup, type Backup } from "./loot-backup";
import {
  logCharacter,
  mergeKills,
  mergeTracker,
  parseLog,
  parseTracker,
  sourceKey,
  totalKills,
  type LootType,
  type Source,
  type Totals,
} from "./loot-data";
import type { LootFile } from "./loot-files";

// Loot is kept in this browser and never sent anywhere. Totals are apart from the
// kills they come from, so the page can open without reading every kill.
const sourcesStore = "sources";
const killsStore = "kills";
const namesStore = "names";
const stores = [sourcesStore, killsStore, namesStore] as const;

/** Loot Tracker's totals were saved on their own before resets were noticed. */
type Saved = Omit<Source, "tracker"> & { tracker?: Totals | Totals[] };
const readSource = ({ tracker, ...source }: Saved): Source =>
  tracker ? { ...source, tracker: [tracker].flat() } : source;

interface LootDB extends DBSchema {
  sources: {
    key: string;
    value: Saved;
  };
  kills: {
    key: string;
    value: string;
  };
  names: {
    key: string;
    value: Record<string, string>;
  };
}

let database: Promise<IDBPDatabase<LootDB>> | undefined;
function open() {
  return (database ??= openDB<LootDB>("osrskit-loot", 1, {
    upgrade(db) {
      db.createObjectStore(sourcesStore, { keyPath: "key" });
      db.createObjectStore(killsStore);
      db.createObjectStore(namesStore);
    },
  }).catch((error) => {
    // Try again next time.
    database = undefined;
    throw error;
  }));
}

export type Loot = {
  sources: Source[];
  /** Character names by account hash. */
  characters: Record<string, string>;
  /** Item names from the logs, for when the item list cannot be loaded. */
  items: Record<string, string>;
};
export async function loadLoot(): Promise<Loot> {
  const tx = (await open()).transaction([sourcesStore, namesStore], "readonly");
  const names = tx.objectStore(namesStore);
  const [sources, characters, items] = await Promise.all([
    tx.objectStore(sourcesStore).getAll(),
    names.get("characters"),
    names.get("items"),
    tx.done,
  ]);
  return {
    sources: sources.map(readSource),
    characters: characters ?? {},
    items: items ?? {},
  };
}

/** A source's kills, oldest first. Read them with `decodeKill`. */
export async function loadKills(key: string) {
  const kills = await (await open()).get(killsStore, key);
  return kills?.split("\n") ?? [];
}

/** All of a character's kills by source, read in one go. */
export async function loadAllKills(character: string) {
  const { store } = (await open()).transaction(killsStore);
  // Every key that starts with the character and a slash, which "0" follows.
  const range = IDBKeyRange.bound(character + "/", character + "0", true, true);
  const [keys, texts] = await Promise.all([
    store.getAllKeys(range),
    store.getAll(range),
  ]);
  return new Map(keys.map((key, i) => [key, texts[i].split("\n")]));
}

/** Everything that is saved, for every character. */
export async function backUpLoot(): Promise<Backup> {
  const tx = (await open()).transaction(stores, "readonly");
  const names = tx.objectStore(namesStore);
  const kills = tx.objectStore(killsStore);
  const [sources, keys, texts, characters, items] = await Promise.all([
    tx.objectStore(sourcesStore).getAll(),
    // Both in the order of their keys.
    kills.getAllKeys(),
    kills.getAll(),
    names.get("characters"),
    names.get("items"),
    tx.done,
  ]);
  const killsOf = new Map(keys.map((key, i) => [key, texts[i].split("\n")]));
  return {
    characters: characters ?? {},
    items: items ?? {},
    sources: sources
      .map(readSource)
      .map(({ key, character, type, name, tracker }) => ({
        character,
        type,
        name,
        kills: killsOf.get(key) ?? [],
        tracker: tracker ?? [],
      })),
  };
}

export async function nameCharacter(hash: string, name: string) {
  const tx = (await open()).transaction(namesStore, "readwrite");
  const characters = await tx.store.get("characters");
  await tx.store.put({ ...characters, [hash]: name }, "characters");
  await tx.done;
}

export async function clearLoot() {
  const tx = (await open()).transaction(stores, "readwrite");
  await Promise.all([
    ...stores.map((store) => tx.objectStore(store).clear()),
    tx.done,
  ]);
}

export type ImportResult = {
  /** Kills with dates that were not saved before. */
  kills: number;
  logs: number;
  /** Backups with kills in them. */
  backups: number;
  /** Sources with Loot Tracker totals. */
  tracked: number;
  /** Lines that could not be read. */
  skipped: number;
  /** JSON files that are not a backup this version of the site can read. */
  invalid: number;
  /** Logs left out, as their folder does not say which character they are for. */
  unknown: number;
};

/** Adds files to the saved loot. Adding the same ones again changes nothing. */
export async function importLoot(
  files: LootFile[],
  progress: (read: number) => void,
): Promise<ImportResult> {
  type Added = {
    character: string;
    type: LootType;
    name: string;
    kills: string[];
    tracker?: Totals[];
  };
  const added = new Map<string, Added>();
  function add(character: string, type: LootType, name: string) {
    const key = sourceKey(character, type, name);
    if (!added.has(key)) added.set(key, { character, type, name, kills: [] });
    return added.get(key)!;
  }
  const characters: Record<string, string> = {};
  const items: Record<string, string> = {};
  // A backup can be older than what is saved, so its names only fill gaps.
  const backedUp: Pick<Backup, "characters" | "items"> = {
    characters: {},
    items: {},
  };
  const result: ImportResult = {
    kills: 0,
    logs: 0,
    backups: 0,
    tracked: 0,
    skipped: 0,
    invalid: 0,
    unknown: 0,
  };

  for (const [i, { path, file }] of files.entries()) {
    progress(i);
    if (/\.json$/i.test(path)) {
      const backup = readBackup(await file.text());
      if (!backup) {
        result.invalid++;
        continue;
      }
      result.skipped += backup.skipped;
      if (backup.sources.some(({ kills }) => kills.length)) result.backups++;
      Object.assign(backedUp.characters, backup.characters);
      Object.assign(backedUp.items, backup.items);
      for (const { character, type, name, kills, tracker } of backup.sources) {
        const source = add(character, type, name);
        source.kills = mergeKills(source.kills, kills);
        if (tracker.length)
          source.tracker = mergeTracker(source.tracker, tracker);
      }
      continue;
    }
    if (path.endsWith(".properties")) {
      const { sources, names } = parseTracker(await file.text());
      if (sources.length) Object.assign(characters, Object.fromEntries(names));
      for (const { character, type, name, totals } of sources) {
        const source = add(character, type, name);
        source.tracker = mergeTracker(source.tracker, [totals]);
      }
      continue;
    }
    const character = logCharacter(path);
    if (!character) {
      result.unknown++;
      continue;
    }
    const { sources, names, skipped } = parseLog(await file.text());
    result.skipped += skipped;
    if (sources.length) result.logs++;
    for (const [id, name] of names) items[id] = name;
    for (const { type, name, kills } of sources) {
      const source = add(character, type, name);
      source.kills = mergeKills(source.kills, kills);
    }
  }
  if (!added.size) return result;
  result.tracked = [...added.values()].filter(({ tracker }) => tracker).length;

  // One transaction, so another tab adding files at the same time has to wait.
  const tx = (await open()).transaction(stores, "readwrite");
  const sources = tx.objectStore(sourcesStore);
  const kills = tx.objectStore(killsStore);
  const names = tx.objectStore(namesStore);
  await Promise.all([
    ...[...added].map(async ([key, source]) => {
      const { character, type, name } = source;
      const [saved, before] = await Promise.all([
        sources.get(key),
        kills.get(key),
      ]);
      const next: Source = {
        ...(saved && readSource(saved)),
        key,
        character,
        type,
        name,
      };
      const writes: Promise<unknown>[] = [];
      if (source.kills.length) {
        const old = before?.split("\n") ?? [];
        const all = mergeKills(old, source.kills);
        result.kills += all.length - old.length;
        next.log = totalKills(all);
        writes.push(kills.put(all.join("\n"), key));
      }
      if (source.tracker)
        next.tracker = mergeTracker(next.tracker, source.tracker);
      writes.push(sources.put(next));
      await Promise.all(writes);
    }),
    names
      .get("characters")
      .then((saved) =>
        names.put(
          { ...backedUp.characters, ...saved, ...characters },
          "characters",
        ),
      ),
    names
      .get("items")
      .then((saved) =>
        names.put({ ...backedUp.items, ...saved, ...items }, "items"),
      ),
    tx.done,
  ]);
  return result;
}
