import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { nameKey } from "../storage/players";
import { replaces, type Day } from "./history";
import type { PackedDay } from "./history-backup";

// Apart from the exports, which "Clear folder" deletes, as history cannot be made
// again. What was where is apart from the totals, so that the page can open
// without reading every day.
const daysStore = "days";
const placesStore = "places";
const stores = [daysStore, placesStore] as const;

/** The character's `nameKey` and the day. */
type Key = [character: string, day: string];

interface HistoryDB extends DBSchema {
  days: {
    key: Key;
    value: Day;
  };
  places: {
    key: Key;
    /** Read it with `unpack`. */
    value: ArrayBuffer;
  };
}

let database: Promise<IDBPDatabase<HistoryDB>> | undefined;
function open() {
  return (database ??= openDB<HistoryDB>("osrskit-history", 1, {
    upgrade(db) {
      for (const store of stores) db.createObjectStore(store);
    },
  }).catch((error) => {
    // Try again next time.
    database = undefined;
    throw error;
  }));
}

const keyOf = (character: string, day: string): Key => [
  nameKey(character),
  day,
];

/** Every character's days, oldest first. */
export async function loadDays() {
  const days = await (await open()).getAll(daysStore);
  // They come out by character first.
  return days.sort((a, b) => a.day.localeCompare(b.day));
}

export async function loadDay(character: string, day: string) {
  return (await open()).get(daysStore, keyOf(character, day));
}

export async function loadPlaces(character: string, day: string) {
  return (await open()).get(placesStore, keyOf(character, day));
}

/** Everything that is saved, for every character. */
export async function backUpHistory(): Promise<PackedDay[]> {
  const tx = (await open()).transaction(stores, "readonly");
  // Both in the order of their keys, which are the same.
  const [days, places] = await Promise.all([
    tx.objectStore(daysStore).getAll(),
    tx.objectStore(placesStore).getAll(),
    tx.done,
  ]);
  return days.map((day, i) => ({ day, packed: places[i] }));
}

/**
 * Saves days, unless a better one is saved already. Returns how many were. One
 * transaction, so another tab doing the same has to wait.
 */
export async function saveDays(added: PackedDay[]) {
  const tx = (await open()).transaction(stores, "readwrite");
  const days = tx.objectStore(daysStore);
  const places = tx.objectStore(placesStore);
  async function write() {
    let count = 0;
    for (const { day, packed } of added) {
      const key = keyOf(day.character, day.day);
      const saved = await days.get(key);
      if (saved && !replaces(day, saved)) continue;
      await Promise.all([days.put(day, key), places.put(packed, key)]);
      count++;
    }
    return count;
  }
  const [count] = await Promise.all([write(), tx.done]);
  return count;
}

export async function deleteHistory(character: string) {
  const tx = (await open()).transaction(stores, "readwrite");
  // Every day of theirs, as lists sort after any text.
  const all = IDBKeyRange.bound([nameKey(character)], [nameKey(character), []]);
  await Promise.all([
    ...stores.map((store) => tx.objectStore(store).delete(all)),
    tx.done,
  ]);
}
