import { env } from "cloudflare:workers";
import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import { converters, db, screenshots } from "../../db";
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
  const [known] = key
    ? await db()
        .update(converters)
        .set({ seen: Date.now() })
        .where(eq(converters.keyHash, await hashSecret(key)))
        .returning({ name: converters.name })
    : [];
  return known ? act() : answer(401, "Unknown key");
}

/** Hands out the pictures that have waited longest, and to nobody else. */
export const takeWaiting = (request: Request) =>
  asConverter(request, async () => {
    const now = Date.now();
    // Repeat the cutoff on the UPDATE so D1 can use screenshots_waiting even for an empty queue.
    const results = await db()
      .update(screenshots)
      .set({ waiting: now + busyFor })
      .where(
        and(
          lte(screenshots.waiting, now),
          sql`(${screenshots.userId}, ${screenshots.hash}) IN
            (SELECT ${screenshots.userId}, ${screenshots.hash} FROM ${screenshots}
             WHERE ${screenshots.waiting} <= ${now}
             ORDER BY ${screenshots.waiting} LIMIT ${batchSize})`,
        ),
      )
      .returning({ user: screenshots.userId, hash: screenshots.hash });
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
    const [waits] = await db()
      .select({ exists: sql<number>`1` })
      .from(screenshots)
      .where(
        and(
          eq(screenshots.userId, user),
          eq(screenshots.hash, hash),
          isNotNull(screenshots.waiting),
        ),
      )
      .limit(1);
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
    const database = db();
    const one = and(eq(screenshots.userId, user), eq(screenshots.hash, hash));
    const [waits] = await database
      .select({ exists: sql<number>`1` })
      .from(screenshots)
      .where(and(one, isNotNull(screenshots.waiting)))
      .limit(1);
    if (!waits) return answer(404, "Not waiting");
    // Before the original goes, so that there is always one to show.
    await storePictures(pictureKeys(user, hash), { picture, thumbnail });
    const [, remaining] = await database.batch([
      database
        .update(screenshots)
        .set({ waiting: null, width: size.width, height: size.height })
        .where(one),
      database.select({ exists: sql<number>`1` }).from(screenshots).where(one),
    ]);
    // All of it, if it was deleted from the account meanwhile.
    await env.SCREENSHOTS.delete(
      remaining.length ? originalKey(user, hash) : pictureKeys(user, hash),
    );
    return answer(204);
  });

/** Leaves a picture for later that a converter could not read. */
export const postponeWaiting = (request: Request, { user, hash }: Picture) =>
  asConverter(request, async () => {
    await db()
      .update(screenshots)
      .set({ waiting: Date.now() + unreadableFor })
      .where(
        and(
          eq(screenshots.userId, user),
          eq(screenshots.hash, hash),
          isNotNull(screenshots.waiting),
        ),
      );
    return answer(204);
  });
