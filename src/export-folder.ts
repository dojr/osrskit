import { childEntries } from "./loot-files";

/** A chosen file, and a handle to follow it with if the browser gives one. */
export type Chosen = { file: File; handle?: FileSystemFileHandle };

const exportName = "storage.json";

/** The export right in this folder, if there is one. */
async function linked(folder: FileSystemDirectoryHandle): Promise<Chosen[]> {
  try {
    const handle = await folder.getFileHandle(exportName);
    return [{ file: await handle.getFile(), handle }];
  } catch {
    return [];
  }
}
const unlinked = (folder: FileSystemDirectoryEntry) =>
  new Promise<Chosen[]>((resolve) =>
    folder.getFile(
      exportName,
      {},
      (entry) =>
        (entry as FileSystemFileEntry).file(
          (file) => resolve([{ file }]),
          () => resolve([]),
        ),
      () => resolve([]),
    ),
  );

/**
 * Finds the exports in the plugin's folder, which has a folder for each
 * character, or in one character's. Looks no deeper, as any folder can be
 * dropped. The handle is for browsers that can link files.
 */
export async function findExports(
  entry: FileSystemDirectoryEntry,
  handle?: FileSystemDirectoryHandle,
) {
  const found: Promise<Chosen[]>[] = [];
  if (handle) {
    found.push(linked(handle));
    for await (const child of handle.values())
      if (child.kind === "directory")
        found.push(linked(child as FileSystemDirectoryHandle));
  } else {
    found.push(unlinked(entry));
    for (const child of await childEntries(entry))
      if (child.isDirectory)
        found.push(unlinked(child as FileSystemDirectoryEntry));
  }
  return (await Promise.all(found)).flat();
}
