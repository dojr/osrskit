import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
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

export type ScreenshotCharacter = {
  id: string;
  name: string;
  /** What they were called before, the latest first. */
  past: string[];
  /** When the last one was taken. */
  latest: string;
};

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
async function loadCharacters() {
  knownCharacters = await retried(() => fetchCharacters());
  return knownCharacters;
}
/** What was loaded before, so that coming back to the page does not wait. */
let knownCharacters: ScreenshotCharacter[] | undefined;
/** Everyone in the account who has screenshots, once someone is logged in. */
export function useScreenshotCharacters(loggedIn: boolean) {
  const [characters, setCharacters] = useState(knownCharacters);
  const [failed, setFailed] = useState(false);
  const missing = loggedIn && !characters && !failed;
  useEffect(() => {
    if (!missing) return;
    let current = true;
    loadCharacters().then(
      (found) => current && setCharacters(found),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [missing]);
  return {
    characters,
    failed,
    /** Asks again, such as when they changed. */
    reload() {
      setCharacters(undefined);
      setFailed(false);
    },
  };
}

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
/** Goes up with every change to them. */
let version = 0;
const listeners = new Set<() => void>();
function changed() {
  version++;
  listeners.forEach((listener) => listener());
}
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
  changed();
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
  changed();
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

/** What several characters' screenshots were taken for, in no order. */
export function useScreenshotRows(characters: string[]) {
  const ids = characters.join();
  useEffect(() => {
    for (const id of ids.split(",")) if (id) void loadScreenshots(id);
  }, [ids]);
  const now = useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
  return useMemo(() => {
    const found = ids
      .split(",")
      .flatMap((id) => (id ? [{ id, ...lists.get(id) }] : []));
    const any = (status: ScreenshotList["status"]) =>
      found.some(({ list }) => (list ?? starting).status === status);
    return {
      rows: found.map(({ id, rows = [] }) => ({ character: id, rows })),
      status: any("loading")
        ? ("loading" as const)
        : any("failed")
          ? ("failed" as const)
          : ("complete" as const),
    };
    // They are read from outside, which `now` stands for.
  }, [ids, now]);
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
/** Gets one from the account to draw. */
export async function savedPicture(hash: string, small = false) {
  const response = await fetch(small ? thumbnailUrl(hash) : pictureUrl(hash));
  if (!response.ok) throw Error("Not there");
  return response.blob();
}
