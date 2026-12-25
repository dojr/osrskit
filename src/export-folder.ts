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

// The plugin's folder has a folder for each character. All of these take it or one
// character's, and look no deeper, as it can be any folder.

/** Finds the exports in a folder that the browser can link. */
export async function linkedExports(folder: FileSystemDirectoryHandle) {
  const found = [linked(folder)];
  for await (const child of folder.values())
    if (child.kind === "directory")
      found.push(linked(child as FileSystemDirectoryHandle));
  return (await Promise.all(found)).flat();
}

/** Finds the exports in a dropped folder. */
export async function droppedExports(folder: FileSystemDirectoryEntry) {
  const found = [unlinked(folder)];
  for (const child of await childEntries(folder))
    if (child.isDirectory)
      found.push(unlinked(child as FileSystemDirectoryEntry));
  return (await Promise.all(found)).flat();
}

/** Finds the exports in a folder from an input, which lists all it has in it. */
export const pickedExports = (files: FileList): Chosen[] =>
  [...files]
    .filter((file) => {
      const path = file.webkitRelativePath.split("/");
      return path.length <= 3 && path.at(-1) === exportName;
    })
    .map((file) => ({ file }));
