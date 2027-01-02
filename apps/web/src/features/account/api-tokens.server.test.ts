import assert from "node:assert/strict";
import { test } from "node:test";
import { drizzle } from "drizzle-orm/d1";
import { d1Shim, migratedDb } from "../../db/testing.ts";
import { storeAnswers } from "../planner/answers.server.ts";
import { maxApiTokens } from "./api-tokens.ts";
import {
  deleteApiTokenById,
  generateApiToken,
  hashApiToken,
  insertApiToken,
  listApiTokens,
  servePlannerAnswers,
  tokenLastUsedIntervalMs,
} from "./api-tokens-db.server.ts";

function setup() {
  const sqlite = migratedDb();
  sqlite.exec(`
    INSERT INTO users (id, name) VALUES ('u1', 'Alice'), ('u2', 'Bob');
    INSERT INTO characters (id, user_id, key, name)
      VALUES ('c1', 'u1', 'iron al', 'Iron Al'), ('c2', 'u2', 'iron al', 'Iron Al');
    INSERT INTO exports (character_id, modified, text) VALUES ('c1', 1, '{}');`);
  return { sqlite, database: drizzle(d1Shim(sqlite)) };
}

test("stores only hashed tokens, enforces per-account cap, and checks ownership on revoke", async () => {
  const { sqlite, database } = setup();
  const createdIds: string[] = [];

  for (let i = 0; i < maxApiTokens; i++) {
    const raw = generateApiToken();
    assert.ok(raw.startsWith("osrskit_"));
    const record = await insertApiToken(database, {
      userId: "u1",
      name: `Token ${i + 1}`,
      token: raw,
      now: 1_000 + i,
    });
    createdIds.push(record.id);

    // Raw token must never be stored in D1.
    const row = sqlite
      .prepare("SELECT token_hash FROM api_tokens WHERE id = ?")
      .get(record.id) as { token_hash: string };
    assert.notEqual(row.token_hash, raw);
    assert.equal(row.token_hash, await hashApiToken(raw));
  }

  // Cap enforced
  await assert.rejects(
    insertApiToken(database, {
      userId: "u1",
      name: "One too many",
      token: generateApiToken(),
    }),
    { message: "Too many tokens" },
  );

  // Another user cannot revoke Alice's token.
  await deleteApiTokenById(database, { userId: "u2", id: createdIds[0] });
  assert.equal((await listApiTokens(database, "u1")).length, maxApiTokens);

  // Alice can revoke her own token and then create another.
  await deleteApiTokenById(database, { userId: "u1", id: createdIds[0] });
  assert.equal((await listApiTokens(database, "u1")).length, maxApiTokens - 1);
  await insertApiToken(database, {
    userId: "u1",
    name: "Replacement",
    token: generateApiToken(),
  });
  assert.equal((await listApiTokens(database, "u1")).length, maxApiTokens);
});

test("servePlannerAnswers enforces Bearer auth, rate limits, ownership, and records lastUsed", async () => {
  const { database } = setup();
  const aliceToken = generateApiToken();
  const bobToken = generateApiToken();
  const created = await insertApiToken(database, {
    userId: "u1",
    name: "Alice MCP",
    token: aliceToken,
    now: 1_000,
  });
  await insertApiToken(database, {
    userId: "u2",
    name: "Bob MCP",
    token: bobToken,
    now: 1_000,
  });

  await storeAnswers(database, { userId: "u1", character: "Iron Al" }, [
    { about: "item", id: 4151, answer: { plan: "keep", why: "Main melee" } },
    { about: "deathpileHours", answer: 2 },
  ]);

  const seenLimitKeys: string[] = [];
  let allowLimit = true;
  let clock = 5_000;
  const call = (url: string, token?: string) =>
    servePlannerAnswers(
      new Request(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }),
      {
        database,
        checkLimit: async (key) => {
          seenLimitKeys.push(key);
          return allowLimit;
        },
        now: () => clock,
      },
    );

  // Missing auth -> 401
  const noAuth = await call("https://osrskit.test/api/planner/answers?character=Iron%20Al");
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.headers.get("Cache-Control"), "no-store");

  // Unknown token -> 401
  const badAuth = await call(
    "https://osrskit.test/api/planner/answers?character=Iron%20Al",
    "osrskit_wrong",
  );
  assert.equal(badAuth.status, 401);

  // Rate-limited -> 429, and rate-limit key hashes the token (never raw secret)
  allowLimit = false;
  const limited = await call(
    "https://osrskit.test/api/planner/answers?character=Iron%20Al",
    aliceToken,
  );
  assert.equal(limited.status, 429);
  assert.ok(!seenLimitKeys.some((key) => key.includes(aliceToken)));
  allowLimit = true;

  // Missing character param -> 400
  const missingChar = await call(
    "https://osrskit.test/api/planner/answers",
    aliceToken,
  );
  assert.equal(missingChar.status, 400);

  // Bob cannot read Alice's saved character (Bob has no saved export for Iron Al) -> 404
  const crossUser = await call(
    "https://osrskit.test/api/planner/answers?character=Iron%20Al",
    bobToken,
  );
  assert.equal(crossUser.status, 404);

  // Alice gets her saved answers -> 200 and lastUsed is updated
  const ok = await call(
    "https://osrskit.test/api/planner/answers?character=iron_al",
    aliceToken,
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("Cache-Control"), "no-store");
  const body = (await ok.json()) as {
    character: string;
    answers: {
      deathpileHours?: number;
      items?: Record<string, { plan: string; why?: string }>;
    };
  };
  assert.equal(body.answers.deathpileHours, 2);
  assert.deepEqual(body.answers.items?.["4151"], {
    plan: "keep",
    why: "Main melee",
  });

  const [aliceRecord] = await listApiTokens(database, "u1");
  assert.equal(aliceRecord.id, created.id);
  assert.equal(aliceRecord.lastUsed, 5_000);

  // Repeat request within throttle window does not bump lastUsed (avoids extra D1 write).
  clock += 60_000;
  assert.equal(
    (
      await call(
        "https://osrskit.test/api/planner/answers?character=Iron%20Al",
        aliceToken,
      )
    ).status,
    200,
  );
  assert.equal((await listApiTokens(database, "u1"))[0].lastUsed, 5_000);

  // Request after throttle interval updates lastUsed.
  clock += tokenLastUsedIntervalMs;
  assert.equal(
    (
      await call(
        "https://osrskit.test/api/planner/answers?character=Iron%20Al",
        aliceToken,
      )
    ).status,
    200,
  );
  assert.equal((await listApiTokens(database, "u1"))[0].lastUsed, clock);

  // Revoking Alice's token immediately invalidates it -> 401
  await deleteApiTokenById(database, { userId: "u1", id: created.id });
  const revoked = await call(
    "https://osrskit.test/api/planner/answers?character=Iron%20Al",
    aliceToken,
  );
  assert.equal(revoked.status, 401);
});
