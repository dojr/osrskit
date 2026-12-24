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
  // RuneLite keeps its own logs in .runelite/logs.
  return name.endsWith(".log") && !folders.includes("logs");
}

const readEntries = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) =>
    reader.readEntries(resolve, reject),
  );
const readFile = (entry: FileSystemFileEntry) =>
  new Promise<File>((resolve, reject) => entry.file(resolve, reject));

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
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  let entries: FileSystemEntry[] = [];
  // Folders are read in batches, until an empty one.
  for (let batch; (batch = await readEntries(reader)).length;)
    entries.push(...batch);
  if (entries.some((child) => lootFolders.includes(child.name)))
    entries = entries.filter((child) => lootFolders.includes(child.name));
  return (await Promise.all(entries.map(walk))).flat();
}

/** Finds the loot in dropped files and folders. */
export async function droppedFiles(transfer: DataTransfer) {
  // The list is only there during the drop event, so it is read before waiting.
  const entries = [...transfer.items].flatMap(
    (item) => item.webkitGetAsEntry() ?? [],
  );
  return (await Promise.all(entries.map(walk))).flat();
}

/** Finds the loot in files or a folder picked with a file input. */
export const chosenFiles = (files: FileList): LootFile[] =>
  [...files]
    .map((file) => ({ path: file.webkitRelativePath || file.name, file }))
    .filter(({ path }) => isLoot(path));
