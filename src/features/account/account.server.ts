import { env } from "cloudflare:workers";
import {
  deleteCookie,
  getCookie,
  getRequestHeader,
  getRequestUrl,
  setCookie,
  setResponseHeader,
} from "@tanstack/react-start/server";
import type { Account, Webhook } from "./account";
import { returnUrl, type SavedExport } from "./account-sync";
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
type Login = { state: string; verifier: string; to: string };

const redirect = (location: string) =>
  new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
/** Has to be listed in the Discord application, for each origin. */
const callbackUrl = () => getRequestUrl().origin + "/auth/callback";

async function limit(key: string) {
  const { success } = await env.ACCOUNT_LIMIT.limit({ key });
  if (!success) throw Error("Too many requests");
}

/** Sends the visitor to Discord, which only tells the site who they are. */
export async function startLogin() {
  const url = getRequestUrl();
  const login: Login = {
    state: newSecret(),
    verifier: newSecret(),
    to: returnUrl(url.searchParams.get("to"), url.origin),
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
  if (!response.ok)
    throw Error(`Discord answered ${response.status} to ${path}`);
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
    if (!kept) throw Error("The login took too long or was not started here");
    const login: Login = JSON.parse(kept);
    to = returnUrl(login.to, getRequestUrl().origin);
    if (searchParams.get("state") !== login.state)
      throw Error("Another login was started here");
    // They pressed Cancel.
    if (searchParams.get("error") === "access_denied") return redirect(to);
    const code = searchParams.get("code");
    if (!code) throw Error("Discord sent no code");
    await limit(getRequestHeader("CF-Connecting-IP") ?? "");
    const { id, name } = await discordUser(code, login.verifier);
    const token = newSecret();
    const now = Date.now();
    await env.ACCOUNTS.batch([
      env.ACCOUNTS.prepare(
        `INSERT INTO users (id, name) VALUES (?, ?)
         ON CONFLICT DO UPDATE SET name = excluded.name`,
      ).bind(id, name),
      env.ACCOUNTS.prepare("DELETE FROM sessions WHERE expires <= ?").bind(now),
      env.ACCOUNTS.prepare(
        "INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)",
      ).bind(await hashSecret(token), id, now + sessionSeconds * 1000),
    ]);
    writeCookie("session", token, sessionSeconds);
    return redirect(to + "#logged-in");
  } catch (error) {
    console.error("Login failed", error);
    return redirect(to + "#login-failed");
  }
}

// ---------- The account ----------

type User = { id: string; name: string };

/** Whether nothing is kept for a character anymore, so that they can go too. */
export const unused = `NOT EXISTS
    (SELECT 1 FROM exports WHERE character_id = characters.id)
  AND NOT EXISTS
    (SELECT 1 FROM screenshot_events WHERE character_id = characters.id)
  AND NOT EXISTS
    (SELECT 1 FROM webhooks WHERE character_id = characters.id)`;

/** Whose session this browser has, if any. */
export async function sessionUser() {
  const token = readCookie("session");
  if (!token) return null;
  return env.ACCOUNTS.prepare(
    `SELECT users.id, users.name FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ? AND sessions.expires > ?`,
  )
    .bind(await hashSecret(token), Date.now())
    .first<User>();
}
/** Who is logged in, for an answer that is not kept. */
async function currentUser() {
  setResponseHeader("Cache-Control", "no-store");
  return sessionUser();
}
/** `purpose` is for what is counted apart from everything else they do. */
export async function requireUser(purpose = "") {
  const user = await currentUser();
  if (!user) throw Error("Not logged in");
  await limit(purpose + user.id);
  return user;
}

export async function describe({ id, name }: User): Promise<Account> {
  const [{ results }, webhooks, added] = await env.ACCOUNTS.batch([
    // The latest of their past names first, each once.
    env.ACCOUNTS.prepare(
      `SELECT name AS character, modified,
       (SELECT json_group_array(name) FROM
         (SELECT name FROM past_names
          WHERE character_id = characters.id AND key <> characters.key
          GROUP BY key ORDER BY max(until) DESC)) AS past
     FROM characters JOIN exports ON character_id = id
     WHERE user_id = ? ORDER BY key`,
    ).bind(id),
    env.ACCOUNTS.prepare(
      `SELECT id, name, token, received, other FROM webhooks
       JOIN characters ON id = character_id WHERE user_id = ? ORDER BY key`,
    ).bind(id),
    env.ACCOUNTS.prepare(
      `SELECT
         (SELECT count(*) FROM screenshots
          WHERE user_id = ?1 AND dink = 1) AS sent,
         (SELECT count(*) FROM screenshots
          WHERE user_id = ?1 AND uploaded = 1) AS uploaded`,
    ).bind(id),
  ]);
  return {
    name,
    webhooks: webhooks.results as Webhook[],
    ...(added.results as { sent: number; uploaded: number }[])[0],
    characters: (results as (SavedExport & { past: string })[]).map(
      (saved) => ({
        ...saved,
        past: JSON.parse(saved.past),
      }),
    ),
  };
}

/** Who is logged in and what they saved, or null. */
export async function readAccount() {
  const user = await currentUser();
  return user && describe(user);
}

/** Whose export it is. Throws for anything else, so that it cannot be kept. */
function ownerOf(text: string) {
  if (text.length > maxLength) throw Error("Export too large");
  const { character } = parseExport(text);
  if (typeof character !== "string" || !character.trim())
    throw Error("The export does not say whose it is");
  if (character.length > 60) throw Error("Name too long");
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
  if (add) {
    // Someone new only if there is room for them.
    const room = `(SELECT count(*) FROM characters
      JOIN exports ON character_id = id
      WHERE user_id = ?1 AND key <> ?2) < ?3`;
    const [, { meta }] = await env.ACCOUNTS.batch([
      env.ACCOUNTS.prepare(
        `INSERT INTO characters (id, user_id, key, name)
         SELECT ?4, ?1, ?2, ?5 WHERE ${room}
         ON CONFLICT (user_id, key) DO UPDATE SET name = excluded.name`,
      ).bind(user.id, key, maxCharacters, crypto.randomUUID(), name),
      env.ACCOUNTS.prepare(
        `INSERT INTO exports (character_id, modified, text)
         SELECT id, ?4, ?5 FROM characters
         WHERE user_id = ?1 AND key = ?2 AND ${room}
         ON CONFLICT DO UPDATE SET
           modified = excluded.modified,
           text = excluded.text
         WHERE excluded.modified > exports.modified`,
      ).bind(user.id, key, maxCharacters, modified, text),
    ]);
    const account = await describe(user);
    if (
      !meta.changes &&
      !account.characters.some((saved) => nameKey(saved.character) === key)
    )
      throw Error("Too many characters");
    return account;
  }
  const older = `(SELECT id FROM characters JOIN exports ON character_id = id
    WHERE user_id = ?1 AND key = ?2 AND modified < ?3)`;
  await env.ACCOUNTS.batch([
    // It can be spelled another way now, such as with a capital.
    env.ACCOUNTS.prepare(
      `UPDATE characters SET name = ?4 WHERE id = ${older}`,
    ).bind(user.id, key, modified, name),
    env.ACCOUNTS.prepare(
      `UPDATE exports SET modified = ?3, text = ?4 WHERE character_id = ${older}`,
    ).bind(user.id, key, modified, text),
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
  const { results } = await env.ACCOUNTS.prepare(
    "SELECT id, key FROM characters WHERE user_id = ? AND key IN (?, ?)",
  )
    .bind(user.id, nameKey(from), key)
    .all<{ id: string; key: string }>();
  if (results.some((character) => character.key === key))
    throw Error("That name is already saved");
  if (!results.length) throw Error("Not saved");
  const [{ id }] = results;
  // All of it or nothing.
  await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare(
      `INSERT INTO past_names (character_id, key, until, name)
       SELECT id, key, ?, name FROM characters WHERE id = ?`,
    ).bind(modified, id),
    env.ACCOUNTS.prepare(
      "UPDATE characters SET key = ?, name = ? WHERE id = ?",
    ).bind(key, name, id),
    env.ACCOUNTS.prepare(
      "UPDATE exports SET modified = ?, text = ? WHERE character_id = ?",
    ).bind(modified, text, id),
  ]);
  return describe(user);
}

/** A character's saved export, or null if there is none. */
export async function readExport(character: string) {
  const { id } = await requireUser();
  return env.ACCOUNTS.prepare(
    `SELECT text, modified FROM exports
     JOIN characters ON id = character_id WHERE user_id = ? AND key = ?`,
  )
    .bind(id, nameKey(character))
    .first<SharedExport>();
}

export async function removeExport(character: string) {
  const user = await requireUser();
  const key = nameKey(character);
  await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare(
      `DELETE FROM exports WHERE character_id =
         (SELECT id FROM characters WHERE user_id = ? AND key = ?)`,
    ).bind(user.id, key),
    // Their screenshots are not part of the export, and would go with them.
    env.ACCOUNTS.prepare(
      `DELETE FROM characters WHERE user_id = ? AND key = ? AND ${unused}`,
    ).bind(user.id, key),
  ]);
  return describe(user);
}

/** Logs out this browser. */
export async function endSession() {
  const token = readCookie("session");
  if (token)
    await env.ACCOUNTS.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await hashSecret(token))
      .run();
  clearCookie("session");
}

/**
 * Deletes the account with all that is saved to it, and logs out everywhere.
 * There can be more pictures than one request has time for. It then answers false
 * and has to be asked again. The account is last, so that it always can be.
 */
export async function removeAccount() {
  const { id } = await requireUser();
  // None are listed or added from here on, even if the rest has to wait.
  await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare(
      `DELETE FROM webhooks WHERE character_id IN
         (SELECT id FROM characters WHERE user_id = ?)`,
    ).bind(id),
    env.ACCOUNTS.prepare("DELETE FROM screenshots WHERE user_id = ?").bind(id),
  ]);
  const { objects, truncated } = await env.SCREENSHOTS.list({
    prefix: id + "/",
  });
  if (objects.length)
    await env.SCREENSHOTS.delete(objects.map(({ key }) => key));
  if (truncated) return false;
  // All that is theirs goes with it.
  await env.ACCOUNTS.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
  clearCookie("session");
  return true;
}
