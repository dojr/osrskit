import { useSyncExternalStore } from "react";
import { readSnapshot, type Snapshot } from "./data";
import { DwmsError, isDwmsCsv, toStorageJson } from "./dwms";
import { getLookups, known } from "./prices";

// Chromium's file linking, which TypeScript's DOM types leave out. Firefox
// follows the chosen file itself instead, and other browsers open it once.
type Permission = (options: { mode: "read" }) => Promise<PermissionState>;
type FileHandle = FileSystemFileHandle & {
  queryPermission: Permission;
  requestPermission: Permission;
};
declare global {
  interface Window {
    showOpenFilePicker?: (options: {
      id: string;
      types: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<FileHandle[]>;
  }
  interface DataTransferItem {
    getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
  }
}

/** The file as last read, which reopens it after a reload. */
type Saved = {
  text: string;
  modified: number;
  handle?: FileHandle;
  /** Set for a file that never changes, as each export makes a new one. */
  final?: boolean;
};

type LinkedFile = {
  /**
   * The first render, on the server too, does not know of a file yet. It is
   * `reopening` while one from the last visit is read.
   */
  status: "starting" | "reopening" | "closed" | "opening" | "open";
  data?: Snapshot;
  /**
   * - `once`: read when it was opened, as the browser cannot follow it or the
   *   file never changes.
   * - `live`: read again whenever it changes.
   * - `paused`: the browser wants the user's permission again first, or in
   *   Firefox, the file itself.
   * - `lost`: it is not where it was, or cannot be read.
   */
  link: "once" | "live" | "paused" | "lost";
  /** Why the last file could not be shown. */
  problem?: string;
};

const pollMs = 2000;
// How long the server waits before trying an unavailable price list again.
const repriceMs = 60_000;
// A save can make the file unreadable for a moment.
const missesUntilLost = 3;
/** Shown after a link is refused, when the ordinary file picker is next. */
export const chooseAgain =
  "This browser won't let the page follow files. Choose the file again to open it without live updates.";
const unreadable =
  "That file can't be read. Choose the OSRSKit plugin's storage.json, or an items CSV from Dude, Where's My Stuff?";

const starting: LinkedFile = { status: "starting", link: "once" };
let current = starting;
/** What is followed: a handle to the file, or in Firefox the file itself. */
let handle: FileHandle | File | undefined;
/** The text and time that the data came from. */
let source: Pick<Saved, "text" | "modified"> | undefined;
let nextPricing = 0;
/** Which version of the file was read last. */
let seen = "";
let misses = 0;
let checking = false;
/** Goes up with every file opened or closed, so slower reads of others stop. */
let session = 0;
const listeners = new Set<() => void>();

function update(changes: Partial<LinkedFile>) {
  current = { ...current, ...changes };
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const useLinkedFile = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => starting,
  );

/** Runs one request on this browser's copy, which only it can read. */
function database<T>(
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const opening = indexedDB.open("osrskit", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("files");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const transaction = db.transaction("files", mode);
      const asked = request(transaction.objectStore("files"));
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
const key = "storage";
// Without a copy, the file only has to be opened again after a reload.
const save = (saved: Saved) =>
  database("readwrite", (store) => store.put(saved, key)).catch(() => {});
const forget = () =>
  database("readwrite", (store) => store.delete(key)).catch(() => {});

/** What the page shows, as it was read, to share a copy of it. */
export const openExport = () => source;

/** Shows what was read from the file. */
function show(
  data: Snapshot,
  text: string,
  modified: number,
  changes?: Partial<LinkedFile>,
) {
  source = { text, modified };
  nextPricing = Date.now() + repriceMs;
  update({ status: "open", data, problem: undefined, ...changes });
  void price();
}

/** Fills in the latest prices once they arrive, as the items need not wait. */
async function price() {
  const shown = source;
  const prices = await getLookups();
  // The file may have changed or been closed in the meantime.
  if (!shown || shown !== source || prices === current.data?.prices) return;
  update({ data: readSnapshot(shown.text, shown.modified, prices) });
}

/** Tries again each minute while the prices are unavailable. */
function reprice() {
  if (current.data?.prices?.complete !== false || document.hidden) return;
  if (Date.now() < nextPricing) return;
  nextPricing = Date.now() + repriceMs;
  void price();
}

/** RuneLite is on a computer, so neither it nor its folders are on these. */
export const onPhone = () => /Android|iPhone|iPad/.test(navigator.userAgent);

// Browsers built into other apps can have file linking but refuse every link,
// which only shows once a file is picked. Kept for this version of the browser,
// as a later one may allow it.
const refusedKey = "osrskit:links-refused";
let refused: boolean | undefined;
function linksRefused() {
  try {
    refused ??= localStorage.getItem(refusedKey) === navigator.userAgent;
  } catch {
    refused = false;
  }
  return refused;
}
function setRefused(next: boolean) {
  if (next === linksRefused()) return;
  refused = next;
  try {
    if (next) localStorage.setItem(refusedKey, navigator.userAgent);
    else localStorage.removeItem(refusedKey);
  } catch {
    // It is found out again after a reload.
  }
}

/** Whether this browser can link files, and remember them after a reload. */
export const canLink = () =>
  window.showOpenFilePicker !== undefined && !linksRefused();

// Firefox reads what is in a chosen file now, not when it was chosen. Others
// refuse to read a file that has changed, and nothing tells which is which.
const rereadsFiles = () =>
  /^(?!.*Android).*Firefox\//.test(navigator.userAgent);

/** Whether this browser can follow a file. Only call this once started. */
export const canFollow = () => canLink() || rereadsFiles();

const version = (file: File) => file.lastModified + "/" + file.size;

/** Reads what is followed, unless it is still the version that was seen. */
async function readChange(followed: FileHandle | File) {
  if (followed instanceof File) {
    // Its date and size never change, so only the text tells. It is checked
    // often enough for the time of a change to be now.
    const text = await followed.text();
    if (text === seen) return undefined;
    return { text, modified: Date.now(), version: text };
  }
  const file = await followed.getFile();
  if (version(file) === seen) return undefined;
  return {
    text: await file.text(),
    modified: file.lastModified,
    version: version(file),
  };
}

/** Shows a file, and follows it if it can change and the browser can. */
async function open(file: File, linked?: FileHandle) {
  const id = ++session;
  const { status } = current;
  update({
    status: status === "open" ? "open" : "opening",
    problem: undefined,
  });
  try {
    const content = await file.text();
    if (id !== session) return;
    const final = isDwmsCsv(content);
    const text = toStorageJson(content);
    const data = readSnapshot(text, file.lastModified, known);
    const next = final ? undefined : linked;
    handle = next ?? (rereadsFiles() && !final ? file : undefined);
    seen = next ? version(file) : content;
    misses = 0;
    show(data, text, file.lastModified, { link: handle ? "live" : "once" });
    void save({ text, modified: file.lastModified, handle: next, final });
  } catch (error) {
    if (id === session)
      update({
        status: status === "open" ? "open" : "closed",
        problem: error instanceof DwmsError ? error.message : unreadable,
      });
  }
}

/** Reads the linked file again if it has changed. */
async function check() {
  if (!handle || checking || current.link === "paused") return;
  // In the background too in Firefox, which cannot say when a file changed.
  if (document.hidden && !(handle instanceof File)) return;
  const id = session;
  checking = true;
  try {
    const followed = handle;
    const change = await readChange(followed);
    if (id !== session) return;
    if (change) {
      const { modified } = change;
      let { text } = change;
      seen = change.version;
      let data: Snapshot | undefined;
      try {
        text = toStorageJson(text);
        data = readSnapshot(text, modified, known);
      } catch {
        // Said below, and the last one stays.
      }
      if (data) {
        show(data, text, modified);
        void save({
          text,
          modified,
          // A saved File would be a copy, which nothing updates.
          handle: followed instanceof File ? undefined : followed,
        });
      } else
        update({
          problem:
            "The latest export can't be read, so this is the one before.",
        });
    }
    misses = 0;
    if (current.link !== "live") update({ link: "live" });
  } catch (error) {
    if (id !== session) return;
    if (error instanceof DOMException && error.name === "NotAllowedError")
      update({ link: "paused" });
    else if (++misses === missesUntilLost) update({ link: "lost" });
  } finally {
    checking = false;
  }
}

let started = false;
/** Reopens the file from the last visit and starts following it. */
export async function startLinkedFile() {
  if (started) return;
  started = true;
  setInterval(() => {
    void check();
    reprice();
  }, pollMs);
  document.addEventListener("visibilitychange", check);
  const id = session;
  try {
    const saved = await database<Saved | undefined>("readonly", (store) =>
      store.get(key),
    );
    if (saved) {
      if (id === session) update({ status: "reopening" });
      const data = readSnapshot(saved.text, saved.modified, known);
      const answer = await saved.handle?.queryPermission({ mode: "read" });
      if (id !== session) return;
      // Asking to resume does nothing once it is denied.
      handle = answer === "denied" ? undefined : saved.handle;
      show(data, saved.text, saved.modified, {
        link:
          answer === "granted"
            ? "live"
            : handle || (rereadsFiles() && !saved.final)
              ? "paused"
              : "once",
      });
      return check();
    }
  } catch {
    // Nothing usable was kept, so ask for the file.
  }
  if (id === session) update({ status: "closed" });
}

/** Asks for the file and links it. Only for browsers that can. */
export async function chooseFile() {
  let next: FileHandle;
  let file: File;
  try {
    [next] = await window.showOpenFilePicker!({
      id: "osrskit",
      types: [
        {
          description: "Storage export",
          accept: { "application/json": [".json"], "text/csv": [".csv"] },
        },
      ],
    });
    file = await next.getFile();
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError") {
      setRefused(true);
      update({ problem: chooseAgain });
      // Closing the file picker is not a problem.
    } else if (name !== "AbortError")
      update({ problem: "The browser couldn't open that file." });
    return;
  }
  await open(file, next);
}

/** Opens a file from an input, in browsers that cannot link it. */
export const openFile = (file: File) => open(file);

/** Opens a dropped file, and follows it if the browser can. */
export async function dropFile(item: DataTransferItem) {
  // Both have to be asked for before anything is awaited.
  const file = item.getAsFile();
  const dropped = item.getAsFileSystemHandle?.();
  const next = (await dropped?.catch(() => null)) as FileHandle | null;
  // Dropping a file allows reading it, unless the browser refuses all links.
  const answer = await next?.queryPermission({ mode: "read" });
  if (answer) setRefused(answer === "denied");
  if (file)
    await open(file, answer === "denied" ? undefined : (next ?? undefined));
}

/** Says why a dropped folder without loot was not opened. */
export const rejectFolder = () =>
  update({
    problem: "That's a folder. Drop the storage.json or CSV inside it instead.",
  });

/** Asks the browser to let a remembered file be read again. */
export async function resumeFile() {
  const asked = handle;
  if (!asked || asked instanceof File) return;
  const answer = await asked
    .requestPermission({ mode: "read" })
    .catch(() => undefined);
  if (answer !== "granted" || asked !== handle) return;
  update({ link: "live" });
  await check();
}

/** Stops following the file and deletes this browser's copy. */
export async function closeFile() {
  const id = ++session;
  handle = undefined;
  source = undefined;
  // First, so that the page only looks closed once nothing is kept.
  await forget();
  if (id !== session) return;
  update({
    status: "closed",
    data: undefined,
    link: "once",
    problem: undefined,
  });
}

export const dismissProblem = () => update({ problem: undefined });
