import { useSyncExternalStore } from "react";
import { writeBackup } from "./loot-backup";
import type { LootFile } from "./loot-files";
import {
  backUpLoot,
  clearLoot,
  importLoot,
  loadLoot,
  nameCharacter,
  type ImportResult,
  type Loot,
} from "./loot-store";

// Apart from the Loot page, as loot can be dropped on the others too.
type LootState = {
  /** Undefined until this browser's loot has been read. */
  loot?: Loot;
  /** How the last files went, or are going. */
  status?: { text: string; busy?: boolean };
};

const starting: LootState = {};
let current = starting;
const listeners = new Set<() => void>();
function update(changes: LootState) {
  current = { ...current, ...changes };
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const useLoot = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => starting,
  );

const number = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string) =>
  number(n) + " " + one + (n === 1 ? "" : "s");
function resultText(result: ImportResult) {
  const { kills, logs, backups, tracked, skipped, invalid, unknown } = result;
  const from = [
    logs && plural(logs, "Loot Logger file"),
    backups && plural(backups, "backup"),
  ].filter(Boolean);
  const added = [
    from.length && plural(kills, "new kill") + " from " + from.join(" and "),
    tracked && "Loot Tracker totals for " + plural(tracked, "source"),
  ].filter(Boolean);
  const parts = added.map((what) => "Added " + what + ".");
  if (!parts.length) parts.push("No loot found.");
  if (invalid)
    parts.push(
      "Skipped " +
        plural(invalid, "JSON file") +
        " this page can't read. It only takes backups downloaded from here.",
    );
  if (unknown)
    parts.push(
      "Skipped " +
        plural(unknown, "file") +
        " outside a character's folder. Drop the whole loots folder instead.",
    );
  if (skipped)
    parts.push("Skipped " + plural(skipped, "unreadable line") + ".");
  return parts.join(" ");
}

function failed(error: unknown) {
  console.error(error);
  update({
    loot: current.loot ?? { sources: [], characters: {}, items: {} },
    status: { text: "This browser could not open or save your loot." },
  });
}

/** Reads the saved loot, which another tab may have added to. */
export const openLoot = () =>
  loadLoot().then((loot) => update({ loot }), failed);

/** Reads the saved loot, unless this page has it already. */
export const ensureLoot = () => (current.loot ? undefined : openLoot());

let busy = false;
/** Runs one import at a time. `find` may still be looking through a drop. */
export async function addLoot(find: Promise<LootFile[]> | LootFile[]) {
  if (busy) return;
  busy = true;
  update({ status: { text: "Looking for loot…", busy: true } });
  try {
    const files = await find;
    const result = await importLoot(files, (read) => {
      // Often enough to follow, without drawing for every small file.
      if (read % 25 === 0)
        update({
          status: {
            text:
              "Reading file " +
              number(read + 1) +
              " of " +
              number(files.length),
            busy: true,
          },
        });
    });
    update({ loot: await loadLoot(), status: { text: resultText(result) } });
  } catch (error) {
    failed(error);
  } finally {
    busy = false;
  }
}

export const saveName = (hash: string, name: string) =>
  nameCharacter(hash, name).then(openLoot, failed);

/** Downloads all saved loot, for every character, as one file. */
export async function downloadLoot() {
  try {
    const url = URL.createObjectURL(
      new Blob([writeBackup(await backUpLoot())], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    // Sweden writes dates as 2026-12-24, in the local time zone.
    link.download =
      "osrskit-loot-" + new Date().toLocaleDateString("sv-SE") + ".json";
    link.click();
    // Some browsers only start reading it after the click.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    failed(error);
  }
}

/** Deletes all loot from this browser. */
export const forgetLoot = () =>
  clearLoot()
    .then(loadLoot)
    .then((loot) => update({ loot, status: undefined }), failed);

export const dismissStatus = () => update({ status: undefined });
