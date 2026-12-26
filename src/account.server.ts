import { env } from "cloudflare:workers";
import {
  deleteCookie,
  getCookie,
  getRequestHeader,
  getRequestUrl,
  setCookie,
  setResponseHeader,
} from "@tanstack/react-start/server";
import type { Account } from "./account";
import { returnUrl, type SavedExport } from "./account-sync";
import { parseExport } from "./export-file";
import { nameKey } from "./players";
import type { SharedExport } from "./shares";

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
const newSecret = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (text: string) =>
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
        code_challenge: await hash(login.verifier),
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
      ).bind(await hash(token), id, now + sessionSeconds * 1000),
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

/** Who is logged in, if anyone. */
async function currentUser() {
  setResponseHeader("Cache-Control", "no-store");
  const token = readCookie("session");
  if (!token) return null;
  return env.ACCOUNTS.prepare(
    `SELECT users.id, users.name FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ? AND sessions.expires > ?`,
  )
    .bind(await hash(token), Date.now())
    .first<User>();
}
async function requireUser() {
  const user = await currentUser();
  if (!user) throw Error("Not logged in");
  await limit(user.id);
  return user;
}

async function describe({ id, name }: User): Promise<Account> {
  const { results } = await env.ACCOUNTS.prepare(
    `SELECT character, modified FROM exports
     WHERE user_id = ? ORDER BY character_key`,
  )
    .bind(id)
    .all<SavedExport>();
  return { name, characters: results };
}

/** Who is logged in and what they saved, or null. */
export async function readAccount() {
  const user = await currentUser();
  return user && describe(user);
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
  if (text.length > maxLength) throw Error("Export too large");
  // Throws, so that nothing else can be kept here.
  const { character } = parseExport(text);
  if (typeof character !== "string" || !character.trim())
    throw Error("The export does not say whose it is");
  if (character.length > 60) throw Error("Name too long");
  const key = nameKey(character);
  if (add) {
    const { meta } = await env.ACCOUNTS.prepare(
      `INSERT INTO exports (user_id, character_key, character, modified, text)
       SELECT ?1, ?2, ?3, ?4, ?5
       WHERE (SELECT count(*) FROM exports
              WHERE user_id = ?1 AND character_key <> ?2) < ?6
       ON CONFLICT DO UPDATE SET
         character = excluded.character,
         modified = excluded.modified,
         text = excluded.text
       WHERE excluded.modified > exports.modified`,
    )
      .bind(user.id, key, character, modified, text, maxCharacters)
      .run();
    const account = await describe(user);
    if (
      !meta.changes &&
      !account.characters.some((saved) => nameKey(saved.character) === key)
    )
      throw Error("Too many characters");
    return account;
  }
  await env.ACCOUNTS.prepare(
    `UPDATE exports SET character = ?, modified = ?, text = ?
     WHERE user_id = ? AND character_key = ? AND modified < ?`,
  )
    .bind(character, modified, text, user.id, key, modified)
    .run();
  return describe(user);
}

/** A character's saved export, or null if there is none. */
export async function readExport(character: string) {
  const { id } = await requireUser();
  return env.ACCOUNTS.prepare(
    "SELECT text, modified FROM exports WHERE user_id = ? AND character_key = ?",
  )
    .bind(id, nameKey(character))
    .first<SharedExport>();
}

export async function removeExport(character: string) {
  const user = await requireUser();
  await env.ACCOUNTS.prepare(
    "DELETE FROM exports WHERE user_id = ? AND character_key = ?",
  )
    .bind(user.id, nameKey(character))
    .run();
  return describe(user);
}

/** Logs out this browser. */
export async function endSession() {
  const token = readCookie("session");
  if (token)
    await env.ACCOUNTS.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await hash(token))
      .run();
  clearCookie("session");
}

/** Deletes the account with all that is saved to it, and logs out everywhere. */
export async function removeAccount() {
  const { id } = await requireUser();
  // Its sessions and exports go with it.
  await env.ACCOUNTS.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
  clearCookie("session");
}
