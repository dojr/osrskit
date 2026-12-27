import { useSyncExternalStore } from "react";
import type { Shot } from "./runelite-screenshots";
import { folderShots } from "./shot-folder";
import {
  guessMerged,
  moveFolder,
  type Merged,
  type TimelineShot,
} from "./timeline";

// What the names of someone's screenshots say is kept in this browser, and never
// sent anywhere. The pictures stay where they are, and are only read to be shown.
type Folder = Awaited<ReturnType<NonNullable<Window["showDirectoryPicker"]>>>;
type Kept = {
  shots: Omit<Shot, "read">[];
  merged: Merged;
  /** To look in it again. Only where the browser can. */
  folder?: Folder;
};
type State = {
  /** `starting` until it is known what is kept, and on the server. */
  status: "starting" | "empty" | "ready";
  shots: TimelineShot[];
  merged: Merged;
  /**
   * Whether the pictures can be shown. With `ask`, the browser wants to be asked
   * for the folder again first, and with `no`, it has to be chosen again. It is
   * `looking` while the folder is read again.
   */
  pictures: "yes" | "looking" | "ask" | "no";
};
const starting: State = {
  status: "starting",
  shots: [],
  merged: {},
  pictures: "no",
};
let current = starting;
let folder: Folder | undefined;
/** Goes up when others are opened, so that what is still being read is not. */
let session = 0;
const listeners = new Set<() => void>();
function update(changes: Partial<State>) {
  current = { ...current, ...changes };
  listeners.forEach((listener) => listener());
}
export const useTimeline = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => current,
    () => starting,
  );

const key = "timeline";
function database<T>(
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const opening = indexedDB.open("osrskit-timeline", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("kept");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const transaction = db.transaction("kept", mode);
      const asked = request(transaction.objectStore("kept"));
      transaction.oncomplete = () => {
        db.close();
        resolve(asked.result);
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
    };
  });
}
// Without it, the folder only has to be chosen again after a reload.
const save = () =>
  database("readwrite", (store) =>
    store.put(
      {
        // Functions cannot be kept.
        shots: current.shots.map(({ read: _, ...shot }) => shot),
        merged: current.merged,
        folder,
      } satisfies Kept,
      key,
    ),
  ).catch(() => {});

/** Looks in the folder again, which may have new ones by now. */
async function readAgain() {
  const id = session;
  update({ pictures: "looking" });
  try {
    const shots = folder ? await folderShots(folder) : [];
    if (id !== session) return;
    // It may have been moved or emptied. What is known stays.
    if (!shots.length) return update({ pictures: "no" });
    update({ shots, pictures: "yes" });
    void save();
  } catch {
    if (id === session) update({ pictures: "no" });
  }
}

let started = false;
/** Opens what was kept from the last visit. */
export async function startTimeline() {
  if (started) return;
  started = true;
  const id = session;
  const kept = await database<Kept | undefined>("readonly", (store) =>
    store.get(key),
  ).catch(() => undefined);
  if (id !== session) return;
  if (!kept?.shots.length) return update({ status: "empty" });
  folder = kept.folder;
  const permission = await folder
    ?.queryPermission({ mode: "read" })
    .catch(() => undefined);
  if (id !== session) return;
  update({
    status: "ready",
    shots: kept.shots,
    merged: kept.merged,
    pictures:
      permission === "granted"
        ? "looking"
        : permission === "prompt"
          ? "ask"
          : "no",
  });
  if (permission === "granted") await readAgain();
}

/** Asks for the folder from the last visit again. Needs a click. */
export async function askAgain() {
  const permission = await folder
    ?.requestPermission({ mode: "read" })
    .catch(() => undefined);
  if (permission === "granted") await readAgain();
}

/**
 * Shows what is in a folder instead of what was there before. `names` are the
 * characters that are known, each with what they were called before.
 */
export function openShots(
  shots: Shot[],
  names: string[][],
  chosen?: FileSystemDirectoryHandle,
) {
  session++;
  folder = chosen as Folder | undefined;
  const known = new Set(current.shots.map(({ folder }) => folder));
  const folders = [...new Set(shots.map(({ folder }) => folder))];
  update({
    status: "ready",
    shots,
    // Only for new ones, as the others may have been taken apart on purpose.
    merged: {
      ...guessMerged(folders, names, (folder) => !known.has(folder)),
      ...current.merged,
    },
    pictures: "yes",
  });
  void save();
}

/** Says which character a folder is of, or that it is one of its own. */
export function mergeFolder(folder: string, to?: string) {
  update({ merged: moveFolder(current.merged, folder, to) });
  void save();
}

/** Forgets everything, as if no folder was ever chosen. */
export function clearTimeline() {
  session++;
  folder = undefined;
  update({ ...starting, status: "empty" });
  void database("readwrite", (store) => store.delete(key)).catch(() => {});
}
