import { readSnapshot } from "./data";
import { DwmsError, isCsvExport, isDwmsCsv } from "./dwms-format";
import {
  droppedExports,
  linkedExports,
  pickedExports,
  type Chosen,
} from "./export-folder";
import { releaseFiles } from "./kept-files";
import {
  closeOnline as closeOnlineAccounts,
  openOnline,
  openPlayers,
} from "./linked-file-account";
import {
  clearDatabase,
  forgetPlayer,
  loadStoredFiles,
  savePlayer,
  type Player,
} from "./linked-file-db";
import {
  allowed,
  canFollow,
  canLink,
  chooseAgain,
  followed,
  linkOf,
  onPhone,
  pickerProblem,
  readChange,
  rereadsFiles,
  setRefused,
  version,
  type Change,
  type FileHandle,
  type FolderHandle,
} from "./linked-file-io";
import {
  addToHistory,
  closed,
  dismissProblem,
  getShown,
  keep,
  keepFolder,
  latestPlayer,
  listed,
  markSeen,
  openExport,
  pick,
  reprice,
  runtime,
  shareHandle,
  show,
  subscribe,
  update,
  useLinkedFile,
  type ListedPlayer,
} from "./linked-file-store";
import { characterOf, findPlayer, ownerOf, withCharacter } from "./players";
import { getKnownLookups, type Lookups } from "../../shared/prices";

/**
 * The last export of each of these open characters, for what shows them
 * together. The other pages only read the one that is shown.
 */
export const openSnapshots = (players: ListedPlayer[], prices?: Lookups) =>
  players.flatMap(({ id, label }) => {
    const player = runtime.players.find((other) => other.id === id);
    if (!player) return [];
    const { from, rows, saved } = readSnapshot(
      player.text,
      player.modified,
      prices,
    );
    // Set for special worlds, such as "Deadman".
    return [{ id, label, saved, rows, mode: from.mode }];
  });

export {
  canFollow,
  canLink,
  chooseAgain,
  dismissProblem,
  onPhone,
  openExport,
  openOnline,
  openPlayers,
  subscribe,
  useLinkedFile,
};

const pollMs = 2000;
// A save can make the file unreadable for a moment.
const missesUntilLost = 3;
const unreadable =
  "That file can't be read. Choose the OSRSKit plugin's storage.json, or an items CSV from Dude, Where's My Stuff?";

/** Converts DWMS CSV text to storage.json, loading the CSV converter on demand. */
async function convertIfCsv(content: string) {
  if (!isCsvExport(content)) return content;
  const { toStorageJson } = await import("./dwms");
  return toStorageJson(content);
}

/** Reads a chosen file, and follows it if it can change and the browser can. */
async function read({ file, character, ...chosen }: Chosen, last?: Player) {
  const handle = chosen.handle as FileHandle | undefined;
  const content = await file.text();
  const final = isDwmsCsv(content);
  const inside = await convertIfCsv(content);
  const nameless = !characterOf(inside);
  const text = withCharacter(inside, character);
  // Throws if it is anything else, before anything is kept.
  readSnapshot(text, file.lastModified, getKnownLookups());
  const linked = final ? undefined : handle;
  const sharing = linked ? await shareHandle(linked) : [];
  const follow = !final && rereadsFiles();
  if (linked) markSeen(linked, version(file));
  // One that does not say whose it is only replaces another like it.
  const before = characterOf(text)
    ? sharing[0]
    : [last, ...sharing].find((player) => player?.nameless);
  return keep(
    {
      text,
      nameless,
      modified: file.lastModified,
      handle: linked,
      file: !linked && follow ? file : undefined,
      final,
      seen: linked ? version(file) : follow ? content : undefined,
    },
    ownerOf(runtime.players, text, before),
  );
}

/**
 * Opens files and shows the newest, or stays with who is shown if theirs is one
 * of them. Each goes to the character it is for, and one that does not say is
 * someone new, unless it is `again` for the one shown. `refreshing` always stays.
 */
async function open(chosen: Chosen[], again = false, refreshing = false) {
  const id = ++runtime.session;
  update({
    status: useLinkedFile.getState().data ? "open" : "opening",
    problem: undefined,
  });
  await runtime.loading;
  const last = again ? getShown() : undefined;
  const problems: string[] = [];
  let latest: Player | undefined;
  let stay = refreshing;
  // The newest last, as it is the one to keep if two are for one character.
  for (const next of chosen.toSorted(
    (a, b) => a.file.lastModified - b.file.lastModified,
  ))
    try {
      latest = await read(next, last);
      stay ||= latest.id === runtime.shownId;
    } catch (error) {
      const problem = error instanceof DwmsError ? error.message : unreadable;
      problems.push(
        chosen.length > 1 ? next.file.name + ": " + problem : problem,
      );
    }
  const currentShown = getShown();
  if (stay && currentShown) latest = currentShown;
  const link = latest && (await linkOf(latest));
  if (latest && link && (id === runtime.session || !runtime.shownId)) {
    pick(latest, link);
  } else if (getShown())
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
async function receive(
  player: Player,
  source: FileHandle | File,
  { modified, version: seenVersion, ...change }: Change,
) {
  const text = await convertIfCsv(change.text);
  readSnapshot(text, modified, getKnownLookups());
  markSeen(source, seenVersion);
  const owner = ownerOf(runtime.players, text, player);
  // Firefox has no date for it, and this one was read before.
  const same = owner?.text === withCharacter(text, owner?.name);
  if (source instanceof File && same) return;
  const latest = keep(
    {
      text,
      modified,
      seen: seenVersion,
      handle: source instanceof File ? undefined : source,
      file: source instanceof File ? source : undefined,
    },
    owner,
  );
  if (latest.id === runtime.shownId) show(latest, "live");
  // Someone who was here already waits in the list of players.
  else if (!owner && player.id === runtime.shownId) pick(latest, "live");
  else update({ players: listed() });
}

/** Reads the shown player's file again if it has changed. */
async function checkShown(player: Player, source: FileHandle | File) {
  const id = runtime.session;
  try {
    const change = await readChange(source, player.seen);
    if (id !== runtime.session) return;
    if (change)
      try {
        await receive(player, source, change);
      } catch {
        // The last one stays.
        markSeen(source, change.version);
        update({
          problem:
            "The latest export can't be read, so this is the one before.",
        });
      }
    runtime.misses = 0;
    if (useLinkedFile.getState().link !== "live") update({ link: "live" });
  } catch (error) {
    if (id !== runtime.session) return;
    if (error instanceof DOMException && error.name === "NotAllowedError")
      update({ link: "paused" });
    else if (++runtime.misses === missesUntilLost) update({ link: "lost" });
  }
}

/** Does the same for everyone else, to list how old their exports are. */
async function checkOthers() {
  const id = runtime.session;
  const shown = getShown();
  const checked = new Set([shown && followed(shown)]);
  for (const player of [...runtime.players]) {
    const source = followed(player);
    if (!source || checked.has(source)) continue;
    checked.add(source);
    try {
      if ((await linkOf(player)) !== "live") continue;
      const change = await readChange(source, player.seen);
      if (id !== runtime.session) return;
      if (change) await receive(player, source, change);
    } catch {
      // What is wrong with it is said once they are shown.
    }
  }
}

/** Reads the linked files again if they have changed. */
async function check() {
  const shown = getShown();
  // In the background too in Firefox, which cannot say when a file changed.
  if (runtime.checking || !shown || (document.hidden && !rereadsFiles()))
    return;
  runtime.checking = true;
  try {
    const source = followed(shown);
    const { link } = useLinkedFile.getState();
    if (source && (link === "live" || link === "lost"))
      await checkShown(shown, source);
    await checkOthers();
  } finally {
    runtime.checking = false;
  }
}

/** Swaps to another character's file. */
export async function showPlayer(id: string) {
  const player = runtime.players.find((p) => p.id === id);
  if (!player || player.id === runtime.shownId) return;
  const asked = ++runtime.session;
  const link = await linkOf(player);
  if (asked !== runtime.session) return;
  const current = runtime.players.find((p) => p.id === id);
  if (!current) return;
  pick(current, link);
  await check();
}

/** Says whose the shown file is, replacing the one they had before. */
export function namePlayer(name: string) {
  const player = getShown();
  if (!player) return;
  const before = findPlayer(runtime.players, name);
  const nextName = before?.name ?? name;
  const updated: Player = {
    ...player,
    name: nextName,
    text: withCharacter(player.text, nextName),
  };
  if (before && before.id !== player.id) {
    runtime.players = runtime.players
      .filter((other) => other.id !== before.id)
      .map((other) => (other.id === updated.id ? updated : other));
    void forgetPlayer(before);
  } else {
    runtime.players = runtime.players.map((other) =>
      other.id === updated.id ? updated : other,
    );
  }
  void savePlayer(updated);
  addToHistory(updated);
  show(updated, useLinkedFile.getState().link);
}

/** Reopens the files from the last visit and starts following the one shown. */
export async function startLinkedFile() {
  if (runtime.loading) return;
  setInterval(() => {
    void check();
    reprice();
  }, pollMs);
  document.addEventListener("visibilitychange", () => void check());
  const id = runtime.session;
  // Without a copy, it asks for the file.
  runtime.loading = loadStoredFiles()
    .then(({ players, folders }) => {
      runtime.players = players;
      runtime.folders = folders;
      players.forEach(addToHistory);
    })
    .catch(() => {});
  await runtime.loading;
  if (id !== runtime.session) return;
  const player = latestPlayer();
  if (!player) return update({ status: "closed" });
  update({ status: "reopening" });
  try {
    const link = await linkOf(player);
    if (id !== runtime.session) return;
    show(player, link);
  } catch {
    if (id === runtime.session) update({ status: "closed" });
    return;
  }
  await check();
}

/** Opens every export found in a folder. */
async function openFound(chosen: Chosen[], again?: boolean) {
  if (chosen.length) await open(chosen, again);
  else update({ problem: "There are no exports in that folder." });
}

/**
 * Asks for a folder and links the exports in it. Only for browsers that can.
 * `again` is to go on following the one shown.
 */
export async function chooseFolder(again?: boolean) {
  let chosen: Chosen[];
  try {
    const folder = await window.showDirectoryPicker!({ id: "osrskit" });
    chosen = await linkedExports(folder);
    if (chosen.length) await keepFolder(folder);
  } catch (error) {
    const problem = pickerProblem(error);
    if (problem) update({ problem });
    return;
  }
  await openFound(chosen, again);
}

/** Opens a folder from an input, in browsers that cannot link it. */
export const openFolder = async (files: File[], again?: boolean) =>
  openFound(await pickedExports(files), again);

/** Opens files from an input, on phones. */
export const openFiles = (files: File[]) =>
  open(files.map((file) => ({ file })));

/**
 * Opens dropped files, or the exports in dropped folders, and follows them if
 * the browser can. Backups are left out. Returns whether there were any.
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
        try {
          if (!linked)
            return await droppedExports(entry as FileSystemDirectoryEntry);
          const folder = linked as FileSystemHandle as FolderHandle;
          const found = await linkedExports(folder);
          if (found.length) await keepFolder(folder);
          return found;
        } catch {
          return [];
        }
      if (!file) return [];
      const { isBackup } = await import("../loot/loot-backup");
      const { isHistory } = await import("../history/history-backup");
      if ((await isBackup(file)) || (await isHistory(file))) return [];
      return [{ file, handle: linked }];
    }),
  );
  const chosen = dropped.flat();
  if (chosen.length) void open(chosen);
  return chosen.length > 0;
}

/** Says why a dropped folder without exports or loot was not opened. */
export const rejectFolder = () =>
  update({
    problem: "There are no exports or loot in that folder.",
  });

/**
 * Looks through the chosen folders again, for new characters and exports too,
 * and goes on following the files. Has to be asked for by a click.
 */
export async function refresh() {
  const player = getShown();
  const found: Chosen[] = [];
  for (const folder of runtime.folders)
    if (await allowed(folder))
      found.push(...(await linkedExports(folder).catch(() => [])));
  // One that was dropped is not in any of them.
  if (player?.handle && (await linkOf(player)) === "paused")
    await allowed(player.handle);
  const current = getShown();
  if (found.length) await open(found, false, true);
  else if (player && current && current.id === player.id)
    show(current, await linkOf(current));
  await check();
}

/** Closes what is only here from the account, but for these characters. */
export const closeOnline = (saved: string[] = []) =>
  closeOnlineAccounts(saved, showPlayer);

/** Closes every file and deletes this browser's copies of them. Keeps history. */
export async function clearFiles() {
  const id = ++runtime.session;
  runtime.shownId = undefined;
  runtime.players = [];
  runtime.folders = [];
  void releaseFiles();
  // First, so that the page only looks closed once nothing is kept.
  await clearDatabase();
  if (id !== runtime.session) return;
  update(closed);
}
