import { and, desc, eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { apiTokens } from "../../db/schema.ts";
import { refusal } from "../../monitoring/faults.ts";
import { hashSecret, newSecret } from "../../shared/secrets.ts";
import { loadAnswers } from "../planner/answers.server.ts";
import { maxApiTokens, type ApiToken } from "./api-tokens.ts";

type Database = Pick<
  DrizzleD1Database<Record<string, unknown>>,
  "select" | "insert" | "update" | "delete" | "batch"
>;

const tokenPrefix = "osrskit_";
const maxCharacterLength = 60;
/** Minimum interval between `last_used` updates so read traffic stays light on D1 writes. */
export const tokenLastUsedIntervalMs = 15 * 60_000;

/** Generates a 256-bit random personal API token. */
export const generateApiToken = () => tokenPrefix + newSecret();

/** SHA-256 hash of a raw API token (base64url), stored in D1 instead of plaintext. */
export const hashApiToken = hashSecret;

/** Reusable query listing a user's API tokens (metadata only; hashes are never exposed). */
export function apiTokensQuery(database: Database, userId: string) {
  return database
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      created: apiTokens.created,
      lastUsed: apiTokens.lastUsed,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.created));
}

export async function listApiTokens(
  database: Database,
  userId: string,
): Promise<ApiToken[]> {
  return apiTokensQuery(database, userId);
}

/** Creates a hashed API token if the user is under the per-account cap. */
export async function insertApiToken(
  database: Database,
  {
    userId,
    name,
    token,
    id = crypto.randomUUID(),
    now = Date.now(),
  }: {
    userId: string;
    name: string;
    token: string;
    id?: string;
    now?: number;
  },
) {
  const tokenHash = await hashApiToken(token);
  const { meta } = await database.insert(apiTokens).select(
    sql`SELECT ${id}, ${userId}, ${name}, ${tokenHash}, ${now}, NULL
      WHERE (SELECT count(*) FROM ${apiTokens} WHERE ${apiTokens.userId} = ${userId}) < ${maxApiTokens}`,
  );
  if (!meta.changes) throw refusal("Too many tokens");
  return { id, name, created: now, lastUsed: null } satisfies ApiToken;
}

/** Deletes a token belonging to `userId`. */
export async function deleteApiTokenById(
  database: Database,
  { userId, id }: { userId: string; id: string },
) {
  await database
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)));
}

/**
 * Authenticates a hashed token via an indexed read, and only writes `last_used`
 * when it has never been recorded or is older than `tokenLastUsedIntervalMs`.
 */
export async function authenticateApiToken(
  database: Database,
  tokenHash: string,
  now = Date.now(),
): Promise<string | null> {
  const [found] = await database
    .select({ userId: apiTokens.userId, lastUsed: apiTokens.lastUsed })
    .from(apiTokens)
    .where(eq(apiTokens.tokenHash, tokenHash))
    .limit(1);
  if (!found) return null;
  if (
    found.lastUsed === null ||
    now - found.lastUsed >= tokenLastUsedIntervalMs
  ) {
    await database
      .update(apiTokens)
      .set({ lastUsed: now })
      .where(eq(apiTokens.tokenHash, tokenHash));
  }
  return found.userId;
}

function jsonNoStore(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function extractBearerToken(request: Request): string | undefined {
  const header = request.headers.get("Authorization");
  if (!header) return undefined;
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(header);
  return match?.[1];
}

/**
 * Pure read-only HTTP handler for `GET /api/planner/answers?character=<name>`.
 * Authenticates via `Authorization: Bearer <token>`, enforces per-token rate
 * limiting, and returns only answers belonging to the token owner's saved character.
 */
export async function servePlannerAnswers(
  request: Request,
  {
    database,
    checkLimit,
    now = Date.now,
  }: {
    database: Database;
    checkLimit: (key: string) => Promise<boolean>;
    now?: () => number;
  },
): Promise<Response> {
  const rawToken = extractBearerToken(request);
  if (!rawToken) {
    return jsonNoStore({ error: "unauthorized" }, 401);
  }
  const tokenHash = await hashApiToken(rawToken);
  const allowed = await checkLimit("api:" + tokenHash);
  if (!allowed) {
    return jsonNoStore({ error: "rate-limited" }, 429);
  }
  const userId = await authenticateApiToken(database, tokenHash, now());
  if (!userId) {
    return jsonNoStore({ error: "unauthorized" }, 401);
  }

  const url = new URL(request.url);
  const character = url.searchParams.get("character")?.trim() ?? "";
  if (!character || character.length > maxCharacterLength) {
    return jsonNoStore({ error: "invalid-character" }, 400);
  }

  const answers = await loadAnswers(database, { userId, character });
  if (!answers) {
    return jsonNoStore({ error: "not-saved" }, 404);
  }
  return jsonNoStore({ character, answers }, 200);
}
