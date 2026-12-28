import { useEffect, useMemo, useSyncExternalStore } from "react";
import { createIsomorphicFn, createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { readSnapshot, type Snapshot } from "../storage/data";
import { shareableExport } from "../storage/export-file";
import type { Place } from "../storage/favourites";
import { getLookups, known } from "../../shared/prices";
import { summarize, type Preview } from "./share-preview";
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
function strings<K extends string>(data: Record<K, string>, ...keys: K[]) {
  if (!keys.every((key) => typeof data?.[key] === "string" && data[key]))
    throw Error("Invalid request");
  return data;
}
const upload = createServerFn({ method: "POST" })
  .validator((data: SharedExport & { minutes: number; preview: Preview }) => {
    if (typeof data?.text !== "string" || !(data.modified > 0))
      throw Error("Invalid request");
    strings(data.preview, "title", "description");
    const { items } = data.preview;
    if (
      !Array.isArray(items) ||
      !items.every(
        (item) =>
          Number.isSafeInteger(item?.icon) &&
          item.icon > 0 &&
          Number.isFinite(item.quantity),
      )
    )
      throw Error("Invalid request");
    return data;
  })
  .handler(({ data }) => createShare(data));
const download = createServerFn({ method: "GET" })
  .validator((data: { id: string }) => strings(data, "id"))
  .handler(({ data }) => readShare(data.id));
const remove = createServerFn({ method: "POST" })
  .validator((data: { id: string; secret: string }) =>
    strings(data, "id", "secret"),
  )
  .handler(({ data }) => deleteShare(data));
const removeTimeline = createServerFn({ method: "POST" })
  .validator((data: { id: string; secret: string }) =>
    strings(data, "id", "secret"),
  )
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
const listeners = new Set<() => void>();
function read() {
  try {
    return localStorage.getItem(storageKey) ?? "[]";
  } catch {
    return "[]";
  }
}
function parse(text: string): OwnShare[] {
  try {
    return JSON.parse(text) ?? [];
  } catch {
    return [];
  }
}
function write(shares: OwnShare[]) {
  localStorage.setItem(storageKey, JSON.stringify(shares));
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  // Fired for changes made in other tabs.
  addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    removeEventListener("storage", listener);
  };
}

/**
 * The links created in this browser that still work, newest first. Either those
 * to timelines or those to exports.
 */
export function useOwnShares(now: number, timelines = false) {
  const text = useSyncExternalStore(subscribe, read, () => "[]");
  return useMemo(
    () =>
      parse(text).filter(
        ({ expires, timeline }) => expires > now && !!timeline === timelines,
      ),
    [text, now, timelines],
  );
}

/** Remembers a new link, so that it can be deleted here. */
export const keepShare = (share: OwnShare) =>
  write([
    share,
    // Expired ones are only needed until here.
    ...parse(read()).filter(({ expires }) => expires > Date.now()),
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
  const share = await upload({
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
  await (timeline ? removeTimeline : remove)({ data: { id, secret } });
  write(parse(read()).filter((share) => share.id !== id));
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
const loading: Viewed = { status: "loading" };
let viewedId: string | undefined;
let viewed = loading;

async function view(id: string) {
  if (viewedId === id && viewed.status !== "failed") return;
  const show = (next: Viewed) => {
    // Another link may have been opened in the meantime.
    if (viewedId !== id) return;
    viewed = next;
    listeners.forEach((listener) => listener());
  };
  viewedId = id;
  show(loading);
  try {
    const shared = await download({ data: { id } });
    if (!shared) return show({ status: "gone" });
    const { text, modified } = shared;
    const shown = known;
    show({ status: "open", data: readSnapshot(text, modified, shown) });
    // Filled in once they arrive, as the items need not wait.
    const prices = await getLookups();
    if (prices !== shown)
      show({ status: "open", data: readSnapshot(text, modified, prices) });
  } catch {
    show({ status: "failed" });
  }
}

/** Opens a shared export, which stays open while moving between pages. */
export function useShare(id: string) {
  useEffect(() => void view(id), [id]);
  return useSyncExternalStore(
    subscribe,
    () => (viewedId === id ? viewed : loading),
    () => loading,
  );
}
