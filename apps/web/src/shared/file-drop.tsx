import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  dropFiles,
  rejectFolder,
  startLinkedFile,
} from "../features/storage/linked-file";

const hasFiles = (event: DragEvent) =>
  event.dataTransfer?.types.includes("Files");
const mayBeLoot = (entry: FileSystemEntry) =>
  entry.isDirectory || /\.(log|properties)$/.test(entry.name);

/**
 * Opens exports and adds loot and backups, whichever were dropped. Returns the
 * page that shows them. Other files are explained on the page they are for.
 */
async function openDrop(transfer: DataTransfer, page: string) {
  const onLoot = page === "/loot";
  // Everything is asked for before anything is awaited, as the list is only
  // there during the event.
  const dropped = [...transfer.items].flatMap((item) => {
    const entry = item.webkitGetAsEntry();
    return entry ? { item, entry } : [];
  });
  const files = dropped.filter(
    ({ entry }) => entry.isFile && /\.(json|csv)$/i.test(entry.name),
  );
  if (!files.length && !onLoot)
    files.push(...dropped.filter(({ entry }) => !mayBeLoot(entry)));
  // Folders can have either in them.
  const folders = dropped.filter(({ entry }) => entry.isDirectory);
  const opening = dropFiles([...files, ...folders].map(({ item }) => item));
  // Backups are JSON files too, which each of these tells apart.
  const entries = dropped.map(({ entry }) => entry);
  const looking = import("../features/loot/loot-files").then(({ findLoot }) =>
    findLoot(entries),
  );
  const candidates = files.map(({ item }) => item.getAsFile());
  const finding = import("../features/history/history-state")
    .then(async ({ addHistory, findBackups }) => {
      const backups = await findBackups(candidates);
      if (backups.length) void addHistory(backups);
      return backups.length > 0;
    })
    .catch((error) => {
      console.error(error);
      return false;
    });
  const opened = await opening;
  const restored = await finding;
  if (onLoot && !opened && !restored) {
    const { addLoot } = await import("../features/loot/loot-state");
    void addLoot(looking);
    return page;
  }
  const loot = await looking.catch(() => []);
  if (loot.length) {
    const { addLoot } = await import("../features/loot/loot-state");
    void addLoot(loot);
    return "/loot";
  }
  if (restored) return "/history";
  if (!opened) rejectFolder();
  return page === "/ships" || page === "/tidy" || page === "/history"
    ? page
    : "/storage-log";
}

/** Lets an export, loot or a backup be dropped anywhere, on every page. */
export function FileDrop() {
  const [over, setOver] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    void startLinkedFile();
    const events = new AbortController();
    const listen = (
      type: "dragover" | "dragleave" | "drop",
      listener: (event: DragEvent) => void,
    ) => addEventListener(type, listener, { signal: events.signal });
    listen("dragover", (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = "copy";
      setOver(true);
    });
    listen("dragleave", (event) => {
      // Only when leaving the window, not when moving between elements.
      if (!event.relatedTarget) setOver(false);
    });
    listen("drop", (event) => {
      setOver(false);
      if (!hasFiles(event)) return;
      event.preventDefault();
      const page = location.pathname;
      const shared = new URLSearchParams(location.search).has("share");
      void openDrop(event.dataTransfer!, page).then((to) => {
        // Unless another page was opened while looking through a folder.
        if (page !== location.pathname) return;
        // Someone's shared export makes way for what was dropped.
        if (to !== page || shared) return navigate({ to });
      });
    });
    return () => events.abort();
  }, [navigate]);
  return (
    over && (
      <div className="file-drop">
        <div className="alert pile">
          {location.pathname === "/loot"
            ? "Drop to add your loot"
            : "Drop your storage exports or loot"}
        </div>
      </div>
    )
  );
}
