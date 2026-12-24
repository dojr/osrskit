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
const stores = [sourcesStore, killsStore, namesStore];

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const finished = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });

let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("osrskit-loot", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(sourcesStore, { keyPath: "key" });
      request.result.createObjectStore(killsStore);
      request.result.createObjectStore(namesStore);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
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
  const transaction = (await open()).transaction([sourcesStore, namesStore]);
  const names = transaction.objectStore(namesStore);
  const [sources, characters, items] = await Promise.all([
    done<Source[]>(transaction.objectStore(sourcesStore).getAll()),
    done<Loot["characters"] | undefined>(names.get("characters")),
    done<Loot["items"] | undefined>(names.get("items")),
  ]);
  return { sources, characters: characters ?? {}, items: items ?? {} };
}

/** A source's kills, oldest first. Read them with `decodeKill`. */
export async function loadKills(key: string) {
  const store = (await open()).transaction(killsStore).objectStore(killsStore);
  const kills = await done<string | undefined>(store.get(key));
  return kills?.split("\n") ?? [];
}

export async function nameCharacter(hash: string, name: string) {
  const transaction = (await open()).transaction(namesStore, "readwrite");
  const store = transaction.objectStore(namesStore);
  const characters = await done(store.get("characters"));
  store.put({ ...characters, [hash]: name }, "characters");
  await finished(transaction);
}

export async function clearLoot() {
  const transaction = (await open()).transaction(stores, "readwrite");
  for (const store of stores) transaction.objectStore(store).clear();
  await finished(transaction);
}

export type ImportResult = {
  /** Kills with dates that were not saved before. */
  kills: number;
  logs: number;
  /** Sources in Loot Tracker's totals. */
  tracked: number;
  /** Lines that could not be read. */
  skipped: number;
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
    tracker?: Totals;
  };
  const added = new Map<string, Added>();
  function add(character: string, type: LootType, name: string) {
    const key = sourceKey(character, type, name);
    if (!added.has(key)) added.set(key, { character, type, name, kills: [] });
    return added.get(key)!;
  }
  const characters: Record<string, string> = {};
  const items: Record<string, string> = {};
  const result = { kills: 0, logs: 0, tracked: 0, skipped: 0, unknown: 0 };

  for (const [i, { path, file }] of files.entries()) {
    progress(i);
    if (path.endsWith(".properties")) {
      const { sources, names } = parseTracker(await file.text());
      result.tracked += sources.length;
      if (sources.length) Object.assign(characters, Object.fromEntries(names));
      for (const { character, type, name, totals } of sources) {
        const source = add(character, type, name);
        source.tracker = mergeTracker(source.tracker, totals);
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

  // One transaction, so another tab adding files at the same time has to wait.
  const transaction = (await open()).transaction(stores, "readwrite");
  const sources = transaction.objectStore(sourcesStore);
  const kills = transaction.objectStore(killsStore);
  const names = transaction.objectStore(namesStore);
  const complete = finished(transaction);
  await Promise.all([
    ...[...added].map(async ([key, source]) => {
      const { character, type, name } = source;
      const [saved, before] = await Promise.all([
        done<Source | undefined>(sources.get(key)),
        done<string | undefined>(kills.get(key)),
      ]);
      const next: Source = { ...saved, key, character, type, name };
      if (source.kills.length) {
        const old = before?.split("\n") ?? [];
        const all = mergeKills(old, source.kills);
        result.kills += all.length - old.length;
        next.log = totalKills(all);
        kills.put(all.join("\n"), key);
      }
      if (source.tracker)
        next.tracker = mergeTracker(saved?.tracker, source.tracker);
      sources.put(next);
    }),
    done(names.get("characters")).then((saved) =>
      names.put({ ...saved, ...characters }, "characters"),
    ),
    done(names.get("items")).then((saved) =>
      names.put({ ...saved, ...items }, "items"),
    ),
  ]);
  await complete;
  return result;
}
