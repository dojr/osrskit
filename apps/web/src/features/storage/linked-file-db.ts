import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { parseExport } from "./export-file";
import { heldFiles } from "./kept-files";
import {
  rereadsFiles,
  type FileHandle,
  type FolderHandle,
} from "./linked-file-io";
import type { Owned } from "./players";

/** A character's file as last read, which reopens it after a reload. */
export type Saved = {
  text: string;
  modified: number;
  handle?: FileHandle;
  /** Set for a file that never changes, as each export makes a new one. */
  final?: boolean;
  nameless?: boolean;
  /** Set when this is what was saved to the visitor's account. */
  online?: boolean;
  /** Which version of the linked file was read last. */
  seen?: string;
  /** When this character was last picked, to come back to the latest one. */
  shown?: number;
};

/**
 * The plugin has a file for each character. It used to save them all to the same
 * one, so several players can follow one file, and each keeps their last export.
 */
export type Player = Saved &
  Owned & {
    /** Its key in the database. */
    id: string;
    /** What Firefox follows. A saved one would be a copy that never updates. */
    file?: File;
  };

interface FilesDB extends DBSchema {
  files: {
    key: string;
    value: Saved | FolderHandle[];
  };
}

/** Where the folders are kept, beside the players. */
const foldersKey = "folders";

let database: Promise<IDBPDatabase<FilesDB>> | undefined;

/** Opens this browser's copy, which only it can read. */
function openDatabase() {
  return (database ??= openDB<FilesDB>("osrskit", 1, {
    upgrade(db) {
      db.createObjectStore("files");
    },
  }).catch((error) => {
    // Try again next time.
    database = undefined;
    throw error;
  }));
}

// Without a copy, the file only has to be opened again after a reload.
export function savePlayer({ id, name: _name, file, ...saved }: Player) {
  // Firefox's versions are the whole text, for a file that is not kept. Only
  // needed to tell that the file is older than what the account has.
  const copy = file && !saved.online ? { ...saved, seen: undefined } : saved;
  return openDatabase()
    .then((db) => db.put("files", copy, id))
    .catch(() => {});
}

export const forgetPlayer = ({ id }: Pick<Player, "id">) =>
  openDatabase()
    .then((db) => db.delete("files", id))
    .catch(() => {});

export const saveFolders = (folders: readonly FolderHandle[]) =>
  openDatabase()
    .then((db) => db.put("files", [...folders], foldersKey))
    .catch(() => {});

export const clearDatabase = () =>
  openDatabase()
    .then((db) => db.clear("files"))
    .catch(() => {});

/** Reads everyone's files and saved folders from the last visit. */
export async function loadStoredFiles(): Promise<{
  players: Player[];
  folders: FolderHandle[];
}> {
  const tx = (await openDatabase()).transaction("files", "readonly");
  // Both in the order of their keys.
  const [keys, files] = await Promise.all([
    tx.store.getAllKeys(),
    tx.store.getAll(),
    tx.done,
  ]);
  const held = files.length && rereadsFiles() ? await heldFiles() : {};
  const loadedPlayers: Player[] = [];
  let loadedFolders: FolderHandle[] = [];

  for (const [i, saved] of files.entries())
    try {
      if (Array.isArray(saved)) {
        loadedFolders = saved;
        continue;
      }
      // Throws if it is from a version that is no longer read.
      const { character: name } = parseExport(saved.text);
      const player: Player = {
        ...saved,
        id: String(keys[i]),
        file: held[String(keys[i])],
        name,
        nameless: saved.nameless ?? !name,
      };
      if (player.handle) {
        for (let j = 0; j < loadedPlayers.length; j++) {
          const existing = loadedPlayers[j];
          if (await existing.handle?.isSameEntry(player.handle)) {
            loadedPlayers[j] = { ...existing, handle: player.handle };
          }
        }
      }
      loadedPlayers.push(player);
    } catch {
      // Not usable, so this one has to be opened again.
    }

  return { players: loadedPlayers, folders: loadedFolders };
}
