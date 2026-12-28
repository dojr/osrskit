import { isBackup } from "./loot-backup.ts";

/** A dropped or chosen file, with its path from the folder it came in. */
export type LootFile = { path: string; file: File };

/** The folders in .runelite that hold loot. Its others are never opened. */
const lootFolders = ["loots", "profiles2"];

function isLoot(path: string) {
  const folders = path.split("/").filter(Boolean);
  const name = folders.pop() ?? "";
  // A profile dropped on its own may have been renamed. In a folder, only this
  // one has loot in it.
  if (name.endsWith(".properties"))
    return !folders.length || name.startsWith("$rsprofile");
  // A backup, checked when it is read. Folders can have any others in them.
  if (/\.json$/i.test(name)) return !folders.length;
  // RuneLite keeps its own logs in .runelite/logs.
  return name.endsWith(".log") && !folders.includes("logs");
}

const readEntries = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) =>
    reader.readEntries(resolve, reject),
  );
const readFile = (entry: FileSystemFileEntry) =>
  new Promise<File>((resolve, reject) => entry.file(resolve, reject));

/** What is right in a folder. */
export async function childEntries(folder: FileSystemDirectoryEntry) {
  const reader = folder.createReader();
  const entries: FileSystemEntry[] = [];
  // Folders are read in batches, until an empty one.
  for (let batch; (batch = await readEntries(reader)).length;)
    entries.push(...batch);
  return entries;
}

async function walk(entry: FileSystemEntry): Promise<LootFile[]> {
  if (entry.isFile)
    return isLoot(entry.fullPath)
      ? [
          {
            path: entry.fullPath,
            file: await readFile(entry as FileSystemFileEntry),
          },
        ]
      : [];
  let entries = await childEntries(entry as FileSystemDirectoryEntry);
  if (entries.some((child) => lootFolders.includes(child.name)))
    entries = entries.filter((child) => lootFolders.includes(child.name));
  return (await Promise.all(entries.map(walk))).flat();
}

/** Finds the loot in dropped files and folders, leaving out other JSON files. */
export async function findLoot(entries: FileSystemEntry[]) {
  const found = (await Promise.all(entries.map(walk))).flat();
  const wanted = await Promise.all(
    found.map(({ path, file }) => !/\.json$/i.test(path) || isBackup(file)),
  );
  return found.filter((_, i) => wanted[i]);
}

/** Finds the loot in files or a folder picked with a file input. */
export const chosenFiles = (files: FileList): LootFile[] =>
  [...files]
    .map((file) => ({ path: file.webkitRelativePath || file.name, file }))
    .filter(({ path }) => isLoot(path));
