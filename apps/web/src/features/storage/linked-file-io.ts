// Chromium's file linking, which TypeScript's DOM types leave out. Firefox
// follows the chosen file itself instead, and other browsers open it once.
type Permission = (options: { mode: "read" }) => Promise<PermissionState>;
type Permissions = {
  queryPermission: Permission;
  requestPermission: Permission;
};
export type FileHandle = FileSystemFileHandle & Permissions;
export type FolderHandle = FileSystemDirectoryHandle & Permissions;

declare global {
  interface Window {
    showDirectoryPicker?: (options: { id: string }) => Promise<FolderHandle>;
  }
  interface DataTransferItem {
    getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
  }
}

export type LinkState = "once" | "live" | "paused" | "lost";

export type Change = { text: string; modified: number; version: string };

/** Shown after a link is refused, when the ordinary picker is next. */
export const chooseAgain =
  "This browser won't let the page follow files. Choose again to open it without live updates.";

/** RuneLite is on a computer, so neither it nor its folders are on these. */
export const onPhone = () => /Android|iPhone|iPad/.test(navigator.userAgent);

// Browsers built into other apps can have file linking but refuse every link,
// which only shows once a file is picked. Kept for this version of the browser,
// as a later one may allow it.
const refusedKey = "osrskit:links-refused";
let refused: boolean | undefined;

function linksRefused() {
  try {
    refused ??= localStorage.getItem(refusedKey) === navigator.userAgent;
  } catch {
    refused = false;
  }
  return refused;
}

export function setRefused(next: boolean) {
  if (next === linksRefused()) return;
  refused = next;
  try {
    if (next) localStorage.setItem(refusedKey, navigator.userAgent);
    else localStorage.removeItem(refusedKey);
  } catch {
    // It is found out again after a reload.
  }
}

/** Whether this browser can link files, and remember them after a reload. */
export const canLink = () =>
  window.showDirectoryPicker !== undefined && !linksRefused();

// Firefox reads what is in a chosen file now, not when it was chosen. Others
// refuse to read a file that has changed, and nothing tells which is which.
export const rereadsFiles = () =>
  /^(?!.*Android).*Firefox\//.test(navigator.userAgent);

/** Whether this browser can follow a file. Only call this once started. */
export const canFollow = () => canLink() || rereadsFiles();

export const version = (file: File) => file.lastModified + "/" + file.size;

export const followed = ({
  handle,
  file,
}: {
  handle?: FileHandle;
  file?: File;
}) => handle ?? file;

/** Whether a player is only here because they are saved to the account. */
export const onlyOnline = (player: {
  online?: boolean;
  handle?: FileHandle;
  file?: File;
}) => player.online === true && !followed(player);

/** Reads what is followed, unless it is still the version that was seen. */
export async function readChange(
  source: FileHandle | File,
  seen?: string,
): Promise<Change | undefined> {
  if (source instanceof File) {
    // Its date and size never change, so only the text tells. It is checked
    // often enough for the time of a change to be now.
    const text = await source.text();
    if (text === seen) return undefined;
    return { text, modified: Date.now(), version: text };
  }
  const file = await source.getFile();
  if (version(file) === seen) return undefined;
  return {
    text: await file.text(),
    modified: file.lastModified,
    version: version(file),
  };
}

/** Asks to read something again, which the browser may ask the visitor. */
export const allowed = async (handle?: FileHandle | FolderHandle) =>
  (await handle?.requestPermission({ mode: "read" }).catch(() => undefined)) ===
  "granted";

/** Whether a player's file can be followed right now. */
export async function linkOf(player: {
  file?: File;
  handle?: FileHandle;
  final?: boolean;
  online?: boolean;
}): Promise<LinkState> {
  if (player.file) return "live";
  if (onlyOnline(player)) return "once";
  const answer = await player.handle
    ?.queryPermission({ mode: "read" })
    .catch(() => undefined);
  if (answer === "granted") return "live";
  // Asking to resume does nothing once it is denied.
  if (answer === "prompt") return "paused";
  return rereadsFiles() && !player.final ? "paused" : "once";
}

/** Says why the browser's picker gave nothing, unless it was just closed. */
export function pickerProblem(error: unknown): string | undefined {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    setRefused(true);
    return chooseAgain;
  }
  if (name !== "AbortError") return "The browser couldn't open that.";
  return undefined;
}
