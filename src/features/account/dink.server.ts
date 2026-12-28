import { env } from "cloudflare:workers";
import { describe, newSecret, requireUser, unused } from "./account.server";
import { maxSent, maxWebhooks, readDink, timeIn } from "./dink";
import { nameKey } from "../storage/players";
import { pictureSize } from "../screenshots/picture-size";
import {
  convertPicture,
  originalKey,
  pictureKeys,
  storePictures,
} from "../screenshots/pictures.server";

/** Dink keeps its pictures below 8 MB. The rest is for what it says about them. */
const maxBytes = 9_000_000;

/** Gives a character a link for Dink, unless they have one. */
export async function addWebhook({
  name,
  zone,
}: {
  name: string;
  zone: string;
}) {
  const user = await requireUser();
  const key = nameKey(name);
  const room = `(SELECT count(*) FROM webhooks
    JOIN characters ON id = character_id WHERE user_id = ?1) < ?3`;
  await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare(
      `INSERT INTO characters (id, user_id, key, name)
       SELECT ?4, ?1, ?2, ?5 WHERE ${room} ON CONFLICT DO NOTHING`,
    ).bind(user.id, key, maxWebhooks, crypto.randomUUID(), name),
    env.ACCOUNTS.prepare(
      `INSERT INTO webhooks (character_id, token, zone)
       SELECT id, ?4, ?5 FROM characters
       WHERE user_id = ?1 AND key = ?2 AND ${room} ON CONFLICT DO NOTHING`,
    ).bind(user.id, key, maxWebhooks, newSecret(), zone),
  ]);
  const account = await describe(user);
  if (!account.webhooks.some((webhook) => nameKey(webhook.name) === key))
    throw Error("Too many webhooks");
  return account;
}

/** Stops a character's link from working. Their screenshots stay. */
export async function removeWebhook(id: string) {
  const user = await requireUser();
  await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare(
      `DELETE FROM webhooks WHERE character_id =
         (SELECT id FROM characters WHERE id = ? AND user_id = ?)`,
    ).bind(id, user.id),
    env.ACCOUNTS.prepare(
      `DELETE FROM characters WHERE id = ? AND user_id = ? AND ${unused}`,
    ).bind(id, user.id),
  ]);
  return describe(user);
}

const answer = (status: number, text?: string) =>
  new Response(text, { status, headers: { "Cache-Control": "no-store" } });

/** What Dink sent, which is only a form when there is a picture. */
async function readBody(request: Request) {
  const type = request.headers.get("Content-Type") ?? "";
  if (type.startsWith("application/json"))
    return { payload: await request.text() };
  try {
    const form = await request.formData();
    const payload = form.get("payload_json");
    const file = form.get("file");
    if (typeof payload === "string")
      return { payload, file: file instanceof File ? file : undefined };
  } catch {
    // Not a form.
  }
}

type Webhook = {
  user: string;
  key: string;
  zone: string;
  account: string | null;
  received: number | null;
};

/**
 * Takes what Dink sends to a character's link. It tries again a few times after
 * any error, so what is only left out counts as a success.
 */
export async function receiveDink(token: string, request: Request) {
  const webhook = await env.ACCOUNTS.prepare(
    `SELECT user_id AS user, key, zone, account, received FROM webhooks
     JOIN characters ON id = character_id WHERE token = ?`,
  )
    .bind(token)
    .first<Webhook>();
  if (!webhook) return answer(404, "Not found");
  const { user, zone } = webhook;
  const { success } = await env.ACCOUNT_LIMIT.limit({ key: "dink:" + token });
  if (!success) return answer(429, "Too many requests");
  const length = request.headers.get("Content-Length");
  if (!length || Number(length) > maxBytes) return answer(413, "Too large");

  const now = Date.now();
  const body = await readBody(request);
  const message = body && readDink(body.payload);
  if (!message) return answer(400, "Not from Dink");
  const { player, account, events } = message;
  // It sends everyone who plays with the same settings to all of the links.
  if (
    webhook.account
      ? account !== webhook.account
      : nameKey(player) !== webhook.key
  ) {
    if (!webhook.received)
      await env.ACCOUNTS.prepare(
        "UPDATE webhooks SET other = ? WHERE token = ?",
      )
        .bind(player.slice(0, 12), token)
        .run();
    return answer(204);
  }
  await env.ACCOUNTS.prepare(
    `UPDATE webhooks SET received = ?, account = coalesce(account, ?), other = NULL
     WHERE token = ?`,
  )
    .bind(now, account ?? null, token)
    .run();
  const file = body.file;
  if (!file || !events.length) return answer(204);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const size = pictureSize(bytes);
  if (!size) return answer(400, "Not a picture");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const sent =
    "SELECT count(*) FROM screenshots WHERE user_id = ?1 AND dink = 1";
  const known = await env.ACCOUNTS.prepare(
    `SELECT (${sent}) AS sent, EXISTS
       (SELECT 1 FROM screenshots WHERE user_id = ?1 AND hash = ?2) AS saved`,
  )
    .bind(user, hash)
    .first<{ sent: number; saved: number }>();
  const keys = pictureKeys(user, hash);
  const statements = [];
  if (!known?.saved) {
    if (known && known.sent >= maxSent) return answer(204);
    const pictures = await convertPicture(file).catch((error) => {
      // Such as when this month's free ones are used up.
      console.error("Could not convert a picture", error);
    });
    // Dink soon gives up, so it is kept as it came for a converter to do later.
    if (pictures) await storePictures(keys, pictures);
    else
      await env.SCREENSHOTS.put(originalKey(user, hash), bytes, {
        httpMetadata: { contentType: size.type },
      });
    const { width, height } = pictures ?? size;
    statements.push(
      // Checked again, as others may have come in or the link may be gone.
      env.ACCOUNTS.prepare(
        `INSERT INTO screenshots (user_id, hash, width, height, dink, waiting)
         SELECT ?1, ?2, ?3, ?4, 1, ?7 FROM webhooks
         WHERE token = ?5 AND (${sent}) < ?6 ON CONFLICT DO NOTHING`,
      ).bind(user, hash, width, height, token, maxSent, pictures ? null : now),
    );
  }
  const taken = timeIn(zone, now);
  const results = await env.ACCOUNTS.batch([
    ...statements,
    // Two things at once can be the same picture, and so can a second try.
    ...events.map(({ kind, title, number, value, tier }) =>
      env.ACCOUNTS.prepare(
        `INSERT INTO screenshot_events
           (character_id, kind, taken, title, user_id, hash, number, value, tier)
         SELECT character_id, ?3, ?4, ?5, ?1, ?2, ?6, ?7, ?8 FROM webhooks
         WHERE token = ?9
           AND EXISTS
             (SELECT 1 FROM screenshots WHERE user_id = ?1 AND hash = ?2)
           AND NOT EXISTS
             (SELECT 1 FROM screenshot_events
              WHERE user_id = ?1 AND hash = ?2
                AND character_id = webhooks.character_id
                AND kind = ?3 AND title = ?5)`,
      ).bind(user, hash, kind, taken, title, number, value, tier, token),
    ),
    env.ACCOUNTS.prepare(
      "SELECT 1 FROM screenshots WHERE user_id = ? AND hash = ?",
    ).bind(user, hash),
  ]);
  // Nothing lists it, so nothing could delete it later.
  if (!results.at(-1)!.results.length) await env.SCREENSHOTS.delete(keys);
  return answer(204);
}
