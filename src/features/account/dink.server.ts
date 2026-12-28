import { env } from "cloudflare:workers";
import { and, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import {
  characters,
  db,
  screenshotEvents,
  screenshots,
  webhooks,
} from "../../db";
import { refusal } from "../../monitoring/faults";
import { recovered, reportOutage } from "../../monitoring/report.server";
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
  const database = db();
  const room = sql`(SELECT count(*) FROM ${webhooks}
    JOIN ${characters} ON ${characters.id} = ${webhooks.characterId}
    WHERE ${characters.userId} = ${user.id}) < ${maxWebhooks}`;
  await database.batch([
    database
      .insert(characters)
      .select(
        sql`SELECT ${crypto.randomUUID()}, ${user.id}, ${key}, ${name} WHERE ${room}`,
      )
      .onConflictDoNothing(),
    database
      .insert(webhooks)
      .select(
        sql`SELECT ${characters.id}, ${newSecret()}, ${zone}, NULL, NULL, NULL
          FROM ${characters}
          WHERE ${characters.userId} = ${user.id} AND ${characters.key} = ${key} AND ${room}`,
      )
      .onConflictDoNothing(),
  ]);
  const account = await describe(user);
  if (!account.webhooks.some((webhook) => nameKey(webhook.name) === key))
    throw refusal("Too many webhooks");
  return account;
}

/** Stops a character's link from working. Their screenshots stay. */
export async function removeWebhook(id: string) {
  const user = await requireUser();
  const database = db();
  await database.batch([
    database
      .delete(webhooks)
      .where(
        sql`${webhooks.characterId} = (SELECT ${characters.id} FROM ${characters} WHERE ${characters.id} = ${id} AND ${characters.userId} = ${user.id})`,
      ),
    database
      .delete(characters)
      .where(
        and(eq(characters.id, id), eq(characters.userId, user.id), unused),
      ),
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

export async function receiveDink(token: string, request: Request) {
  const database = db();
  const [webhook] = await database
    .select({
      user: characters.userId,
      key: characters.key,
      zone: webhooks.zone,
      account: webhooks.account,
      received: webhooks.received,
    })
    .from(webhooks)
    .innerJoin(characters, eq(characters.id, webhooks.characterId))
    .where(eq(webhooks.token, token))
    .limit(1);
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
      await database
        .update(webhooks)
        .set({ other: player.slice(0, 12) })
        .where(eq(webhooks.token, token));
    return answer(204);
  }
  await database
    .update(webhooks)
    .set({
      received: now,
      account: sql`coalesce(${webhooks.account}, ${account ?? null})`,
      other: null,
    })
    .where(eq(webhooks.token, token));
  const file = body.file;
  if (!file || !events.length) return answer(204);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const size = pictureSize(bytes);
  if (!size) return answer(400, "Not a picture");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const sent = sql`SELECT count(*) FROM ${screenshots}
    WHERE ${screenshots.userId} = ${user} AND ${screenshots.dink} = 1`;
  const [known] = await database
    .select({
      sent: sql<number>`(${sent})`,
      saved: sql<number>`EXISTS (SELECT 1 FROM ${screenshots}
        WHERE ${screenshots.userId} = ${user} AND ${screenshots.hash} = ${hash})`,
    })
    .from(sql`(SELECT 1)`);
  const keys = pictureKeys(user, hash);
  const statements: BatchItem<"sqlite">[] = [];
  if (!known?.saved) {
    if (known && known.sent >= maxSent) return answer(204);
    const pictures = await convertPicture(file).catch((error) => {
      // Such as when this month's free ones are used up.
      reportOutage("picture-conversion", error, {
        surface: "handled",
        operation: "convertPicture",
      });
      console.error("Could not convert a picture", error);
    });
    if (pictures) recovered("picture-conversion");
    // Dink soon gives up, so it is kept as it came for a converter to do later.
    if (pictures) await storePictures(keys, pictures);
    else
      await env.SCREENSHOTS.put(originalKey(user, hash), bytes, {
        httpMetadata: { contentType: size.type },
      });
    const { width, height } = pictures ?? size;
    statements.push(
      // Checked again, as others may have come in or the link may be gone.
      database
        .insert(screenshots)
        .select(
          sql`SELECT ${user}, ${hash}, ${width}, ${height}, 1, 0, NULL, NULL, ${pictures ? null : now}
            FROM ${webhooks}
            WHERE ${webhooks.token} = ${token} AND (${sent}) < ${maxSent}`,
        )
        .onConflictDoNothing(),
    );
  }
  const taken = timeIn(zone, now);
  const [first, ...rest]: BatchItem<"sqlite">[] = [
    ...statements,
    // Two things at once can be the same picture, and so can a second try.
    ...events.map(({ kind, title, number, value, tier }) =>
      database.insert(screenshotEvents).select(
        sql`SELECT ${webhooks.characterId}, ${kind}, ${taken}, ${title},
            ${user}, ${hash}, ${number}, ${value}, ${tier}
          FROM ${webhooks}
          WHERE ${webhooks.token} = ${token}
            AND EXISTS (SELECT 1 FROM ${screenshots}
              WHERE ${screenshots.userId} = ${user} AND ${screenshots.hash} = ${hash})
            AND NOT EXISTS (SELECT 1 FROM ${screenshotEvents}
              WHERE ${screenshotEvents.userId} = ${user}
                AND ${screenshotEvents.hash} = ${hash}
                AND ${screenshotEvents.characterId} = ${webhooks.characterId}
                AND ${screenshotEvents.kind} = ${kind}
                AND ${screenshotEvents.title} = ${title})`,
      ),
    ),
    database
      .select({ exists: sql<number>`1` })
      .from(screenshots)
      .where(and(eq(screenshots.userId, user), eq(screenshots.hash, hash))),
  ];
  const results = await database.batch([first, ...rest]);
  // Nothing lists it, so nothing could delete it later.
  const existsRows = results.at(-1) as { exists: number }[];
  if (!existsRows.length) await env.SCREENSHOTS.delete(keys);
  return answer(204);
}
