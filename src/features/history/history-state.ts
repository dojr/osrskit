import { create } from "zustand";
import { reportBrowserError } from "../../monitoring/report.browser";
import { downloadBackup } from "../../shared/download";
import { getKnownLookups, getLookups } from "../../shared/prices";
import { localDay } from "../../shared/time";
import { readSnapshot } from "../storage/data";
import { nameKey } from "../storage/players";
import {
  addSeen,
  exportTime,
  pricesFit,
  replaces,
  sumDay,
  takePlaces,
  type Day,
  type Place,
  type Seen,
} from "./history";
import {
  isHistory,
  pack,
  readHistory,
  unpack,
  writeHistory,
} from "./history-backup";
import {
  backUpHistory,
  deleteHistory,
  loadDay,
  loadDays,
  loadPlaces,
  saveDays,
} from "./history-store";

// Apart from the History page, as exports are recorded on every page.
type HistoryState = {
  /** Every character's, oldest first. Undefined until they have been read. */
  days?: Day[];
  /** How the last backup went, or what is wrong. */
  status?: { text: string; busy?: boolean };
};

export const useHistory = create<HistoryState>()(() => ({}));
const update = (changes: Partial<HistoryState>) => useHistory.setState(changes);

export function reportHistoryError(error: unknown) {
  console.error(error);
  reportBrowserError(error, { surface: "handled", operation: "history" });
}

function failed(error: unknown) {
  reportHistoryError(error);
  update({
    days: useHistory.getState().days ?? [],
    status: { text: "This browser couldn't open or save your history." },
  });
}

/** Records one export at a time, so that a page with many stays quick. */
let queue: Promise<unknown> = Promise.resolve();

const reload = async () => update({ days: await loadDays() });
/**
 * Reads the saved days, which another tab may have added to. Waits for exports
 * that are being recorded, so that the page does not say there are none.
 */
export const openHistory = () => queue.then(reload).catch(failed);
/** Reads the saved days, unless this page has them already. */
export const ensureHistory = () =>
  useHistory.getState().days ? undefined : openHistory();
export const dismissStatus = () => update({ status: undefined });

// ---------- Recording ----------

type Export = { name: string; text: string; modified: number };

/** Exports of days without a total yet, by character and day. */
const unpriced = new Map<string, Export>();

/** Keeps what is in an open export as its day's, once it is known whose it is. */
export function recordHistory({
  name,
  text,
  modified,
}: Omit<Export, "name"> & { name?: string }) {
  if (name)
    queue = queue.then(() => record({ name, text, modified })).catch(failed);
}

async function record(file: Export) {
  const { name, text, modified } = file;
  const time = exportTime(text, modified);
  const now = Date.now();
  const day = localDay(time);
  const priceable = pricesFit(time, now);
  const prices = priceable ? getKnownLookups() : undefined;
  const priced = prices && now;
  const saved = await loadDay(name, day);
  if (!saved || replaces({ time, priced }, saved)) {
    const places = takePlaces(readSnapshot(text, modified, prices));
    const next = sumDay({ character: name, day, time, priced, places });
    await saveDays([{ day: next, packed: await pack(places) }]);
    if (useHistory.getState().days) await reload();
  }
  // Saved without a total first, as the page can be closed before prices arrive.
  if (priceable && !prices && !(saved?.priced && saved.time >= time)) {
    unpriced.set(nameKey(name) + "/" + day, file);
    void price();
  }
}

let pricing = false;
/** Records the days without a total again, once there are prices. */
async function price() {
  if (pricing) return;
  pricing = true;
  try {
    while (!(await getLookups()).complete)
      await new Promise((resolve) => setTimeout(resolve, 60_000));
    for (const file of unpriced.values()) recordHistory(file);
    unpriced.clear();
  } catch (error) {
    // The next export that is recorded tries again.
    reportHistoryError(error);
  } finally {
    pricing = false;
  }
}

// ---------- Looking back ----------

/** What was where on a saved day. */
export async function readPlaces({ character, day }: Day): Promise<Place[]> {
  const packed = await loadPlaces(character, day);
  if (!packed) throw Error("No items were saved on " + day);
  return unpack(packed);
}

/** Every item a character had, as it was on the last day it was recorded. */
export async function findSeen(days: Day[]) {
  const seen = new Map<string, Seen>();
  for (const day of days.toReversed())
    addSeen(seen, day.day, await readPlaces(day));
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

// ---------- Backups ----------

/** Downloads every character's history as one file. */
export async function downloadHistory() {
  try {
    downloadBackup("osrskit-history", writeHistory(await backUpHistory()));
  } catch (error) {
    failed(error);
  }
}

/** Which files are backups of history. */
export async function findBackups(files: (File | null)[]) {
  const checked = await Promise.all(
    files.map(async (file) => (file && (await isHistory(file)) ? [file] : [])),
  );
  return checked.flat();
}

const plural = (n: number, one: string) =>
  n.toLocaleString("en-US") + " " + one + (n === 1 ? "" : "s");

/** Adds backups to the saved history. Adding one again changes nothing. */
export async function addHistory(files: File[]) {
  update({ status: { text: "Reading your backup…", busy: true } });
  try {
    const parts: string[] = [];
    for (const file of files) {
      const backup = await readHistory(await file.text());
      if (!backup) {
        parts.push(
          file.name +
            " isn't a history backup this page can read. Nothing was added from it.",
        );
        continue;
      }
      const added = await saveDays(backup.days);
      parts.push(
        added
          ? "Added " + plural(added, "day") + " from your backup."
          : "Nothing new in that backup.",
      );
      if (backup.skipped)
        parts.push("Skipped " + plural(backup.skipped, "unreadable day") + ".");
    }
    update({ days: await loadDays(), status: { text: parts.join(" ") } });
  } catch (error) {
    failed(error);
  }
}

/** Deletes a character's history from this browser. */
export const forgetHistory = (character: string) =>
  deleteHistory(character)
    .then(loadDays)
    .then((days) => update({ days, status: undefined }), failed);
