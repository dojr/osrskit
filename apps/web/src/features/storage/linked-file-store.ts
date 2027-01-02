import { create } from "zustand";
import { reportBrowserError } from "../../monitoring/report.browser";
import { readSnapshot, type Snapshot } from "./data";
import { formatTimestamp } from "./export-file";
import { holdFiles } from "./kept-files";
import { saveFolders, savePlayer, type Player } from "./linked-file-db";
import {
  followed,
  onlyOnline,
  type FileHandle,
  type FolderHandle,
  type LinkState,
} from "./linked-file-io";
import { characterOf, playerLabels, withCharacter } from "./players";
import { getKnownLookups, getLookups } from "../../shared/prices";

export type ListedPlayer = {
  id: string;
  label: string;
  name?: string;
  nameless?: boolean;
  /** Set when it is only here because it is saved to the account. */
  online: boolean;
  saved: string;
};

export type LinkedFile = {
  /**
   * The first render, on the server too, does not know of a file yet. It is
   * `reopening` while one from the last visit is read.
   */
  status: "starting" | "reopening" | "closed" | "opening" | "open";
  data?: Snapshot;
  /** Everyone whose file is open. */
  players: ListedPlayer[];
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
  link: LinkState;
  /**
   * Whether the browser can be asked for the files again, without choosing them.
   * Firefox cannot, and has nothing more to give than what is followed.
   */
  canRefresh: boolean;
  /** Why the last file could not be shown. */
  problem?: string;
};

// How long the server waits before trying an unavailable price list again.
const repriceMs = 60_000;

export const starting: LinkedFile = {
  status: "starting",
  players: [],
  link: "once",
  canRefresh: false,
};

export const closed: LinkedFile = {
  ...starting,
  status: "closed",
  data: undefined,
  player: undefined,
  problem: undefined,
};

export const useLinkedFile = create<LinkedFile>()(() => starting);

export const update = (changes: Partial<LinkedFile>) =>
  useLinkedFile.setState(changes);

/** Tells when anything here changes. */
export function subscribe(listener: () => void) {
  return useLinkedFile.subscribe(() => listener());
}

export const dismissProblem = () => update({ problem: undefined });

/**
 * Internal runtime state kept in one place rather than scattered globals.
 * Kept outside `useLinkedFile` so polling bookkeeping does not trigger React
 * re-renders or account sync subscribers.
 */
type RuntimeState = {
  players: Player[];
  /** The chosen folders, to look through again. Only where they can be linked. */
  folders: FolderHandle[];
  shownId: string | undefined;
  nextPricing: number;
  misses: number;
  checking: boolean;
  /** Goes up when others are opened, shown or closed, so slower reads stop. */
  session: number;
  loading: Promise<void> | undefined;
};

export const runtime: RuntimeState = {
  players: [],
  folders: [],
  shownId: undefined,
  nextPricing: 0,
  misses: 0,
  checking: false,
  session: 0,
  loading: undefined,
};

export const getShown = () =>
  runtime.shownId === undefined
    ? undefined
    : runtime.players.find((p) => p.id === runtime.shownId);

export const latestPlayer = () =>
  runtime.players.toSorted((a, b) => (b.shown ?? 0) - (a.shown ?? 0)).at(0);

export const listed = (): ListedPlayer[] =>
  playerLabels(runtime.players).map(({ player, label }) => ({
    id: player.id,
    label,
    name: player.name,
    nameless: player.nameless,
    online: onlyOnline(player),
    saved: formatTimestamp(new Date(player.modified).toISOString()),
  }));

/** What the page shows, as it was read, to share a copy of it. */
export const openExport = () => {
  const shown = getShown();
  return shown && { text: shown.text, modified: shown.modified };
};

/** Remembers a folder, unless it already is. */
export async function keepFolder(folder: FolderHandle) {
  for (const other of runtime.folders)
    if (await other.isSameEntry(folder)) return;
  runtime.folders = [...runtime.folders, folder];
  await saveFolders(runtime.folders);
}

/** Shows a player's file as it was last read. */
export function show(player: Player, link: LinkState) {
  const data = readSnapshot(player.text, player.modified, getKnownLookups());
  runtime.shownId = player.id;
  runtime.misses = 0;
  runtime.nextPricing = Date.now() + repriceMs;
  update({
    status: "open",
    data,
    players: listed(),
    player: player.id,
    problem: undefined,
    link,
    canRefresh: runtime.folders.length > 0 || player.handle !== undefined,
  });
  void price();
}

/** Shows a player who was not shown before, and comes back to them later. */
export function pick(player: Player, link: LinkState) {
  const updated: Player = { ...player, shown: Date.now() };
  runtime.players = runtime.players.map((p) =>
    p.id === updated.id ? updated : p,
  );
  void savePlayer(updated);
  show(updated, link);
}

/** Fills in the latest prices once they arrive, as the items need not wait. */
async function price() {
  const { data } = useLinkedFile.getState();
  const prices = await getLookups();
  const shown = getShown();
  // Another file may be shown by now, or this one closed.
  if (
    !shown ||
    data !== useLinkedFile.getState().data ||
    prices === data?.prices
  )
    return;
  update({ data: readSnapshot(shown.text, shown.modified, prices) });
}

/** Tries again each minute while the prices are unavailable. */
export function reprice() {
  if (
    useLinkedFile.getState().data?.prices?.complete !== false ||
    document.hidden
  )
    return;
  if (Date.now() < runtime.nextPricing) return;
  runtime.nextPricing = Date.now() + repriceMs;
  void price();
}

/**
 * Records what was read in its character's history. Not for those only here from
 * the account, as logging out is meant to remove them from this browser.
 */
export function addToHistory(player: Player) {
  if (onlyOnline(player)) return;
  // Apart from the rest, so that pages load without it.
  void import("../history/history-state")
    .then(({ recordHistory }) => recordHistory(player))
    .catch((error) => {
      console.error(error);
      reportBrowserError(error, { surface: "handled", operation: "history" });
    });
}

/** Saves what was read for its player, who may be new. */
export function keep(
  read: Pick<
    Player,
    | "text"
    | "modified"
    | "handle"
    | "file"
    | "final"
    | "seen"
    | "nameless"
    | "online"
  >,
  owner?: Player,
): Player {
  const character = characterOf(read.text);
  const name = character ?? owner?.name;
  const next = {
    ...read,
    name,
    // Unless it was read from the account this time too.
    online: read.online,
    // The name may be from its folder instead.
    nameless: read.nameless ?? !character,
    text: withCharacter(read.text, name),
  };
  const held = owner?.file;
  const player: Player = owner
    ? { ...owner, ...next }
    : { ...next, id: crypto.randomUUID() };
  runtime.players = owner
    ? runtime.players.map((p) => (p.id === owner.id ? player : p))
    : [...runtime.players, player];
  if (player.file && player.file !== held)
    void holdFiles({ [player.id]: player.file });
  void savePlayer(player);
  addToHistory(player);
  return player;
}

/** Notes which version was read for everyone who follows the same file. */
export function markSeen(source: FileHandle | File, seen: string) {
  runtime.players = runtime.players.map((player) => {
    if (followed(player) !== source) return player;
    const updated = { ...player, seen };
    void savePlayer(updated);
    return updated;
  });
}

/** Everyone who follows this file, who then share this handle to it. */
export async function shareHandle(handle: FileHandle): Promise<Player[]> {
  const matchingIds = new Set<string>();
  for (const player of runtime.players) {
    if (await player.handle?.isSameEntry(handle)) matchingIds.add(player.id);
  }
  if (!matchingIds.size) return [];
  const sharing: Player[] = [];
  runtime.players = runtime.players.map((player) => {
    if (!matchingIds.has(player.id)) return player;
    const updated = { ...player, handle };
    sharing.push(updated);
    return updated;
  });
  return sharing;
}
