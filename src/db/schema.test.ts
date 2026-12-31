import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { and, asc, desc, eq, gt, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import * as schema from "./schema.ts";

/** Opens an in-memory SQLite DB with all D1 migrations applied. */
function migratedDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const files = readdirSync("migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    sqlite.exec(readFileSync(`migrations/${file}`, "utf8"));
  }
  return sqlite;
}

/** Minimal D1Database shim backed by node:sqlite for testing Drizzle D1 queries. */
function d1Shim(sqlite: DatabaseSync) {
  function makeStatement(query: string, params: unknown[] = []) {
    const execRun = () => {
      const stmt = sqlite.prepare(query);
      const res = stmt.run(...(params as never[]));
      return {
        success: true,
        results: [],
        meta: { changes: Number(res.changes) },
      };
    };
    const execAll = () => {
      const stmt = sqlite.prepare(query);
      const rows = stmt.all(...(params as never[]));
      return { success: true, results: rows, meta: { changes: 0 } };
    };
    const execRaw = () => {
      const stmt = sqlite.prepare(query);
      const rows = stmt.all(...(params as never[]));
      return rows.map((row) => Object.values(row as Record<string, unknown>));
    };
    return {
      bind: (...bound: unknown[]) => makeStatement(query, bound),
      run: async () => execRun(),
      all: async () => execAll(),
      raw: async () => execRaw(),
      _exec: () => {
        const stmt = sqlite.prepare(query);
        if (stmt.columns().length > 0) {
          const rows = stmt.all(...(params as never[]));
          return {
            success: true,
            results: rows,
            meta: { changes: rows.length },
          };
        }
        return execRun();
      },
    };
  }
  return {
    prepare: (query: string) => makeStatement(query),
    batch: async (stmts: ReturnType<typeof makeStatement>[]) =>
      stmts.map((s) => s._exec()),
  } as unknown as D1Database;
}

test("Drizzle schema mirrors all tables and columns in migrations/", () => {
  const sqlite = migratedDb();
  const tables = [
    schema.users,
    schema.sessions,
    schema.characters,
    schema.pastNames,
    schema.exportsTable,
    schema.screenshots,
    schema.screenshotEvents,
    schema.webhooks,
    schema.converters,
    schema.verifiedNames,
    schema.nameChecks,
    schema.timelines,
    schema.sharedPictures,
    schema.timelinePictures,
  ];

  const actualTables = (
    sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as { name: string }[]
  ).map((r) => r.name);

  const schemaTableNames = tables
    .map((t) => getTableConfig(t).name)
    .sort();
  assert.deepEqual(schemaTableNames, actualTables);

  for (const table of tables) {
    const config = getTableConfig(table);
    const actualColumns = (
      sqlite
        .prepare(`PRAGMA table_info("${config.name}")`)
        .all() as { name: string; notnull: number }[]
    ).map((c) => ({ name: c.name, notNull: c.notnull === 1 }));
    const schemaColumns = config.columns.map((c) => ({
      name: c.name,
      notNull: c.notNull,
    }));
    // Primary key columns in STRICT SQLite tables have notnull=0 in PRAGMA table_info
    // unless explicitly NOT NULL, so compare exact column name order.
    assert.deepEqual(
      schemaColumns.map((c) => c.name),
      actualColumns.map((c) => c.name),
      `Column mismatch on table ${config.name}`,
    );
  }
});

test("Drizzle D1 queries execute cleanly against migrated SQLite schema", async () => {
  const sqlite = migratedDb();
  const database = drizzle(d1Shim(sqlite), { schema });
  const now = 1_700_000_000_000;

  // 1. Login batch: upsert user, prune expired sessions, insert session
  await database.batch([
    database
      .insert(schema.users)
      .values({ id: "u1", name: "Alice" })
      .onConflictDoUpdate({
        target: schema.users.id,
        set: { name: sql`excluded.name` },
      }),
    database.delete(schema.sessions).where(lte(schema.sessions.expires, now)),
    database.insert(schema.sessions).values({
      tokenHash: "tok1",
      userId: "u1",
      expires: now + 60_000,
    }),
  ]);

  // 2. Session lookup join
  const [user] = await database
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(
      and(
        eq(schema.sessions.tokenHash, "tok1"),
        gt(schema.sessions.expires, now),
      ),
    )
    .limit(1);
  assert.deepEqual(user, { id: "u1", name: "Alice" });

  // 3. Conditional INSERT ... SELECT with room cap & ON CONFLICT DO UPDATE
  const room = sql`(SELECT count(*) FROM ${schema.characters}
    JOIN ${schema.exportsTable} ON ${schema.exportsTable.characterId} = ${schema.characters.id}
    WHERE ${schema.characters.userId} = ${"u1"} AND ${schema.characters.key} <> ${"zezima"}) < ${30}`;
  const [, exportResult] = await database.batch([
    database
      .insert(schema.characters)
      .select(
        sql`SELECT ${"c1"}, ${"u1"}, ${"zezima"}, ${"Zezima"} WHERE ${room}`,
      )
      .onConflictDoUpdate({
        target: [schema.characters.userId, schema.characters.key],
        set: { name: sql`excluded.name` },
      }),
    database
      .insert(schema.exportsTable)
      .select(
        sql`SELECT ${schema.characters.id}, ${now}, ${"{}"} FROM ${schema.characters}
          WHERE ${schema.characters.userId} = ${"u1"} AND ${schema.characters.key} = ${"zezima"} AND ${room}`,
      )
      .onConflictDoUpdate({
        target: schema.exportsTable.characterId,
        set: {
          modified: sql`excluded.modified`,
          text: sql`excluded.text`,
        },
        setWhere: sql`excluded.modified > ${schema.exportsTable.modified}`,
      }),
  ]);
  assert.equal(exportResult.meta.changes, 1);

  // 4. Describe batch with json_group_array and scalar count subqueries
  const [savedExports, accountWebhooks, added] = await database.batch([
    database
      .select({
        character: schema.characters.name,
        modified: schema.exportsTable.modified,
        past: sql<string>`(SELECT json_group_array(name) FROM
          (SELECT ${schema.pastNames.name} AS name FROM ${schema.pastNames}
           WHERE ${schema.pastNames.characterId} = ${schema.characters.id}
             AND ${schema.pastNames.key} <> ${schema.characters.key}
           GROUP BY ${schema.pastNames.key} ORDER BY max(${schema.pastNames.until}) DESC))`,
      })
      .from(schema.characters)
      .innerJoin(
        schema.exportsTable,
        eq(schema.exportsTable.characterId, schema.characters.id),
      )
      .where(eq(schema.characters.userId, "u1"))
      .orderBy(asc(schema.characters.key)),
    database
      .select({
        id: schema.characters.id,
        name: schema.characters.name,
        token: schema.webhooks.token,
        received: schema.webhooks.received,
        other: schema.webhooks.other,
      })
      .from(schema.webhooks)
      .innerJoin(
        schema.characters,
        eq(schema.characters.id, schema.webhooks.characterId),
      )
      .where(eq(schema.characters.userId, "u1"))
      .orderBy(asc(schema.characters.key)),
    database
      .select({
        sent: sql<number>`(SELECT count(*) FROM ${schema.screenshots}
          WHERE ${schema.screenshots.userId} = ${"u1"} AND ${schema.screenshots.dink} = 1)`,
        uploaded: sql<number>`(SELECT count(*) FROM ${schema.screenshots}
          WHERE ${schema.screenshots.userId} = ${"u1"} AND ${schema.screenshots.uploaded} = 1)`,
      })
      .from(sql`(SELECT 1)`),
  ]);
  assert.equal(savedExports.length, 1);
  assert.equal(savedExports[0].character, "Zezima");
  assert.deepEqual(JSON.parse(savedExports[0].past), []);
  assert.deepEqual(accountWebhooks, []);
  assert.deepEqual(added[0], { sent: 0, uploaded: 0 });

  // 5. Screenshot + event insert + keyset json_group_array query
  await database.insert(schema.screenshots).values({
    userId: "u1",
    hash: "h1",
    width: 800,
    height: 600,
    uploaded: 1,
    waiting: now - 1000,
  });
  await database.insert(schema.screenshotEvents).values({
    characterId: "c1",
    kind: "level",
    taken: "2026-12-27T12:00:00",
    title: "Fishing",
    userId: "u1",
    hash: "h1",
    number: 99,
    value: null,
    tier: null,
  });

  const rows = database
    .select({
      taken: schema.screenshotEvents.taken,
      kind: schema.screenshotEvents.kind,
      title: schema.screenshotEvents.title,
      hash: schema.screenshotEvents.hash,
      number: schema.screenshotEvents.number,
      value: schema.screenshotEvents.value,
      width: schema.screenshots.width,
      height: schema.screenshots.height,
      tier: schema.screenshotEvents.tier,
    })
    .from(schema.screenshotEvents)
    .innerJoin(
      schema.screenshots,
      and(
        eq(schema.screenshots.userId, schema.screenshotEvents.userId),
        eq(schema.screenshots.hash, schema.screenshotEvents.hash),
      ),
    )
    .where(
      sql`${schema.screenshotEvents.characterId} = (SELECT ${schema.characters.id} FROM ${schema.characters} WHERE ${schema.characters.id} = ${"c1"} AND ${schema.characters.userId} = ${"u1"})`,
    )
    .orderBy(
      desc(schema.screenshotEvents.taken),
      desc(schema.screenshotEvents.kind),
      desc(schema.screenshotEvents.title),
      desc(schema.screenshotEvents.hash),
    )
    .limit(2000)
    .as("rows");
  const [shotList] = await database
    .select({
      list: sql<string | null>`json_group_array(json_array(
        ${rows.taken}, ${rows.kind}, ${rows.title}, ${rows.hash},
        ${rows.number}, ${rows.value}, ${rows.width}, ${rows.height}, ${rows.tier}))`,
    })
    .from(rows);
  assert.deepEqual(JSON.parse(shotList.list!), [
    ["2026-12-27T12:00:00", "level", "Fishing", "h1", 99, null, 800, 600, null],
  ]);

  // 6. Converter waiting claim with tuple IN + returning
  const claimed = await database
    .update(schema.screenshots)
    .set({ waiting: now + 300_000 })
    .where(
      and(
        lte(schema.screenshots.waiting, now),
        sql`(${schema.screenshots.userId}, ${schema.screenshots.hash}) IN
          (SELECT ${schema.screenshots.userId}, ${schema.screenshots.hash} FROM ${schema.screenshots}
           WHERE ${schema.screenshots.waiting} <= ${now}
           ORDER BY ${schema.screenshots.waiting} LIMIT ${10})`,
      ),
    )
    .returning({ user: schema.screenshots.userId, hash: schema.screenshots.hash });
  assert.deepEqual(claimed, [{ user: "u1", hash: "h1" }]);

  // 7. Scan counter iif update + name_checks upsert
  const { meta: scanMeta } = await database
    .update(schema.users)
    .set({
      scans: sql`iif(${schema.users.scanDay} = ${"2026-12-28"}, ${schema.users.scans}, 0) + 1`,
      scanDay: "2026-12-28",
    })
    .where(
      and(
        eq(schema.users.id, "u1"),
        sql`(${schema.users.scanDay} IS NOT ${"2026-12-28"} OR ${schema.users.scans} < ${200})`,
      ),
    );
  assert.equal(scanMeta.changes, 1);

  const { meta: checkMeta } = await database
    .insert(schema.nameChecks)
    .values({
      userId: "u1",
      key: "zezima",
      skills: '["Fishing","Cooking"]',
      xp: "{}",
      until: now + 60_000,
      day: "2026-12-28",
      tries: 1,
    })
    .onConflictDoUpdate({
      target: schema.nameChecks.userId,
      set: {
        key: "zezima",
        skills: '["Fishing","Cooking"]',
        xp: "{}",
        until: now + 60_000,
        tries: sql`iif(${schema.nameChecks.day} = ${"2026-12-28"}, ${schema.nameChecks.tries}, 0) + 1`,
        day: "2026-12-28",
      },
      setWhere: or(
        ne(schema.nameChecks.day, "2026-12-28"),
        sql`${schema.nameChecks.tries} < ${10}`,
      ),
    });
  assert.equal(checkMeta.changes, 1);

  // 8. Verified check + timeline insert with json_each
  await database.insert(schema.sharedPictures).values({
    id: "pic1234567890123",
    userId: "u1",
    hash: "h1",
    edits: "{}",
    made: now,
  });
  const [, { meta: tlMeta }] = await database.batch([
    database.delete(schema.timelines).where(lte(schema.timelines.expires, now)),
    database.insert(schema.timelines).select(
      sql`SELECT ${"tl1"}, ${"u1"}, ${null}, ${now + 60_000},
          ${"sec1"}, ${"Zezima"}, ${now}, ${1}, ${1}, ${"pic1234567890123"}, ${"{}"}
        WHERE ${now + 60_000} IS NULL OR (SELECT count(*) FROM ${schema.timelines}
          WHERE ${schema.timelines.userId} IS ${"u1"}
            AND ${schema.timelines.expires} IS NOT NULL) < ${20}`,
    ),
    database.insert(schema.timelinePictures).select(
      sql`SELECT ${"tl1"}, ${schema.sharedPictures.id} FROM ${schema.sharedPictures}
        WHERE ${schema.sharedPictures.userId} = ${"u1"}
          AND ${schema.sharedPictures.id} IN (SELECT value FROM json_each(${JSON.stringify(["pic1234567890123"])}))
          AND EXISTS (SELECT 1 FROM ${schema.timelines} WHERE ${schema.timelines.id} = ${"tl1"})`,
    ),
  ]);
  assert.equal(tlMeta.changes, 1);

  const [foundTl] = await database
    .select({
      id: schema.timelines.id,
      pictures: sql<string>`(SELECT json_group_array(${schema.timelinePictures.pictureId})
        FROM ${schema.timelinePictures}
        WHERE ${schema.timelinePictures.timelineId} = ${schema.timelines.id})`,
    })
    .from(schema.timelines)
    .where(and(eq(schema.timelines.id, "tl1"), isNotNull(schema.timelines.made)))
    .limit(1);
  assert.deepEqual(JSON.parse(foundTl.pictures), ["pic1234567890123"]);
});
