import {
  isCategory,
  readShots,
  type FoundFile,
  type Shot,
} from "./runelite-screenshots.ts";

const root = "screenshots";

/**
 * Lists the pictures in RuneLite's folder, its screenshots folder or one
 * character's. Goes no deeper than those can be, as it can be any folder.
 */
async function listFolder(top: FileSystemDirectoryHandle) {
  const files: FoundFile[] = [];
  async function walk(
    folder: FileSystemDirectoryHandle,
    path: string[],
    deeper: number,
  ) {
    const inside: Promise<void>[] = [];
    for await (const child of folder.values())
      if (child.kind === "file") {
        if (child.name.endsWith(".png"))
          files.push({
            path: [...path, child.name],
            read: () => (child as FileSystemFileHandle).getFile(),
          });
      } else if (deeper > 1 || (deeper && isCategory(child.name)))
        inside.push(
          walk(
            child as FileSystemDirectoryHandle,
            [...path, child.name],
            deeper - 1,
          ),
        );
    await Promise.all(inside);
  }
  // The others in RuneLite's folder are never opened.
  const shots =
    top.name === root
      ? top
      : await top.getDirectoryHandle(root).catch(() => top);
  await walk(shots, [shots.name], 2);
  return files;
}

/** The screenshots in a folder from the picker, or in all that an input lists. */
export async function folderShots(
  chosen: FileSystemDirectoryHandle | File[],
): Promise<Shot[]> {
  return readShots(
    Array.isArray(chosen)
      ? chosen.map((file) => ({
          path: file.webkitRelativePath.split("/"),
          read: async () => file,
        }))
      : await listFolder(chosen),
  );
}
