import { isCsvExport } from "./dwms-format.ts";
import { childEntries } from "../../shared/dir-entries.ts";

/** A chosen file, and a handle to follow it with if the browser gives one. */
export type Chosen = {
  file: File;
  handle?: FileSystemFileHandle;
  /** Whose it is, going by the folder it was in. */
  character?: string;
};

/** What is right in a folder, of the files that can be exports. */
type Folder<T> = { name: string; files: Chosen[]; folders: T[] };

const exportName = "storage.json";
/** Has a folder with CSVs for each character, which do not say whose they are. */
const dwmsFolder = "dude-wheres-my-stuff";
const canBeExport = (name: string) =>
  name === exportName || /\.csv$/i.test(name);

/** The export in a folder. Only the newest CSV, as each export makes another. */
async function exportIn({ files }: Folder<unknown>, character?: string) {
  const json = files.find(({ file }) => file.name === exportName);
  if (json) return [json];
  for (const csv of files.toSorted(
    (a, b) => b.file.lastModified - a.file.lastModified,
  ))
    // Others can be about anything, and are not read further.
    if (isCsvExport(await csv.file.slice(0, 200).text()))
      return [{ ...csv, character }];
  return [];
}

/**
 * Finds the exports in a plugin's folder, which has a folder for each character,
 * or in one character's. Looks no deeper, as it can be any folder.
 */
async function findExports<T>(
  root: T,
  list: (folder: T) => Promise<Folder<T>>,
): Promise<Chosen[]> {
  const top = await list(root);
  const found = await Promise.all([
    exportIn(top),
    ...top.folders.map(async (child) => {
      const folder = await list(child).catch(() => undefined);
      if (!folder) return [];
      return exportIn(
        folder,
        top.name === dwmsFolder ? folder.name : undefined,
      );
    }),
  ]);
  return found.flat();
}

/** Finds the exports in a folder that the browser can link. */
export const linkedExports = (root: FileSystemDirectoryHandle) =>
  findExports(root, async (folder) => {
    const listed: Folder<FileSystemDirectoryHandle> = {
      name: folder.name,
      files: [],
      folders: [],
    };
    for await (const child of folder.values())
      if (child.kind === "directory")
        listed.folders.push(child as FileSystemDirectoryHandle);
      else if (canBeExport(child.name)) {
        const handle = child as FileSystemFileHandle;
        listed.files.push({ file: await handle.getFile(), handle });
      }
    return listed;
  });

/** Finds the exports in a dropped folder. */
export const droppedExports = (root: FileSystemDirectoryEntry) =>
  findExports(root, async (folder) => {
    const children = await childEntries(folder);
    const files = children.filter(
      (child) => child.isFile && canBeExport(child.name),
    );
    return {
      name: folder.name,
      files: await Promise.all(
        files.map(async (entry) => ({
          file: await new Promise<File>((resolve, reject) =>
            (entry as FileSystemFileEntry).file(resolve, reject),
          ),
        })),
      ),
      folders: children.filter(
        (child) => child.isDirectory,
      ) as FileSystemDirectoryEntry[],
    };
  });

/** Finds the exports in a folder from an input, which lists all it has in it. */
export function pickedExports(files: Iterable<File>) {
  const all = [...files].map((file) => ({
    file,
    path: file.webkitRelativePath.split("/"),
  }));
  const root = all[0]?.path[0] ?? "";
  return findExports([root], async (folder) => ({
    name: folder.at(-1)!,
    files: all.filter(
      ({ file, path }) =>
        path.length === folder.length + 1 &&
        path.at(-2) === folder.at(-1) &&
        canBeExport(file.name),
    ),
    folders:
      folder.length > 1
        ? []
        : [
            ...new Set(
              all
                .filter(({ path }) => path.length > 2)
                .map(({ path }) => path[1]),
            ),
          ].map((name) => [root, name]),
  }));
}
