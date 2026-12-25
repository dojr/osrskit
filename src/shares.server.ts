import { env } from "cloudflare:workers";
import { getRequestHeader } from "@tanstack/react-start/server";
import { parseExport } from "./export-file";
import { lifetimes, type NewShare, type SharedExport } from "./shares";

// Several times what a character with everything recorded exports.
const maxLength = 1_000_000;

/** Kept beside the export. The secret lets whoever shared it delete it. */
type Details = { modified: number; secret: string };

/** 96 random bits, so that links cannot be guessed. */
const newId = () =>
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
}: SharedExport & { minutes: number }) {
  if (!lifetimes.includes(minutes)) throw Error("Invalid request");
  const { success } = await env.SHARE_LIMIT.limit({
    key: getRequestHeader("CF-Connecting-IP") ?? "",
  });
  if (!success) throw Error("Too many links");
  if (text.length > maxLength) throw Error("Export too large");
  // Throws, so that nothing else can be kept here.
  parseExport(text);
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
    } satisfies Details,
  });
  return share;
}

/** A shared export, or null once it has expired or been deleted. */
export async function readShare(id: string): Promise<SharedExport | null> {
  const { value, metadata } = await env.SHARES.getWithMetadata<Details>(id);
  return value === null || !metadata
    ? null
    : { text: value, modified: metadata.modified };
}

/** Deletes a shared export, if this is who shared it. */
export async function deleteShare({ id, secret }: Omit<NewShare, "expires">) {
  const { metadata } = await env.SHARES.getWithMetadata<Details>(id);
  // Already gone is as good as deleted.
  if (!metadata) return;
  if (metadata.secret !== secret) throw Error("Not your link");
  await env.SHARES.delete(id);
}
