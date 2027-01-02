import { env } from "cloudflare:workers";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import {
  characters,
  db,
  pastNames,
  screenshotEvents,
  screenshots,
  sharedPictures,
} from "../../db";
import { requireUser, sessionUser, unused } from "../account/account.server";
import { copyKeys, originalKey, pictureKeys } from "./pictures.server";
import type { ScreenshotCursor } from "./screenshot-list";
import type { ScreenshotCharacter } from "./screenshots";

// Each takes well below the time that one request has on the server.
const pageSize = 2000;

/** Everyone in the account who has screenshots, the latest first. */
export async function listCharacters() {
  const { id } = await requireUser();
  const database = db();
  const found = database
    .select({
      id: characters.id,
      key: characters.key,
      name: characters.name,
      latest: sql<string | null>`(SELECT max(${screenshotEvents.taken}) FROM ${screenshotEvents}
        WHERE ${screenshotEvents.characterId} = ${characters.id})`.as("latest"),
    })
    .from(characters)
    .where(eq(characters.userId, id))
    .as("found");
  const results = await database
    .select({
      id: found.id,
      name: found.name,
      latest: found.latest,
      past: sql<string>`(SELECT json_group_array(name) FROM
        (SELECT ${pastNames.name} AS name FROM ${pastNames}
         WHERE ${pastNames.characterId} = ${found.id}
         ORDER BY ${pastNames.until} DESC))`,
    })
    .from(found)
    .where(isNotNull(found.latest))
    .orderBy(desc(found.latest), asc(found.key));
  return results.map(
    ({ past, latest, ...character }): ScreenshotCharacter => ({
      ...character,
      latest: latest!,
      past: JSON.parse(past),
    }),
  );
}

/**
 * What a character's screenshots were taken for as JSON, the latest first. With
 * `after`, those that follow it. The database writes the JSON, as there can be
 * thousands of them.
 */
export async function listScreenshots(
  character: string,
  after?: ScreenshotCursor,
) {
  const { id } = await requireUser();
  const database = db();
  const rows = database
    .select({
      taken: screenshotEvents.taken,
      kind: screenshotEvents.kind,
      title: screenshotEvents.title,
      hash: screenshotEvents.hash,
      number: screenshotEvents.number,
      value: screenshotEvents.value,
      width: screenshots.width,
      height: screenshots.height,
      tier: screenshotEvents.tier,
    })
    .from(screenshotEvents)
    .innerJoin(
      screenshots,
      and(
        eq(screenshots.userId, screenshotEvents.userId),
        eq(screenshots.hash, screenshotEvents.hash),
      ),
    )
    .where(
      and(
        sql`${screenshotEvents.characterId} = (SELECT ${characters.id} FROM ${characters} WHERE ${characters.id} = ${character} AND ${characters.userId} = ${id})`,
        after
          ? sql`(${screenshotEvents.taken}, ${screenshotEvents.kind}, ${screenshotEvents.title}, ${screenshotEvents.hash}) < (${after[0]}, ${after[1]}, ${after[2]}, ${after[3]})`
          : undefined,
      ),
    )
    .orderBy(
      desc(screenshotEvents.taken),
      desc(screenshotEvents.kind),
      desc(screenshotEvents.title),
      desc(screenshotEvents.hash),
    )
    .limit(pageSize)
    .as("rows");
  const [row] = await database
    .select({
      list: sql<string | null>`json_group_array(json_array(
        ${rows.taken}, ${rows.kind}, ${rows.title}, ${rows.hash},
        ${rows.number}, ${rows.value}, ${rows.width}, ${rows.height}, ${rows.tier}))`,
    })
    .from(rows);
  return { list: row?.list ?? "[]", pageSize };
}

/** Deletes a picture, whatever it was taken for. */
export async function removeScreenshot(hash: string) {
  const { id } = await requireUser();
  const database = db();
  const copies = await database
    .select({ id: sharedPictures.id })
    .from(sharedPictures)
    .where(
      and(eq(sharedPictures.userId, id), eq(sharedPictures.hash, hash)),
    );
  // First, as it can be tried again for as long as it is listed.
  await env.SCREENSHOTS.delete([
    ...pictureKeys(id, hash),
    ...copies.flatMap((copy) => copyKeys(id, copy.id)),
  ]);
  await database.batch([
    database
      .delete(screenshots)
      .where(and(eq(screenshots.userId, id), eq(screenshots.hash, hash))),
    // Whoever was only kept for their screenshots goes with the last one.
    database.delete(characters).where(and(eq(characters.userId, id), unused)),
  ]);
}

/**
 * A picture, only for whoever it belongs to. Others are told the same as when
 * there is none.
 */
export async function screenshotImage(file: string) {
  const user = /^[0-9a-f]{64}(-thumb)?\.webp$/.test(file)
    ? await sessionUser()
    : null;
  const converted = user && (await env.SCREENSHOTS.get(`${user.id}/${file}`));
  // Until then it is shown as it came, also in place of the thumbnail.
  const picture =
    converted ||
    (user &&
      (await env.SCREENSHOTS.get(originalKey(user.id, file.slice(0, 64)))));
  if (!picture)
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  return new Response(picture.body, {
    headers: {
      "Content-Type": converted
        ? "image/webp"
        : (picture.httpMetadata?.contentType ?? "application/octet-stream"),
      "Content-Length": String(picture.size),
      "X-Content-Type-Options": "nosniff",
      // It never changes, but the browser may only use its copy for as long as
      // the same person is logged in, which the cookie tells it.
      "Cache-Control": converted
        ? "private, max-age=31536000, immutable"
        : "private, max-age=3600",
      Vary: "Cookie",
    },
  });
}
