import { useQuery } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import { createIsomorphicFn, createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { readSnapshot, type Snapshot } from "../storage/data";
import { shareableExport } from "../storage/export-file";
import type { Place } from "../storage/favourites";
import { getLookups, useLookups } from "../../shared/prices";
import { nonEmptyStringSchema, sharedExportSchema } from "../../shared/schemas";
import { summarize } from "./share-preview";
import {
  createShare,
  deleteShare,
  readPreview,
  readShare,
} from "./shares.server";
import { deleteLink } from "../timeline/timelines.server";

/** The text of a storage.json last changed then. */
export type SharedExport = { text: string; modified: number };
export type NewShare = { id: string; secret: string; expires: number };

/** How long a link can be made to work, in minutes. */
export const lifetimes = [30, 60, 3 * 60, 6 * 60, 12 * 60, 24 * 60];

// What the server is sent can be anything, whatever its type says.
const previewSchema = z.object({
  title: nonEmptyStringSchema,
  description: nonEmptyStringSchema,
  items: z.array(
    z.object({
      icon: z.int().positive(),
      quantity: z.number().finite(),
    }),
  ),
});
const shareIdSchema = z.object({ id: nonEmptyStringSchema });
const shareSecretSchema = z.object({
  id: nonEmptyStringSchema,
  secret: nonEmptyStringSchema,
});
const createShareFn = createServerFn({ method: "POST" })
  .validator(
    sharedExportSchema.extend({
      minutes: z.number(),
      preview: previewSchema,
    }),
  )
  .handler(({ data }) => createShare(data));
const readShareFn = createServerFn({ method: "GET" })
  .validator(shareIdSchema)
  .handler(({ data }) => readShare(data.id));
const deleteShareFn = createServerFn({ method: "POST" })
  .validator(shareSecretSchema)
  .handler(({ data }) => deleteShare(data));
const deleteTimelineLinkFn = createServerFn({ method: "POST" })
  .validator(shareSecretSchema)
  .handler(({ data }) => deleteLink(data));

// ---------- Links created in this browser ----------

/** A link this browser created. Only its secret can delete it early. */
export type OwnShare = NewShare & {
  character?: string;
  /** The only location in it, unless it is the whole export. */
  place?: string;
  /** Set for links to a timeline. */
  timeline?: true;
};

const storageKey = "osrskit:shares";
const ownSharesListeners = new Set<() => void>();
function readOwnSharesStorage() {
  try {
    return localStorage.getItem(storageKey) ?? "[]";
  } catch {
    return "[]";
  }
}
function parseOwnShares(text: string): OwnShare[] {
  try {
    return JSON.parse(text) ?? [];
  } catch {
    return [];
  }
}
function writeOwnSharesStorage(shares: OwnShare[]) {
  localStorage.setItem(storageKey, JSON.stringify(shares));
  ownSharesListeners.forEach((listener) => listener());
}
function subscribeOwnShares(listener: () => void) {
  ownSharesListeners.add(listener);
  // Fired for changes made in other tabs.
  addEventListener("storage", listener);
  return () => {
    ownSharesListeners.delete(listener);
    removeEventListener("storage", listener);
  };
}

/**
 * The links created in this browser that still work, newest first. Either those
 * to timelines or those to exports.
 */
export function useOwnShares(now: number, timelines = false) {
  const text = useSyncExternalStore(
    subscribeOwnShares,
    readOwnSharesStorage,
    () => "[]",
  );
  return useMemo(
    () =>
      parseOwnShares(text).filter(
        ({ expires, timeline }) => expires > now && !!timeline === timelines,
      ),
    [text, now, timelines],
  );
}

/** Remembers a new link, so that it can be deleted here. */
export const keepShare = (share: OwnShare) =>
  writeOwnSharesStorage([
    share,
    // Expired ones are only needed until here.
    ...parseOwnShares(readOwnSharesStorage()).filter(
      ({ expires }) => expires > Date.now(),
    ),
  ]);

/** Uploads a copy of the export, or of one location in it. */
export async function shareExport(
  { text, modified }: SharedExport,
  {
    character,
    place,
    minutes,
  }: { character?: string; place?: Place; minutes: number },
) {
  const shared = shareableExport(text, {
    named: character !== undefined,
    place,
  });
  const share = await createShareFn({
    data: {
      text: shared,
      modified,
      minutes,
      // Made here, as the server has no time to look up prices.
      preview: summarize(
        readSnapshot(shared, modified, await getLookups()),
        place?.name,
      ),
    },
  });
  keepShare({ ...share, character, place: place?.name });
}

/** Deletes the shared copy, so that its link stops working. */
export async function unshare({ id, secret, timeline }: OwnShare) {
  await (timeline ? deleteTimelineLinkFn : deleteShareFn)({
    data: { id, secret },
  });
  writeOwnSharesStorage(
    parseOwnShares(readOwnSharesStorage()).filter((share) => share.id !== id),
  );
}

export const shareUrl = ({ id, timeline }: OwnShare) =>
  location.origin + (timeline ? "/timeline/link/" : "/storage-log?share=") + id;

// ---------- What chats show with a link ----------

/** Only pages from the server need it, as chats do not run them. */
export const loadPreview = createIsomorphicFn()
  .server(async (id?: string) => {
    if (!id) return;
    // The page works without it.
    const preview = await readPreview(id).catch(() => undefined);
    return (
      preview && {
        ...preview,
        image: preview.items.length
          ? getRequestUrl().origin + "/share-image/" + encodeURIComponent(id)
          : undefined,
      }
    );
  })
  .client(async () => undefined);

/** Meta tags for a page that may show a shared export. */
export function shareMeta(
  id?: string,
  preview?: Awaited<ReturnType<typeof loadPreview>>,
) {
  if (!id) return [];
  // Keeps shared exports out of search engines.
  const unlisted = { name: "robots", content: "noindex" };
  if (!preview) return [unlisted];
  const { title, description, image } = preview;
  return [
    unlisted,
    { property: "og:site_name", content: "OSRSKit" },
    { property: "og:type", content: "website" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    ...(image
      ? [
          { property: "og:image", content: image },
          { property: "og:image:alt", content: description },
          // Discord shows the image small without this.
          { name: "twitter:card", content: "summary_large_image" },
        ]
      : []),
  ];
}

// ---------- The shared export being viewed ----------

type Viewed = {
  /** `gone` once it has expired or been deleted. */
  status: "loading" | "open" | "gone" | "failed";
  data?: Snapshot;
};

/** Opens a shared export, which stays open while moving between pages. */
export function useShare(id: string): Viewed {
  const share = useQuery({
    queryKey: ["share", id],
    queryFn: () => readShareFn({ data: { id } }),
    staleTime: Infinity,
    retry: false,
  });
  const { data: lookups } = useLookups();
  const snapshot = useMemo(() => {
    if (!share.data) return undefined;
    try {
      return readSnapshot(share.data.text, share.data.modified, lookups);
    } catch {
      return null;
    }
  }, [share.data, lookups]);

  if (share.isPending) return { status: "loading" };
  if (share.isError || snapshot === null) return { status: "failed" };
  if (!share.data) return { status: "gone" };
  return { status: "open", data: snapshot };
}
