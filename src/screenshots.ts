import { useEffect, useSyncExternalStore } from "react";
import { createServerFn } from "@tanstack/react-start";
import {
  toScreenshots,
  type Screenshot,
  type ScreenshotCursor,
  type ScreenshotRow,
} from "./screenshot-list";
import {
  listCharacters,
  listScreenshots,
  removeScreenshot,
} from "./screenshots.server";
import { findPlayer } from "./players";
import type { ShotEvent } from "./runelite-screenshots";
import { readAbout } from "./uploads";
import { addUpload } from "./uploads.server";

export type ScreenshotCharacter = { id: string; name: string };

const fetchCharacters = createServerFn({ method: "GET" }).handler(() =>
  listCharacters(),
);
// What the server is sent can be anything, whatever its type says.
const isText = (value: unknown) => typeof value === "string";
const fetchPage = createServerFn({ method: "GET" })
  .validator((data: { character: string; after?: ScreenshotCursor }) => {
    const { character, after } = data ?? {};
    if (
      !isText(character) ||
      (after !== undefined &&
        !(Array.isArray(after) && after.length === 4 && after.every(isText)))
    )
      throw Error("Invalid request");
    return { character, after };
  })
  .handler(({ data }) => listScreenshots(data.character, data.after));
const remove = createServerFn({ method: "POST" })
  .validator((data: { hash: string }) => {
    if (!isText(data?.hash) || !/^[0-9a-f]{64}$/.test(data.hash))
      throw Error("Invalid request");
    return data;
  })
  .handler(({ data }) => removeScreenshot(data.hash));

/** Adds a picture from this computer, as made by `src/upload-shots.ts`. */
export const sendUpload = createServerFn({ method: "POST" })
  .validator((data: FormData) => {
    if (!(data instanceof FormData)) throw Error("Invalid request");
    const about = readAbout(data.get("about"));
    const [picture, thumbnail, original] = [
      data.get("picture"),
      data.get("thumbnail"),
      data.get("original"),
    ];
    if (picture instanceof Blob && thumbnail instanceof Blob)
      return { about, files: { picture, thumbnail } };
    if (original instanceof Blob) return { about, files: { original } };
    throw Error("Invalid request");
  })
  .handler(({ data }) => addUpload(data.about, data.files));

// A connection can drop at any time, and it mostly works right after.
const retryMs = [500, 2000, 5000];
async function retried<T>(request: () => Promise<T>) {
  for (const wait of retryMs)
    try {
      return await request();
    } catch {
      await new Promise((done) => setTimeout(done, wait));
    }
  return request();
}

/** Everyone who has screenshots, the latest first. */
export async function loadCharacters() {
  knownCharacters = await retried(() => fetchCharacters());
  return knownCharacters;
}
/** What was loaded before, so that coming back to the page does not wait. */
export let knownCharacters: ScreenshotCharacter[] | undefined;

/** A character's screenshots, the latest first. They come in several parts. */
export type ScreenshotList = {
  pictures: Screenshot[];
  /** With `failed`, those that came before it are still there. */
  status: "loading" | "failed" | "complete";
};
const starting: ScreenshotList = { pictures: [], status: "loading" };
/** Kept so that coming back to someone does not load them again. */
const lists = new Map<
  string,
  { list: ScreenshotList; rows: ScreenshotRow[]; after?: ScreenshotCursor }
>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function update(
  character: string,
  rows: ScreenshotRow[],
  status: ScreenshotList["status"],
  after?: ScreenshotCursor,
) {
  const last = lists.get(character);
  const pictures =
    last && last.rows === rows ? last.list.pictures : toScreenshots(rows);
  lists.set(character, { list: { pictures, status }, rows, after });
  listeners.forEach((listener) => listener());
}

/** Loads all of a character's screenshots, or those that are still missing. */
export async function loadScreenshots(character: string) {
  const last = lists.get(character);
  if (last && last.list.status !== "failed") return;
  let after = last?.after;
  update(character, last?.rows ?? [], "loading", after);
  // Read again after each part, as some may have been deleted meanwhile.
  const rows = () => lists.get(character)?.rows ?? [];
  try {
    while (true) {
      const { list, pageSize } = await retried(() =>
        fetchPage({ data: { character, after } }),
      );
      const page: ScreenshotRow[] = JSON.parse(list);
      if (page.length) {
        const [taken, kind, title, hash] = page[page.length - 1];
        after = [taken, kind, title, hash];
      }
      const complete = page.length < pageSize;
      update(
        character,
        [...rows(), ...page],
        complete ? "complete" : "loading",
        after,
      );
      if (complete) return;
    }
  } catch {
    update(character, rows(), "failed", after);
  }
}

const eventKey = (taken: string, kind: string, title: string) =>
  [taken, kind, title].join("\n");
/** Tells which pictures someone has in the account already. */
export async function findSaved(name: string) {
  const { id } = findPlayer(knownCharacters ?? [], name) ?? {};
  if (!id) return () => false;
  void loadScreenshots(id);
  // It may be loading for the page already.
  await new Promise<void>((done) => {
    const check = () => {
      if (lists.get(id)?.list.status === "loading") return;
      listeners.delete(check);
      done();
    };
    listeners.add(check);
    check();
  });
  const saved = new Set(
    lists
      .get(id)
      ?.rows.map(([taken, kind, title]) => eventKey(taken, kind, title)),
  );
  return ({ taken, kind, title }: ShotEvent) =>
    saved.has(eventKey(taken, kind, title));
}

/** Has everything loaded again by the page, such as after adding some. */
export function forgetScreenshots() {
  knownCharacters = undefined;
  lists.clear();
  listeners.forEach((listener) => listener());
}

/** A character's screenshots, as far as they are loaded. */
export function useScreenshots(character: string) {
  useEffect(() => void loadScreenshots(character), [character]);
  return useSyncExternalStore(
    subscribe,
    () => lists.get(character)?.list ?? starting,
    () => starting,
  );
}

/** Deletes a picture from the account. */
export async function deleteScreenshot(hash: string) {
  await remove({ data: { hash } });
  for (const [character, { rows, list, after }] of lists)
    if (rows.some((row) => row[3] === hash))
      update(
        character,
        rows.filter((row) => row[3] !== hash),
        list.status,
        after,
      );
}

export const pictureUrl = (hash: string) => `/screenshot/${hash}.webp`;
export const thumbnailUrl = (hash: string) => `/screenshot/${hash}-thumb.webp`;
