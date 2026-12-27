import { env } from "cloudflare:workers";
import { requireUser, sessionUser } from "./account.server";
import type { ScreenshotCursor } from "./screenshot-list";
import type { ScreenshotCharacter } from "./screenshots";

// Few characters need more than two of these, and each stays well below what the
// database can answer with at once.
const pageSize = 4000;

/** Everyone in the account who has screenshots, the latest first. */
export async function listCharacters() {
  const { id } = await requireUser();
  const { results } = await env.ACCOUNTS.prepare(
    `SELECT id, name FROM (
       SELECT id, key, name,
         (SELECT max(taken) FROM screenshot_events
          WHERE character_id = characters.id) AS latest
       FROM characters WHERE user_id = ?)
     WHERE latest IS NOT NULL ORDER BY latest DESC, key`,
  )
    .bind(id)
    .all<ScreenshotCharacter>();
  return results;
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
  const list = await env.ACCOUNTS.prepare(
    `SELECT json_group_array(json_array(
         taken, kind, title, hash, number, value, width, height)) AS list
     FROM (
       SELECT taken, kind, title, hash, number, value, width, height
       FROM screenshot_events JOIN screenshots USING (user_id, hash)
       WHERE character_id =
           (SELECT id FROM characters WHERE id = ? AND user_id = ?)
         ${after ? "AND (taken, kind, title, hash) < (?, ?, ?, ?)" : ""}
       ORDER BY taken DESC, kind DESC, title DESC, hash DESC LIMIT ?)`,
  )
    .bind(character, id, ...(after ?? []), pageSize)
    .first<string>("list");
  return { list: list ?? "[]", pageSize };
}

/** Where a picture is kept, which is under whoever it belongs to. */
const pictureKeys = (user: string, hash: string) => [
  `${user}/${hash}.webp`,
  `${user}/${hash}-thumb.webp`,
];

/** Deletes a picture, whatever it was taken for. */
export async function removeScreenshot(hash: string) {
  const { id } = await requireUser();
  // First, as it can be tried again for as long as it is listed.
  await env.SCREENSHOTS.delete(pictureKeys(id, hash));
  await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare(
      "DELETE FROM screenshots WHERE user_id = ? AND hash = ?",
    ).bind(id, hash),
    // Whoever was only kept for their screenshots goes with the last one.
    env.ACCOUNTS.prepare(
      `DELETE FROM characters WHERE user_id = ?
         AND NOT EXISTS
           (SELECT 1 FROM exports WHERE character_id = characters.id)
         AND NOT EXISTS
           (SELECT 1 FROM screenshot_events WHERE character_id = characters.id)`,
    ).bind(id),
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
  const picture = user && (await env.SCREENSHOTS.get(`${user.id}/${file}`));
  if (!picture)
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  return new Response(picture.body, {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(picture.size),
      "X-Content-Type-Options": "nosniff",
      // It never changes, but the browser may only use its copy for as long as
      // the same person is logged in, which the cookie tells it.
      "Cache-Control": "private, max-age=31536000, immutable",
      Vary: "Cookie",
    },
  });
}
