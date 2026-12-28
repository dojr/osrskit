import { env } from "cloudflare:workers";
import { hashSecret } from "../account/account.server";
import { originalKey, pictureKeys, storePictures } from "./pictures.server";
import { maxPicture, maxThumbnail, webpSize } from "./uploads";

/** How many pictures a converter is given at a time. */
const batchSize = 10;
/** How long it has for them before another one gets them. */
const busyFor = 5 * 60 * 1000;
/** How long to leave a picture that one could not read. */
const unreadableFor = 24 * 60 * 60 * 1000;

const answer = (status: number, text?: string) =>
  new Response(text, { status, headers: { "Cache-Control": "no-store" } });

/** Does something for one of the converters, which say who they are by a key. */
async function asConverter(request: Request, act: () => Promise<Response>) {
  const key = request.headers.get("Authorization")?.replace(/^Bearer /, "");
  const known =
    key &&
    (await env.ACCOUNTS.prepare(
      "UPDATE converters SET seen = ? WHERE key_hash = ? RETURNING name",
    )
      .bind(Date.now(), await hashSecret(key))
      .first());
  return known ? act() : answer(401, "Unknown key");
}

/** Hands out the pictures that have waited longest, and to nobody else. */
export const takeWaiting = (request: Request) =>
  asConverter(request, async () => {
    const now = Date.now();
    // Repeat the cutoff on the UPDATE so D1 can use screenshots_waiting even for an empty queue.
    const { results } = await env.ACCOUNTS.prepare(
      `UPDATE screenshots SET waiting = ?2 WHERE waiting <= ?1 AND (user_id, hash) IN
         (SELECT user_id, hash FROM screenshots WHERE waiting <= ?1
          ORDER BY waiting LIMIT ?3)
       RETURNING user_id AS user, hash`,
    )
      .bind(now, now + busyFor, batchSize)
      .all<{ user: string; hash: string }>();
    return Response.json(
      {
        pictures: results.map(({ user, hash }) => `${user}/${hash}`),
        batchSize,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });

type Picture = { user: string; hash: string };

/** A picture as it came. */
export const readWaiting = (request: Request, { user, hash }: Picture) =>
  asConverter(request, async () => {
    const waits = await env.ACCOUNTS.prepare(
      `SELECT 1 FROM screenshots
       WHERE user_id = ? AND hash = ? AND waiting IS NOT NULL`,
    )
      .bind(user, hash)
      .first();
    const original =
      waits && (await env.SCREENSHOTS.get(originalKey(user, hash)));
    if (!original) return answer(404, "Not waiting");
    return new Response(original.body, {
      headers: {
        "Content-Length": String(original.size),
        "Cache-Control": "no-store",
      },
    });
  });

/** Takes what a converter made of a picture, in place of the original. */
export const finishWaiting = (request: Request, { user, hash }: Picture) =>
  asConverter(request, async () => {
    const length = Number(request.headers.get("Content-Length"));
    if (!length || length > maxPicture + maxThumbnail)
      return answer(413, "Too large");
    const form = await request.formData();
    const [picture, thumbnail] = await Promise.all(
      ["picture", "thumbnail"].map(async (name) => {
        const file = form.get(name);
        return file instanceof File
          ? new Uint8Array(await file.arrayBuffer())
          : new Uint8Array();
      }),
    );
    const size = webpSize(picture);
    if (!size || !webpSize(thumbnail)) return answer(400, "Not WebP files");
    const one = "user_id = ?1 AND hash = ?2";
    const waits = await env.ACCOUNTS.prepare(
      `SELECT 1 FROM screenshots WHERE ${one} AND waiting IS NOT NULL`,
    )
      .bind(user, hash)
      .first();
    if (!waits) return answer(404, "Not waiting");
    // Before the original goes, so that there is always one to show.
    await storePictures(pictureKeys(user, hash), { picture, thumbnail });
    const [, { results }] = await env.ACCOUNTS.batch([
      env.ACCOUNTS.prepare(
        `UPDATE screenshots SET waiting = NULL, width = ?3, height = ?4
         WHERE ${one}`,
      ).bind(user, hash, size.width, size.height),
      env.ACCOUNTS.prepare(`SELECT 1 FROM screenshots WHERE ${one}`).bind(
        user,
        hash,
      ),
    ]);
    // All of it, if it was deleted from the account meanwhile.
    await env.SCREENSHOTS.delete(
      results.length ? originalKey(user, hash) : pictureKeys(user, hash),
    );
    return answer(204);
  });

/** Leaves a picture for later that a converter could not read. */
export const postponeWaiting = (request: Request, { user, hash }: Picture) =>
  asConverter(request, async () => {
    await env.ACCOUNTS.prepare(
      `UPDATE screenshots SET waiting = ?
       WHERE user_id = ? AND hash = ? AND waiting IS NOT NULL`,
    )
      .bind(Date.now() + unreadableFor, user, hash)
      .run();
    return answer(204);
  });
