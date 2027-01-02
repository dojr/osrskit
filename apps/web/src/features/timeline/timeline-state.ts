import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { create } from "zustand";
import type { Shot } from "../screenshots/runelite-screenshots";
import { folderShots } from "../screenshots/shot-folder";
import {
  moveSource,
  type MaxedAnswers,
  type Merged,
  type TimelineShot,
} from "./timeline";

// What the names in someone's folder say is kept in this browser, and never sent
// anywhere. The pictures stay where they are, and are only read to be shown. The
// ones in the account are not part of this, as `src/screenshots.ts` loads them.
type Folder = Awaited<ReturnType<NonNullable<Window["showDirectoryPicker"]>>>;
type Kept = {
  shots: Omit<TimelineShot, "read">[];
  merged: Merged;
  maxed?: State["maxed"];
  /** To look in it again. Only where the browser can. */
  folder?: Folder;
};
type State = {
  /** Whether it is known what is kept, which it never is on the server. */
  ready: boolean;
  /** Those in the folder, if one was chosen. */
  shots: TimelineShot[];
  /** Only what was decided by hand, or together with that. */
  merged: Merged;
  /** What is known of when they maxed, from asking them or looking it up. */
  maxed: MaxedAnswers;
  /** Whether to ask them even if it can be looked up. */
  asking: boolean;
  /**
   * Whether the pictures can be shown. With `ask`, the browser wants to be asked
   * for the folder again first, and with `no`, it has to be chosen again. It is
   * `looking` while the folder is read again.
   */
  pictures: "yes" | "looking" | "ask" | "no";
};
const starting: State = {
  ready: false,
  shots: [],
  merged: {},
  maxed: {},
  asking: false,
  pictures: "no",
};
export const useTimeline = create<State>()(() => starting);
let folder: Folder | undefined;
/** Goes up when others are opened, so that what is still being read is not. */
let session = 0;
const update = (changes: Partial<State>) => useTimeline.setState(changes);

interface TimelineDB extends DBSchema {
  kept: {
    key: string;
    value: Kept;
  };
}

const key = "timeline";
let database: Promise<IDBPDatabase<TimelineDB>> | undefined;
function openDatabase() {
  return (database ??= openDB<TimelineDB>("osrskit-timeline", 1, {
    upgrade(db) {
      db.createObjectStore("kept");
    },
  }).catch((error) => {
    // Try again next time.
    database = undefined;
    throw error;
  }));
}
// Without it, the folder only has to be chosen again after a reload.
const save = () => {
  const { shots, merged, maxed } = useTimeline.getState();
  return openDatabase()
    .then((db) =>
      db.put(
        "kept",
        {
          // Functions cannot be kept.
          shots: shots.map(({ read: _, ...shot }) => shot),
          merged,
          maxed,
          folder,
        },
        key,
      ),
    )
    .catch(() => {});
};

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
  const kept = await openDatabase()
    .then((db) => db.get("kept", key))
    .catch(() => undefined);
  if (id !== session) return;
  if (!kept) return update({ ready: true });
  folder = kept.folder;
  const permission = await folder
    ?.queryPermission({ mode: "read" })
    .catch(() => undefined);
  if (id !== session) return;
  update({
    ready: true,
    shots: kept.shots,
    merged: kept.merged,
    maxed: kept.maxed ?? {},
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

/** Shows what is in a folder instead of the one that was there before. */
export function openShots(shots: Shot[], chosen?: FileSystemDirectoryHandle) {
  session++;
  folder = chosen as Folder | undefined;
  update({ ready: true, shots, pictures: "yes" });
  void save();
}

/**
 * Says which character a source is of, or that it is one of its own. `merged` is
 * how they are now, which also has what was only guessed.
 */
export function mergeSource(merged: Merged, source: string, to?: string) {
  update({ merged: moveSource(merged, source, to) });
  void save();
}

/** Remembers what is known of a 99 as the last of all, or asks again without it. */
export function answerMaxed(
  taken?: string,
  maxed: MaxedAnswers[string] = false,
) {
  update({
    maxed: taken ? { ...useTimeline.getState().maxed, [taken]: maxed } : {},
    asking: !taken,
  });
  void save();
}

/** Forgets everything, as if no folder was ever chosen. */
export function forgetFolder() {
  session++;
  folder = undefined;
  update({ ...starting, ready: true });
  void openDatabase()
    .then((db) => db.delete("kept", key))
    .catch(() => {});
}
