const readEntries = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) =>
    reader.readEntries(resolve, reject),
  );

/** What is right in a folder. */
export async function childEntries(folder: FileSystemDirectoryEntry) {
  const reader = folder.createReader();
  const entries: FileSystemEntry[] = [];
  // Folders are read in batches, until an empty one.
  for (let batch; (batch = await readEntries(reader)).length;)
    entries.push(...batch);
  return entries;
}
