import { env } from "cloudflare:workers";
import { getRequestHeader } from "@tanstack/react-start/server";
import { readSent, refusal } from "../../monitoring/faults";
import { parseExport } from "../storage/export-file";
import { drawItems, readIcon } from "./share-image.server";
import { lifetimes, type NewShare, type SharedExport } from "./shares";
import { previewItems, quantityText, type Preview } from "./share-preview";

// Several times what a character with everything recorded exports.
const maxLength = 1_000_000;

/** Kept beside the export. The secret lets whoever shared it delete it. */
type Details = {
  modified: number;
  secret: string;
  /** What chats show with the link. Links from before there were any have none. */
  preview?: StoredPreview;
};
/**
 * Kept in the details, so that previews need not read the export. Those can only
 * be 1024 bytes, so an item is just its icon's ID and quantity, as in "4151 12K".
 */
type StoredPreview = Omit<Preview, "items"> & { items: string[] };

/** 96 random bits, so that links cannot be guessed. */
export const newId = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12))))
    .replaceAll("+", "-")
    .replaceAll("/", "_");

/**
 * Keeps a copy of an export that anyone with its ID can read. The store deletes
 * it by itself after that many minutes.
 */
export async function createShare({
  text,
  modified,
  minutes,
  preview,
}: SharedExport & { minutes: number; preview: Preview }) {
  if (!lifetimes.includes(minutes)) throw refusal("Invalid request");
  const { success } = await env.SHARE_LIMIT.limit({
    key: getRequestHeader("CF-Connecting-IP") ?? "",
  });
  if (!success) throw refusal("Too many links");
  if (text.length > maxLength) throw refusal("Export too large");
  // Throws, so that nothing else can be kept here.
  readSent(() => parseExport(text));
  const share: NewShare = {
    id: newId(),
    secret: crypto.randomUUID(),
    expires: Date.now() + minutes * 60_000,
  };
  await env.SHARES.put(share.id, text, {
    expiration: Math.floor(share.expires / 1000),
    metadata: {
      modified: Math.min(modified, Date.now()),
      secret: share.secret,
      preview: {
        title: preview.title.slice(0, 80),
        description: preview.description.slice(0, 160),
        items: preview.items
          .slice(0, previewItems)
          .map(({ icon, quantity }) =>
            (icon + " " + quantityText(quantity)).trimEnd(),
          ),
      },
    } satisfies Details,
  });
  return share;
}

/** Whether it can be one from `newId`. The store does not take just anything. */
const isId = (id: string) => /^[\w-]{16}$/.test(id);

/** A shared export, or null once it has expired or been deleted. */
export async function readShare(id: string): Promise<SharedExport | null> {
  if (!isId(id)) return null;
  const { value, metadata } = await env.SHARES.getWithMetadata<Details>(id);
  return value === null || !metadata
    ? null
    : { text: value, modified: metadata.modified };
}

/** What chats show with a link, without reading the export itself. */
export async function readPreview(id: string) {
  if (!isId(id)) return;
  const { value, metadata } = await env.SHARES.getWithMetadata<Details>(
    id,
    "stream",
  );
  await value?.cancel();
  return metadata?.preview;
}

/** Icons change rarely, so Cloudflare keeps them. One that fails is left out. */
async function loadIcon(id: string) {
  try {
    const response = await fetch(
      `https://static.runelite.net/cache/item/icon/${id}.png`,
      {
        // Chats do not wait long for a preview.
        signal: AbortSignal.timeout(3000),
        cf: { cacheTtlByStatus: { "200-299": 24 * 60 * 60, "300-599": -1 } },
      } as RequestInit,
    );
    if (response.ok)
      return readIcon(new Uint8Array(await response.arrayBuffer()));
  } catch {}
}

/** A picture of the most valuable items in a shared export. */
export async function shareImage(id: string) {
  const preview = await readPreview(id);
  if (!preview?.items.length) return new Response(null, { status: 404 });
  const items = await Promise.all(
    preview.items.map(async (item) => {
      const [icon, quantity = ""] = item.split(" ");
      return { icon: await loadIcon(icon), quantity };
    }),
  );
  return new Response(drawItems(items), {
    headers: {
      "Content-Type": "image/png",
      // Not for long, as the link can be deleted.
      "Cache-Control": "public, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}

/** Deletes a shared export, if this is who shared it. */
export async function deleteShare({ id, secret }: Omit<NewShare, "expires">) {
  if (!isId(id)) return;
  const { metadata } = await env.SHARES.getWithMetadata<Details>(id);
  // Already gone is as good as deleted.
  if (!metadata) return;
  if (metadata.secret !== secret) throw refusal("Not your link");
  await env.SHARES.delete(id);
}
