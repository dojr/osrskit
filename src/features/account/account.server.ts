import { env } from "cloudflare:workers";
import { and, asc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import {
  deleteCookie,
  getCookie,
  getRequestHeader,
  getRequestUrl,
  setCookie,
  setResponseHeader,
} from "@tanstack/react-start/server";
import {
  characters,
  db,
  exportsTable,
  pastNames,
  screenshotEvents,
  screenshots,
  sessions,
  users,
  webhooks,
} from "../../db";
import { readSent, refusal, settle } from "../../monitoring/faults";
import {
  reportOutage,
  reportServerError,
} from "../../monitoring/report.server";
import type { Account, Webhook } from "./account";
import { returnUrl } from "./account-sync";
import {
  classifyServerError,
  serverErrorDetail,
} from "../../shared/server-error";
import { parseExport } from "../storage/export-file";
import { nameKey } from "../storage/players";
import type { SharedExport } from "../sharing/shares";

// Several times what a character with everything recorded exports.
const maxLength = 1_000_000;
const maxCharacters = 30;
const sessionSeconds = 90 * 24 * 60 * 60;
/** How long someone can take to log in at Discord. */
const loginSeconds = 10 * 60;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
/** 256 random bits, so that it cannot be guessed. */
export const newSecret = () =>
  base64url(crypto.getRandomValues(new Uint8Array(32)));
export const hashSecret = async (text: string) =>
  base64url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ),
  );

// ---------- Cookies ----------

/**
 * Neither other sites nor scripts can use them. Browsers only take the prefix
 * over HTTPS, where it also keeps other subdomains from setting them.
 */
function cookie(name: "session" | "login") {
  const secure = getRequestUrl().protocol === "https:";
  return {
    name: (secure ? "__Host-" : "") + "osrskit-" + name,
    options: { httpOnly: true, secure, sameSite: "lax", path: "/" } as const,
  };
}
function readCookie(name: Parameters<typeof cookie>[0]) {
  return getCookie(cookie(name).name);
}
function writeCookie(
  name: Parameters<typeof cookie>[0],
  value: string,
  maxAge: number,
) {
  const { name: key, options } = cookie(name);
  setCookie(key, value, { ...options, maxAge });
}
function clearCookie(name: Parameters<typeof cookie>[0]) {
  const { name: key, options } = cookie(name);
  deleteCookie(key, options);
}

// ---------- Logging in with Discord ----------

/** What a login has to come back with, kept in this browser meanwhile. */
const loginSchema = z.object({
  state: z.string(),
  verifier: z.string(),
  to: z.string(),
});
type Login = z.infer<typeof loginSchema>;

const redirect = (location: string) =>
  new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
/** Has to be listed in the Discord application, for each origin. */
const callbackUrl = () => getRequestUrl().origin + "/auth/callback";

async function limit(key: string) {
  const { success } = await env.ACCOUNT_LIMIT.limit({ key });
  if (!success) throw refusal("Too many requests");
}

/** Sends the visitor to Discord, which only tells the site who they are. */
export async function startLogin() {
  const url = getRequestUrl();
  const to = returnUrl(url.searchParams.get("to"), url.origin);
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
    console.error(
      "Login unavailable: Discord OAuth secrets are not configured",
    );
    return redirect(to + "#login-failed");
  }
  try {
    // Check D1 before sending the visitor off to Discord so we don't round-trip
    // through OAuth only to fail when saving the session.
    await db()
      .select({ ok: sql<number>`1` })
      .from(users)
      .limit(1);
  } catch (error) {
    reportServerError(error, {
      surface: "handled",
      operation: "startLogin",
    });
    const info = classifyServerError(error);
    if (info && !info.retryable) {
      console.warn(`Login blocked (${info.code}):`, serverErrorDetail(error));
      return redirect(`${to}#server-error=${info.code}`);
    }
    console.error("Login unavailable: database check failed", error);
    return redirect(to + "#login-failed");
  }
  const login: Login = {
    state: newSecret(),
    verifier: newSecret(),
    to,
  };
  writeCookie("login", JSON.stringify(login), loginSeconds);
  return redirect(
    "https://discord.com/oauth2/authorize?" +
      new URLSearchParams({
        response_type: "code",
        client_id: env.DISCORD_CLIENT_ID,
        scope: "identify",
        redirect_uri: callbackUrl(),
        state: login.state,
        code_challenge: await hashSecret(login.verifier),
        code_challenge_method: "S256",
      }),
  );
}

async function askDiscord<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch("https://discord.com/api/v10" + path, {
    ...init,
    headers: {
      ...init.headers,
      // Discord turns away clients that do not say who they are like this.
      "User-Agent": `DiscordBot (${getRequestUrl().origin}, 1.0)`,
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const error = Error(`Discord answered ${response.status} to ${path}`);
    // It answers 400 to a code that is not from this login or was used before.
    if (response.status === 400) throw settle(error);
    reportOutage(`discord-${response.status}`, error, {
      surface: "handled",
      operation: "askDiscord",
    });
    throw error;
  }
  return response.json();
}

/** Who the code from Discord is for. The token for it is not kept. */
async function discordUser(code: string, verifier: string) {
  const { access_token } = await askDiscord<{ access_token: string }>(
    "/oauth2/token",
    {
      method: "POST",
      headers: {
        Authorization:
          "Basic " +
          btoa(env.DISCORD_CLIENT_ID + ":" + env.DISCORD_CLIENT_SECRET),
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: callbackUrl(),
        code_verifier: verifier,
      }),
    },
  );
  const { id, username, global_name } = await askDiscord<{
    id: string;
    username: string;
    global_name: string | null;
  }>("/users/@me", { headers: { Authorization: "Bearer " + access_token } });
  return { id, name: global_name || username };
}

/** Logs in whoever Discord sent back. The page reads how it went in the hash. */
export async function finishLogin() {
  const { searchParams } = getRequestUrl();
  const kept = readCookie("login");
  clearCookie("login");
  let to = "/storage-log";
  try {
    if (!kept) throw refusal("The login took too long or was not started here");
    const login = readSent(() => loginSchema.parse(JSON.parse(kept)));
    to = returnUrl(login.to, getRequestUrl().origin);
    if (searchParams.get("state") !== login.state)
      throw refusal("Another login was started here");
    // They pressed Cancel.
    if (searchParams.get("error") === "access_denied") return redirect(to);
    const code = searchParams.get("code");
    if (!code) throw refusal("Discord sent no code");
    await limit(getRequestHeader("CF-Connecting-IP") ?? "");
    const { id, name } = await discordUser(code, login.verifier);
    const token = newSecret();
    const now = Date.now();
    const database = db();
    await database.batch([
      database
        .insert(users)
        .values({ id, name })
        .onConflictDoUpdate({
          target: users.id,
          set: { name: sql`excluded.name` },
        }),
      database.delete(sessions).where(lte(sessions.expires, now)),
      database.insert(sessions).values({
        tokenHash: await hashSecret(token),
        userId: id,
        expires: now + sessionSeconds * 1000,
      }),
    ]);
    writeCookie("session", token, sessionSeconds);
    return redirect(to + "#logged-in");
  } catch (error) {
    reportServerError(error, {
      surface: "handled",
      operation: "finishLogin",
    });
    const info = classifyServerError(error);
    if (info && !info.retryable) {
      console.warn(`Login failed (${info.code}):`, serverErrorDetail(error));
      return redirect(`${to}#server-error=${info.code}`);
    }
    console.error("Login failed", error);
    return redirect(to + "#login-failed");
  }
}

// ---------- The account ----------

type User = { id: string; name: string };

/** Whether nothing is kept for a character anymore, so that they can go too. */
export const unused = sql`NOT EXISTS
    (SELECT 1 FROM ${exportsTable} WHERE ${exportsTable.characterId} = ${characters.id})
  AND NOT EXISTS
    (SELECT 1 FROM ${screenshotEvents} WHERE ${screenshotEvents.characterId} = ${characters.id})
  AND NOT EXISTS
    (SELECT 1 FROM ${webhooks} WHERE ${webhooks.characterId} = ${characters.id})`;

/** Whose session this browser has, if any. */
export async function sessionUser(): Promise<User | null> {
  const token = readCookie("session");
  if (!token) return null;
  const [user] = await db()
    .select({ id: users.id, name: users.name })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, await hashSecret(token)),
        gt(sessions.expires, Date.now()),
      ),
    )
    .limit(1);
  return user ?? null;
}
/** Who is logged in, for an answer that is not kept. */
async function currentUser() {
  setResponseHeader("Cache-Control", "no-store");
  return sessionUser();
}
/** `purpose` is for what is counted apart from everything else they do. */
export async function requireUser(purpose = "") {
  const user = await currentUser();
  if (!user) throw refusal("Not logged in");
  await limit(purpose + user.id);
  return user;
}

export async function describe({ id, name }: User): Promise<Account> {
  const database = db();
  const [savedExports, accountWebhooks, added] = await database.batch([
    // The latest of their past names first, each once.
    database
      .select({
        character: characters.name,
        modified: exportsTable.modified,
        past: sql<string>`(SELECT json_group_array(name) FROM
          (SELECT ${pastNames.name} AS name FROM ${pastNames}
           WHERE ${pastNames.characterId} = ${characters.id}
             AND ${pastNames.key} <> ${characters.key}
           GROUP BY ${pastNames.key} ORDER BY max(${pastNames.until}) DESC))`,
      })
      .from(characters)
      .innerJoin(exportsTable, eq(exportsTable.characterId, characters.id))
      .where(eq(characters.userId, id))
      .orderBy(asc(characters.key)),
    database
      .select({
        id: characters.id,
        name: characters.name,
        token: webhooks.token,
        received: webhooks.received,
        other: webhooks.other,
      })
      .from(webhooks)
      .innerJoin(characters, eq(characters.id, webhooks.characterId))
      .where(eq(characters.userId, id))
      .orderBy(asc(characters.key)),
    database
      .select({
        sent: sql<number>`(SELECT count(*) FROM ${screenshots}
          WHERE ${screenshots.userId} = ${id} AND ${screenshots.dink} = 1)`,
        uploaded: sql<number>`(SELECT count(*) FROM ${screenshots}
          WHERE ${screenshots.userId} = ${id} AND ${screenshots.uploaded} = 1)`,
      })
      .from(sql`(SELECT 1)`),
  ]);
  return {
    name,
    webhooks: accountWebhooks satisfies Webhook[],
    ...added[0],
    characters: savedExports.map((saved) => ({
      ...saved,
      past: JSON.parse(saved.past) as string[],
    })),
  };
}

/** Who is logged in and what they saved, or null. */
export async function readAccount() {
  const user = await currentUser();
  return user && describe(user);
}

/** Whose export it is. Throws for anything else, so that it cannot be kept. */
function ownerOf(text: string) {
  if (text.length > maxLength) throw refusal("Export too large");
  const { character } = readSent(() => parseExport(text));
  if (typeof character !== "string" || !character.trim())
    throw refusal("The export does not say whose it is");
  if (character.length > 60) throw refusal("Name too long");
  return { name: character, key: nameKey(character) };
}

/**
 * Saves a character's export in place of the one before, unless that is newer.
 * One that is not saved yet only is if `add` is set, so that a browser that does
 * not know that it was removed cannot bring it back.
 */
export async function saveExport({
  text,
  modified,
  add,
}: SharedExport & { add: boolean }) {
  const user = await requireUser();
  const { name, key } = ownerOf(text);
  const database = db();
  if (add) {
    // Someone new only if there is room for them.
    const room = sql`(SELECT count(*) FROM ${characters}
      JOIN ${exportsTable} ON ${exportsTable.characterId} = ${characters.id}
      WHERE ${characters.userId} = ${user.id} AND ${characters.key} <> ${key}) < ${maxCharacters}`;
    const [, { meta }] = await database.batch([
      database
        .insert(characters)
        .select(
          sql`SELECT ${crypto.randomUUID()}, ${user.id}, ${key}, ${name} WHERE ${room}`,
        )
        .onConflictDoUpdate({
          target: [characters.userId, characters.key],
          set: { name: sql`excluded.name` },
        }),
      database
        .insert(exportsTable)
        .select(
          sql`SELECT ${characters.id}, ${modified}, ${text} FROM ${characters}
            WHERE ${characters.userId} = ${user.id} AND ${characters.key} = ${key} AND ${room}`,
        )
        .onConflictDoUpdate({
          target: exportsTable.characterId,
          set: {
            modified: sql`excluded.modified`,
            text: sql`excluded.text`,
          },
          setWhere: sql`excluded.modified > ${exportsTable.modified}`,
        }),
    ]);
    const account = await describe(user);
    if (
      !meta.changes &&
      !account.characters.some((saved) => nameKey(saved.character) === key)
    )
      throw refusal("Too many characters");
    return account;
  }
  const older = sql`(SELECT ${characters.id} FROM ${characters}
    JOIN ${exportsTable} ON ${exportsTable.characterId} = ${characters.id}
    WHERE ${characters.userId} = ${user.id}
      AND ${characters.key} = ${key}
      AND ${exportsTable.modified} < ${modified})`;
  await database.batch([
    // It can be spelled another way now, such as with a capital.
    database
      .update(characters)
      .set({ name })
      .where(sql`${characters.id} = ${older}`),
    database
      .update(exportsTable)
      .set({ modified, text })
      .where(sql`${exportsTable.characterId} = ${older}`),
  ]);
  return describe(user);
}

/**
 * Gives a saved character the name in this export, which takes the place of the
 * one saved under the name before.
 */
export async function renameCharacter({
  text,
  modified,
  from,
}: SharedExport & { from: string }) {
  const user = await requireUser();
  const { name, key } = ownerOf(text);
  const database = db();
  const results = await database
    .select({ id: characters.id, key: characters.key })
    .from(characters)
    .where(
      and(
        eq(characters.userId, user.id),
        inArray(characters.key, [nameKey(from), key]),
      ),
    );
  if (results.some((character) => character.key === key))
    throw refusal("That name is already saved");
  if (!results.length) throw refusal("Not saved");
  const [{ id }] = results;
  // All of it or nothing.
  await database.batch([
    database.insert(pastNames).select(
      sql`SELECT ${characters.id}, ${characters.key}, ${modified}, ${characters.name}
          FROM ${characters} WHERE ${characters.id} = ${id}`,
    ),
    database.update(characters).set({ key, name }).where(eq(characters.id, id)),
    database
      .update(exportsTable)
      .set({ modified, text })
      .where(eq(exportsTable.characterId, id)),
  ]);
  return describe(user);
}

/** A character's saved export, or null if there is none. */
export async function readExport(
  character: string,
): Promise<SharedExport | null> {
  const { id } = await requireUser();
  const [saved] = await db()
    .select({ text: exportsTable.text, modified: exportsTable.modified })
    .from(exportsTable)
    .innerJoin(characters, eq(characters.id, exportsTable.characterId))
    .where(
      and(eq(characters.userId, id), eq(characters.key, nameKey(character))),
    )
    .limit(1);
  return saved ?? null;
}

export async function removeExport(character: string) {
  const user = await requireUser();
  const key = nameKey(character);
  const database = db();
  await database.batch([
    database
      .delete(exportsTable)
      .where(
        sql`${exportsTable.characterId} = (SELECT ${characters.id} FROM ${characters} WHERE ${characters.userId} = ${user.id} AND ${characters.key} = ${key})`,
      ),
    // Their screenshots are not part of the export, and would go with them.
    database
      .delete(characters)
      .where(
        and(eq(characters.userId, user.id), eq(characters.key, key), unused),
      ),
  ]);
  return describe(user);
}

/** Logs out this browser. */
export async function endSession() {
  const token = readCookie("session");
  if (token)
    await db()
      .delete(sessions)
      .where(eq(sessions.tokenHash, await hashSecret(token)));
  clearCookie("session");
}

/**
 * Deletes the account with all that is saved to it, and logs out everywhere.
 * There can be more pictures than one request has time for. It then answers false
 * and has to be asked again. The account is last, so that it always can be.
 */
export async function removeAccount() {
  const { id } = await requireUser();
  const database = db();
  // None are listed or added from here on, even if the rest has to wait.
  await database.batch([
    database
      .delete(webhooks)
      .where(
        inArray(
          webhooks.characterId,
          database
            .select({ id: characters.id })
            .from(characters)
            .where(eq(characters.userId, id)),
        ),
      ),
    database.delete(screenshots).where(eq(screenshots.userId, id)),
  ]);
  const { objects, truncated } = await env.SCREENSHOTS.list({
    prefix: id + "/",
  });
  if (objects.length)
    await env.SCREENSHOTS.delete(objects.map(({ key }) => key));
  if (truncated) return false;
  // All that is theirs goes with it.
  await database.delete(users).where(eq(users.id, id));
  clearCookie("session");
  return true;
}
