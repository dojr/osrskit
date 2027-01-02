import { queryOptions, useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { createServerFn } from "@tanstack/react-start";
import { readSent, refusal } from "../../monitoring/faults";
import { z } from "zod";
import {
  getQueryClient,
  isServiceUnavailable,
  recordServerResponse,
  shouldRetryServerQuery,
  throwIfServiceUnavailable,
  useServiceError,
} from "../../shared/query-client";
import { createServerError } from "../../shared/server-error";
import { screenshotCursorSchema, sha256Schema } from "../../shared/schemas";
import type { ScreenshotCursor, ScreenshotRow } from "./screenshot-list";
import {
  listCharacters,
  listScreenshots,
  removeScreenshot,
} from "./screenshots.server";
import { findPlayer, nameKey } from "../storage/players";
import type { ShotEvent } from "./runelite-screenshots";
import { readKind } from "./shot-kinds";
import type { TimelineShot } from "../timeline/timeline";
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
const fetchPage = createServerFn({ method: "GET" })
  .validator(
    z.object({
      character: z.string(),
      after: screenshotCursorSchema.optional(),
    }),
  )
  .handler(({ data }) => listScreenshots(data.character, data.after));
const remove = createServerFn({ method: "POST" })
  .validator(z.object({ hash: sha256Schema }))
  .handler(({ data }) => removeScreenshot(data.hash));

/** Adds a picture from this computer, as made by `src/upload-shots.ts`. */
export const sendUpload = createServerFn({ method: "POST" })
  .validator((data: FormData) => {
    if (!(data instanceof FormData)) throw refusal("Invalid request");
    const about = readSent(() => readAbout(data.get("about")));
    const [picture, thumbnail, original] = [
      data.get("picture"),
      data.get("thumbnail"),
      data.get("original"),
    ];
    if (picture instanceof Blob && thumbnail instanceof Blob)
      return { about, files: { picture, thumbnail } };
    if (original instanceof Blob) return { about, files: { original } };
    throw refusal("Invalid request");
  })
  .handler(({ data }) => addUpload(data.about, data.files));

// A connection can drop at any time, and it mostly works right after.
const retryMs = [500, 2000, 5000];
const retryDelay = (attempt: number) =>
  retryMs[attempt] ?? retryMs[retryMs.length - 1];

const shouldRetryScreenshotQuery = (failureCount: number, error: unknown) =>
  shouldRetryServerQuery(failureCount, error, retryMs.length);

const screenshotsPrefix = ["screenshots"] as const;
const screenshotCharactersKey = ["screenshots", "characters"] as const;
const screenshotRowsPrefix = ["screenshots", "rows"] as const;
const screenshotRowsKey = (character: string) =>
  ["screenshots", "rows", character] as const;
const screenshotPageKey = (character: string, after?: ScreenshotCursor) =>
  ["screenshots", "page", character, after ?? null] as const;

const screenshotCharactersOptions = () =>
  queryOptions({
    queryKey: screenshotCharactersKey,
    queryFn: () => {
      throwIfServiceUnavailable();
      return fetchCharacters();
    },
    staleTime: Infinity,
    retry: shouldRetryScreenshotQuery,
    retryDelay,
  });

/** Everyone in the account who has screenshots, once someone is logged in. */
export function useScreenshotCharacters(loggedIn: boolean) {
  const serviceError = useServiceError();
  const query = useQuery({
    ...screenshotCharactersOptions(),
    enabled: loggedIn && !serviceError,
  });
  const { refetch } = query;
  return {
    characters: query.data,
    failed: query.isError || (loggedIn && !!serviceError),
    /** Asks again, such as when they changed. */
    reload: () => {
      if (isServiceUnavailable()) return;
      void refetch();
    },
  };
}

/** With `failed`, those that came before it are still there. */
export type ScreenshotStatus = "loading" | "failed" | "complete";

type ScreenshotList = {
  rows: ScreenshotRow[];
  after?: ScreenshotCursor;
  complete: boolean;
};

const screenshotRowsOptions = (character: string) =>
  queryOptions({
    queryKey: screenshotRowsKey(character),
    queryFn: async (): Promise<ScreenshotList> => {
      throwIfServiceUnavailable();
      const queryClient = getQueryClient();
      const key = screenshotRowsKey(character);
      const last = queryClient.getQueryData<ScreenshotList>(key);
      const resuming = !!last && !last.complete;
      let after = resuming ? last.after : undefined;
      let first = !resuming;
      while (true) {
        throwIfServiceUnavailable();
        const { list, pageSize } = await queryClient.fetchQuery({
          queryKey: screenshotPageKey(character, after),
          queryFn: () => fetchPage({ data: { character, after } }),
          retry: shouldRetryScreenshotQuery,
          retryDelay,
          staleTime: 0,
          gcTime: 0,
        });
        const page: ScreenshotRow[] = JSON.parse(list);
        if (page.length) {
          const [taken, kind, title, hash] = page[page.length - 1];
          after = [taken, kind, title, hash];
        }
        const complete = page.length < pageSize;
        // Read again after each part, as some may have been deleted meanwhile.
        const prev = first
          ? []
          : (queryClient.getQueryData<ScreenshotList>(key)?.rows ?? []);
        first = false;
        const next: ScreenshotList = {
          rows: [...prev, ...page],
          after,
          complete,
        };
        if (complete) return next;
        queryClient.setQueryData(key, next);
      }
    },
    staleTime: Infinity,
    retry: false,
  });

/** Loads all of a character's screenshots, or those that are still missing. */
export async function loadScreenshots(character: string) {
  if (isServiceUnavailable()) return;
  const queryClient = getQueryClient();
  const key = screenshotRowsKey(character);
  const state = queryClient.getQueryState<ScreenshotList>(key);
  if (state?.status === "error") {
    await queryClient.refetchQueries({ queryKey: key });
    return;
  }
  await queryClient
    .ensureQueryData(screenshotRowsOptions(character))
    .catch(() => {});
}

const eventKey = (taken: string, kind: string, title: string) =>
  [taken, kind, title].join("\n");

/** Tells which pictures someone has in the account already. */
export async function findSaved(name: string) {
  const queryClient = getQueryClient();
  const characters = await queryClient
    .ensureQueryData(screenshotCharactersOptions())
    .catch(() => [] as ScreenshotCharacter[]);
  const { id } = findPlayer(characters, name) ?? {};
  if (!id) return () => false;
  const key = screenshotRowsKey(id);
  const data = await queryClient
    .ensureQueryData(screenshotRowsOptions(id))
    .catch(() => queryClient.getQueryData<ScreenshotList>(key));
  const saved = new Set(
    data?.rows.map(([taken, kind, title]) => eventKey(taken, kind, title)),
  );
  return ({ taken, kind, title }: ShotEvent) =>
    saved.has(eventKey(taken, kind, title));
}

/** Tells which pictures someone has in the account already, cached by name. */
export function useSavedShots(name: string) {
  return useQuery({
    queryKey: ["screenshots", "saved", nameKey(name)],
    queryFn: () => findSaved(name),
    staleTime: Infinity,
  });
}

/** Has everything loaded again by the page, such as after adding some. */
export function forgetScreenshots() {
  const queryClient = getQueryClient();
  queryClient.removeQueries({ queryKey: ["screenshots", "page"] });
  void queryClient.invalidateQueries({ queryKey: screenshotsPrefix });
}

/** What several characters' screenshots were taken for, as far as is loaded. */
export function useScreenshotRows(characters: string[]) {
  const serviceError = useServiceError();
  const joined = characters.join();
  const ids = useMemo(
    () => (joined ? joined.split(",").filter(Boolean) : []),
    [joined],
  );
  const results = useQueries({
    queries: ids.map((id) => ({
      ...screenshotRowsOptions(id),
      enabled: !serviceError,
    })),
  });
  return useMemo(() => {
    const statuses = results.map<ScreenshotStatus>((q) =>
      q.isFetching
        ? "loading"
        : q.isError
          ? "failed"
          : q.data?.complete
            ? "complete"
            : serviceError
              ? "failed"
              : "loading",
    );
    return {
      rows: ids.map((id, i) => ({
        character: id,
        rows: results[i]?.data?.rows ?? [],
      })),
      status: statuses.includes("loading")
        ? ("loading" as const)
        : statuses.includes("failed")
          ? ("failed" as const)
          : ("complete" as const),
    };
  }, [ids, results, serviceError]);
}

/** Deletes a picture from the account. */
export async function deleteScreenshot(hash: string) {
  await remove({ data: { hash } });
  const queryClient = getQueryClient();
  queryClient.setQueriesData<ScreenshotList>(
    { queryKey: screenshotRowsPrefix },
    (list) =>
      list && list.rows.some((row) => row[3] === hash)
        ? { ...list, rows: list.rows.filter((row) => row[3] !== hash) }
        : list,
  );
  void queryClient.invalidateQueries({ queryKey: ["screenshots", "saved"] });
}

export const pictureUrl = (hash: string) => `/screenshot/${hash}.webp`;
export const thumbnailUrl = (hash: string) => `/screenshot/${hash}-thumb.webp`;
/** Gets one from the account to draw. */
export async function savedPicture(hash: string, small = false) {
  throwIfServiceUnavailable();
  const response = await fetch(small ? thumbnailUrl(hash) : pictureUrl(hash));
  const info = recordServerResponse(response);
  if (info) throw createServerError(info.code);
  if (!response.ok) throw Error("Not there");
  return response.blob();
}

/** One in the account, as the timeline and the folder have them. */
export const savedShot = (
  character: string,
  [taken, kind, title, hash, number, value, , , tier]: ScreenshotRow,
): TimelineShot => ({
  id: [hash, kind, title].join("/"),
  folder: character,
  ...{ taken, kind: readKind(kind), title, number, value, tier, hash },
  read: (small) => savedPicture(hash, small),
});
