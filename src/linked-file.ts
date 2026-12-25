import { useSyncExternalStore } from "react";
import { readSnapshot, type Snapshot } from "./data";
import { DwmsError, isDwmsCsv, toStorageJson } from "./dwms";
import { formatTimestamp, parseExport } from "./export-file";
import {
  droppedExports,
  linkedExports,
  pickedExports,
  type Chosen,
} from "./export-folder";
import {
  characterOf,
  findPlayer,
  ownerOf,
  playerLabels,
  withCharacter,
  type Owned,
} from "./players";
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
      multiple: boolean;
      types: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<FileHandle[]>;
    showDirectoryPicker?: (options: {
      id: string;
    }) => Promise<FileSystemDirectoryHandle>;
  }
  interface DataTransferItem {
    getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
  }
}

/** A character's file as last read, which reopens it after a reload. */
type Saved = {
  text: string;
  modified: number;
  handle?: FileHandle;
  /** Set for a file that never changes, as each export makes a new one. */
  final?: boolean;
  nameless?: boolean;
  /** Which version of the linked file was read last. */
  seen?: string;
  /** When this character was last picked, to come back to the latest one. */
  shown?: number;
};
/**
 * The plugin has a file for each character. It used to save them all to the same
 * one, so several players can follow one file, and each keeps their last export.
 */
type Player = Saved &
  Owned & {
    /** Its key in the database. */
    id: string;
    /** What Firefox follows. A saved one would be a copy that never updates. */
    file?: File;
  };

type LinkedFile = {
  /**
   * The first render, on the server too, does not know of a file yet. It is
   * `reopening` while one from the last visit is read.
   */
  status: "starting" | "reopening" | "closed" | "opening" | "open";
  data?: Snapshot;
  /** Everyone whose file is open. */
  players: {
    id: string;
    label: string;
    name?: string;
    nameless?: boolean;
    saved: string;
  }[];
  /** Whose is shown. */
  player?: string;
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
  "This browser won't let the page follow files. Choose again to open it without live updates.";
const unreadable =
  "That file can't be read. Choose the OSRSKit plugin's storage.json, or an items CSV from Dude, Where's My Stuff?";

const starting: LinkedFile = { status: "starting", players: [], link: "once" };
let current = starting;
let players: Player[] = [];
let shown: Player | undefined;
let nextPricing = 0;
let misses = 0;
let checking = false;
/** Goes up when others are opened, shown or closed, so slower reads stop. */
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
// Without a copy, the file only has to be opened again after a reload.
function save({ id, name, file, ...saved }: Player) {
  // Firefox's versions are the whole text, for a file that is not kept.
  if (file) saved.seen = undefined;
  return database("readwrite", (store) => store.put(saved, id)).catch(() => {});
}
const forget = ({ id }: Player) =>
  database("readwrite", (store) => store.delete(id)).catch(() => {});

const listed = () =>
  playerLabels(players).map(({ player, label }) => ({
    id: player.id,
    label,
    name: player.name,
    nameless: player.nameless,
    saved: formatTimestamp(new Date(player.modified).toISOString()),
  }));

/** What the page shows, as it was read, to share a copy of it. */
export const openExport = () =>
  shown && { text: shown.text, modified: shown.modified };

/** Shows a player's file as it was last read. */
function show(player: Player, link: LinkedFile["link"]) {
  const data = readSnapshot(player.text, player.modified, known);
  shown = player;
  misses = 0;
  nextPricing = Date.now() + repriceMs;
  update({
    status: "open",
    data,
    players: listed(),
    player: player.id,
    problem: undefined,
    link,
  });
  void price();
}

/** Shows a player who was not shown before, and comes back to them later. */
function pick(player: Player, link: LinkedFile["link"]) {
  player.shown = Date.now();
  void save(player);
  show(player, link);
}

/** Fills in the latest prices once they arrive, as the items need not wait. */
async function price() {
  const { data } = current;
  const prices = await getLookups();
  // Another file may be shown by now, or this one closed.
  if (!shown || data !== current.data || prices === data?.prices) return;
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

const followed = ({ handle, file }: Player) => handle ?? file;

type Change = { text: string; modified: number; version: string };

/** Reads what is followed, unless it is still the version that was seen. */
async function readChange(
  source: FileHandle | File,
  seen?: string,
): Promise<Change | undefined> {
  if (source instanceof File) {
    // Its date and size never change, so only the text tells. It is checked
    // often enough for the time of a change to be now.
    const text = await source.text();
    if (text === seen) return undefined;
    return { text, modified: Date.now(), version: text };
  }
  const file = await source.getFile();
  if (version(file) === seen) return undefined;
  return {
    text: await file.text(),
    modified: file.lastModified,
    version: version(file),
  };
}

/** Saves what was read for its player, who may be new. */
function keep(
  read: Pick<
    Player,
    "text" | "modified" | "handle" | "file" | "final" | "seen"
  >,
  owner?: Player,
) {
  const character = characterOf(read.text);
  const name = character ?? owner?.name;
  const next = {
    ...read,
    name,
    nameless: !character,
    text: withCharacter(read.text, name),
  };
  const player = owner
    ? Object.assign(owner, next)
    : { ...next, id: crypto.randomUUID() };
  if (!owner) players.push(player);
  void save(player);
  return player;
}

/** Notes which version was read for everyone who follows the same file. */
function markSeen(source: FileHandle | File, seen: string) {
  for (const player of players) {
    if (followed(player) !== source) continue;
    player.seen = seen;
    void save(player);
  }
}

/** Everyone who follows this file, who then share this handle to it. */
async function shareHandle(handle: FileHandle) {
  const sharing: Player[] = [];
  for (const player of players)
    if (await player.handle?.isSameEntry(handle)) sharing.push(player);
  for (const player of sharing) player.handle = handle;
  return sharing;
}

/** Reads a chosen file, and follows it if it can change and the browser can. */
async function read({ file, ...chosen }: Chosen, last?: Player) {
  const handle = chosen.handle as FileHandle | undefined;
  const content = await file.text();
  const final = isDwmsCsv(content);
  const text = toStorageJson(content);
  // Throws if it is anything else, before anything is kept.
  readSnapshot(text, file.lastModified, known);
  const linked = final ? undefined : handle;
  const sharing = linked ? await shareHandle(linked) : [];
  const follow = !final && rereadsFiles();
  if (linked) markSeen(linked, version(file));
  // A CSV does not replace what the plugin exported for someone.
  const before = [last, ...sharing].find(
    (player) => player && (player.nameless || characterOf(text)),
  );
  return keep(
    {
      text,
      modified: file.lastModified,
      handle: linked,
      file: !linked && follow ? file : undefined,
      final,
      seen: linked ? version(file) : follow ? content : undefined,
    },
    ownerOf(players, text, before),
  );
}

/**
 * Opens files and shows the newest. Each goes to the character it is for, and
 * one that does not say is someone new, unless it is to replace the one shown.
 */
async function open(chosen: Chosen[], replace = false) {
  const id = ++session;
  update({ status: current.data ? "open" : "opening", problem: undefined });
  await loading;
  const last = replace ? shown : undefined;
  const problems: string[] = [];
  let latest: Player | undefined;
  // The newest last, as it is the one to keep if two are for one character.
  for (const next of chosen.toSorted(
    (a, b) => a.file.lastModified - b.file.lastModified,
  ))
    try {
      latest = await read(next, last);
    } catch (error) {
      const problem = error instanceof DwmsError ? error.message : unreadable;
      problems.push(
        chosen.length > 1 ? next.file.name + ": " + problem : problem,
      );
    }
  if (latest && (id === session || !shown)) {
    pick(latest, followed(latest) ? "live" : "once");
  } else if (shown)
    // Its last file stays, or someone else was picked while reading.
    update({ status: "open", players: listed() });
  else {
    const before = latestPlayer();
    if (before) await showPlayer(before.id);
    else update({ status: "closed" });
  }
  if (problems.length) update({ problem: problems.join(" ") });
}

/** Keeps what was read from a player's file. Throws if it is not an export. */
function receive(
  player: Player,
  source: FileHandle | File,
  { modified, version, ...change }: Change,
) {
  const text = toStorageJson(change.text);
  readSnapshot(text, modified, known);
  markSeen(source, version);
  const owner = ownerOf(players, text, player);
  // Firefox has no date for it, and this one was read before.
  const same = owner?.text === withCharacter(text, owner?.name);
  if (source instanceof File && same) return;
  const latest = keep(
    {
      text,
      modified,
      seen: version,
      handle: source instanceof File ? undefined : source,
      file: source instanceof File ? source : undefined,
    },
    owner,
  );
  if (latest === shown) show(latest, "live");
  // Someone who was here already waits in the list of players.
  else if (!owner && player === shown) pick(latest, "live");
  else update({ players: listed() });
}

/** Reads the shown player's file again if it has changed. */
async function checkShown(player: Player, source: FileHandle | File) {
  const id = session;
  try {
    const change = await readChange(source, player.seen);
    if (id !== session) return;
    if (change)
      try {
        receive(player, source, change);
      } catch {
        // The last one stays.
        markSeen(source, change.version);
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
  }
}

/** Does the same for everyone else, to list how old their exports are. */
async function checkOthers() {
  const id = session;
  const checked = new Set([shown && followed(shown)]);
  for (const player of [...players]) {
    const source = followed(player);
    if (!source || checked.has(source)) continue;
    checked.add(source);
    try {
      if ((await linkOf(player)) !== "live") continue;
      const change = await readChange(source, player.seen);
      if (id !== session) return;
      if (change) receive(player, source, change);
    } catch {
      // What is wrong with it is said once they are shown.
    }
  }
}

/** Reads the linked files again if they have changed. */
async function check() {
  // In the background too in Firefox, which cannot say when a file changed.
  if (checking || !shown || (document.hidden && !rereadsFiles())) return;
  checking = true;
  try {
    const source = followed(shown);
    if (source && (current.link === "live" || current.link === "lost"))
      await checkShown(shown, source);
    await checkOthers();
  } finally {
    checking = false;
  }
}

/** Whether a player's file can be followed right now. */
async function linkOf(player: Player): Promise<LinkedFile["link"]> {
  if (player.file) return "live";
  const answer = await player.handle
    ?.queryPermission({ mode: "read" })
    .catch(() => undefined);
  if (answer === "granted") return "live";
  // Asking to resume does nothing once it is denied.
  if (answer === "prompt") return "paused";
  return rereadsFiles() && !player.final ? "paused" : "once";
}

/** Swaps to another character's file. */
export async function showPlayer(id: string) {
  const player = players.find((player) => player.id === id);
  if (!player || player === shown) return;
  const asked = ++session;
  const link = await linkOf(player);
  if (asked !== session) return;
  pick(player, link);
  await check();
}

/** Says whose the shown file is, replacing the one they had before. */
export function namePlayer(name: string) {
  const player = shown;
  if (!player) return;
  const before = findPlayer(players, name);
  if (before && before !== player) {
    players = players.filter((other) => other !== before);
    void forget(before);
  }
  player.name = before?.name ?? name;
  player.text = withCharacter(player.text, player.name);
  void save(player);
  show(player, current.link);
}

/** Reads everyone's files from the last visit. */
async function load() {
  // Both in the order of their keys.
  const [keys, files] = await Promise.all([
    database("readonly", (store) => store.getAllKeys()),
    database<Saved[]>("readonly", (store) => store.getAll()),
  ]);
  for (const [i, saved] of files.entries())
    try {
      // Throws if it is from a version that is no longer read.
      const { character: name } = parseExport(saved.text);
      const player: Player = {
        ...saved,
        id: String(keys[i]),
        name,
        nameless: saved.nameless ?? !name,
      };
      if (player.handle) await shareHandle(player.handle);
      players.push(player);
    } catch {
      // Not usable, so this one has to be opened again.
    }
}

const latestPlayer = () =>
  players.toSorted((a, b) => (b.shown ?? 0) - (a.shown ?? 0)).at(0);

let loading: Promise<void> | undefined;
/** Reopens the files from the last visit and starts following the one shown. */
export async function startLinkedFile() {
  if (loading) return;
  setInterval(() => {
    void check();
    reprice();
  }, pollMs);
  document.addEventListener("visibilitychange", check);
  const id = session;
  // Without a copy, it asks for the file.
  loading = load().catch(() => {});
  await loading;
  if (id !== session) return;
  const player = latestPlayer();
  if (!player) return update({ status: "closed" });
  update({ status: "reopening" });
  try {
    const link = await linkOf(player);
    if (id !== session) return;
    show(player, link);
  } catch {
    if (id === session) update({ status: "closed" });
    return;
  }
  await check();
}

/** Says why the browser's picker gave nothing, unless it was just closed. */
function pickerFailed(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    setRefused(true);
    update({ problem: chooseAgain });
  } else if (name !== "AbortError")
    update({ problem: "The browser couldn't open that." });
}

/**
 * Asks for files and links them. Only for browsers that can. `replace` asks for
 * one, to take the place of the one shown.
 */
export async function chooseFiles(replace?: boolean) {
  let chosen: Chosen[];
  try {
    const handles = await window.showOpenFilePicker!({
      id: "osrskit",
      multiple: !replace,
      types: [
        {
          description: "Storage export",
          accept: { "application/json": [".json"], "text/csv": [".csv"] },
        },
      ],
    });
    chosen = await Promise.all(
      handles.map(async (handle) => ({ file: await handle.getFile(), handle })),
    );
  } catch (error) {
    return pickerFailed(error);
  }
  await open(chosen, replace);
}

/** Opens every export found in a folder. */
async function openFound(chosen: Chosen[]) {
  if (chosen.length) await open(chosen);
  else update({ problem: "There's no storage.json in that folder." });
}

/** Asks for a folder and links the exports in it. Only for browsers that can. */
export async function chooseFolder() {
  let chosen: Chosen[];
  try {
    chosen = await linkedExports(
      await window.showDirectoryPicker!({ id: "osrskit" }),
    );
  } catch (error) {
    return pickerFailed(error);
  }
  await openFound(chosen);
}

/** Opens a folder from an input, in browsers that cannot link it. */
export const openFolder = (files: FileList) => openFound(pickedExports(files));

/** Opens files from an input, in browsers that cannot link them. */
export const openFiles = (files: File[], replace?: boolean) =>
  open(
    files.map((file) => ({ file })),
    replace,
  );

/**
 * Opens dropped files, or the exports in dropped folders, and follows them if
 * the browser can. Returns whether there were any.
 */
export async function dropFiles(items: DataTransferItem[]) {
  const dropped = await Promise.all(
    // All of them have to be asked for before anything is awaited.
    items.map(async (item): Promise<Chosen[]> => {
      const entry = item.webkitGetAsEntry();
      const file = item.getAsFile();
      const asked = item.getAsFileSystemHandle?.();
      const handle = (await asked?.catch(() => null)) as FileHandle | null;
      // Dropping a file allows reading it, unless the browser refuses all links.
      const answer = await handle?.queryPermission({ mode: "read" });
      if (answer) setRefused(answer === "denied");
      const linked = answer === "denied" ? undefined : (handle ?? undefined);
      if (entry?.isDirectory)
        return (
          linked
            ? linkedExports(
                linked as FileSystemHandle as FileSystemDirectoryHandle,
              )
            : droppedExports(entry as FileSystemDirectoryEntry)
        ).catch(() => []);
      return file ? [{ file, handle: linked }] : [];
    }),
  );
  const chosen = dropped.flat();
  if (chosen.length) void open(chosen);
  return chosen.length > 0;
}

/** Says why a dropped folder without exports or loot was not opened. */
export const rejectFolder = () =>
  update({
    problem: "There's no storage.json or loot in that folder.",
  });

/** Asks the browser to let a remembered file be read again. */
export async function resumeFile() {
  const player = shown;
  const answer = await player?.handle
    ?.requestPermission({ mode: "read" })
    .catch(() => undefined);
  if (answer !== "granted" || player !== shown) return;
  update({ link: "live" });
  await check();
}

/** Closes the shown file and deletes this browser's copy of it. */
export async function closeFile() {
  const player = shown;
  if (!player) return;
  const id = ++session;
  shown = undefined;
  players = players.filter((other) => other !== player);
  // First, so that the page only looks closed once nothing is kept.
  await forget(player);
  if (id !== session) return;
  const next = latestPlayer();
  if (next) return showPlayer(next.id);
  update({
    status: "closed",
    data: undefined,
    players: [],
    player: undefined,
    link: "once",
    problem: undefined,
  });
}

export const dismissProblem = () => update({ problem: undefined });
