import { useEffect, useMemo, useSyncExternalStore } from "react";
import { createServerFn } from "@tanstack/react-start";
import { readSnapshot, type Snapshot } from "./data";
import { shareableExport } from "./export-file";
import type { Place } from "./favourites";
import { getLookups, known } from "./prices";
import { createShare, deleteShare, readShare } from "./shares.server";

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
  .validator((data: SharedExport & { minutes: number }) => {
    if (typeof data?.text !== "string" || !(data.modified > 0))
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

// ---------- Links created in this browser ----------

/** A link this browser created. Only its secret can delete it early. */
export type OwnShare = NewShare & {
  character?: string;
  /** The only location in it, unless it is the whole export. */
  place?: string;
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

/** The links created in this browser that still work, newest first. */
export function useOwnShares(now: number) {
  const text = useSyncExternalStore(subscribe, read, () => "[]");
  return useMemo(
    () => parse(text).filter(({ expires }) => expires > now),
    [text, now],
  );
}

/** Uploads a copy of the export, or of one location in it. */
export async function shareExport(
  { text, modified }: SharedExport,
  {
    character,
    place,
    minutes,
  }: { character?: string; place?: Place; minutes: number },
) {
  const share = await upload({
    data: {
      text: shareableExport(text, { named: character !== undefined, place }),
      modified,
      minutes,
    },
  });
  write([
    {
      ...share,
      character,
      place: place?.name,
    },
    // Expired ones are only needed until here.
    ...parse(read()).filter(({ expires }) => expires > Date.now()),
  ]);
}

/** Deletes the shared copy, so that its link stops working. */
export async function unshare({ id, secret }: OwnShare) {
  await remove({ data: { id, secret } });
  write(parse(read()).filter((share) => share.id !== id));
}

export const shareUrl = ({ id }: OwnShare) =>
  location.origin + "/storage-log?share=" + id;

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
