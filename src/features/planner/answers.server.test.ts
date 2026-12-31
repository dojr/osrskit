import assert from "node:assert/strict";
import { test } from "node:test";
import { drizzle } from "drizzle-orm/d1";
import { d1Shim, migratedDb } from "../../db/testing.ts";
import { loadAnswers, maxAnswers, storeAnswers } from "./answers.server.ts";
import type { AnswerChange } from "./answers.ts";

/** Two people who both have a Zezima. Only the first has saved an export of hers. */
function setup() {
  const sqlite = migratedDb();
  sqlite.exec(`
    INSERT INTO users (id, name) VALUES ('u1', 'Alice'), ('u2', 'Bob');
    INSERT INTO characters (id, user_id, key, name)
      VALUES ('c1', 'u1', 'zezima', 'Zezima'), ('c2', 'u2', 'zezima', 'Zezima');
    INSERT INTO exports (character_id, modified, text) VALUES ('c1', 1, '{}');`);
  return { sqlite, database: drizzle(d1Shim(sqlite)) };
}
const hers = { userId: "u1", character: "Zezima" };
const nothing = {
  activities: {},
  items: {},
  unsafeDeathpiles: undefined,
  deathpileHours: undefined,
  hoursADay: undefined,
};
const item = (
  id: number,
  plan: "keep" | "use" | null,
  why?: string,
): AnswerChange => ({
  about: "item",
  id,
  answer: plan && { plan, ...(why && { why }) },
});

test("changes the answers that it is given and leaves the others", async () => {
  const { database } = setup();
  assert.deepEqual(await loadAnswers(database, hers), nothing);
  await storeAnswers(database, hers, [
    item(4151, "keep", "It's my \"best\" weapon; '$[1]'"),
    item(385, "use"),
    {
      about: "item",
      id: 2998,
      answer: { plan: "use", how: "make-6687", hours: 12.5 },
    },
    {
      about: "activity",
      name: "Tormented Demons",
      answer: {
        killsAnHour: 49.5,
        resetMinutes: 0,
        restockMinutes: 12.5,
        restockTrips: 4,
        deadline: "2027-01-24",
        damagePrayer: "always",
        onTask: "always",
        styles: ["melee", "magic"],
        worn: [4151],
        bring: [{ id: 385, quantity: 2 }],
        potions: [],
      },
    },
    { about: "unsafeDeathpiles", answer: false },
    { about: "deathpileHours", answer: 0 },
    { about: "hoursADay", answer: 2.5 },
  ]);
  const after = await storeAnswers(
    database,
    { ...hers, character: " zezima" },
    [item(385, null), item(995, "use"), item(995, "keep")],
  );
  assert.deepEqual(after, {
    unsafeDeathpiles: false,
    deathpileHours: 0,
    hoursADay: 2.5,
    activities: {
      "Tormented Demons": {
        killsAnHour: 49.5,
        resetMinutes: 0,
        restockMinutes: 12.5,
        restockTrips: 4,
        deadline: "2027-01-24",
        damagePrayer: "always",
        onTask: "always",
        styles: ["melee", "magic"],
        worn: [4151],
        bring: [{ id: 385, quantity: 2 }],
        potions: [],
      },
    },
    items: {
      995: { plan: "keep" },
      2998: { plan: "use", how: "make-6687", hours: 12.5 },
      4151: { plan: "keep", why: "It's my \"best\" weapon; '$[1]'" },
    },
  });
  assert.deepEqual(await loadAnswers(database, hers), after);
});

test("only takes answers about someone's own saved characters", async () => {
  const { database, sqlite } = setup();
  await storeAnswers(database, hers, [item(4151, "keep")]);
  for (const whose of [
    { userId: "u2", character: "Zezima" },
    { userId: "u1", character: "Someone else" },
    { userId: "u3", character: "Zezima" },
  ]) {
    assert.equal(await loadAnswers(database, whose), null);
    for (const change of [item(4151, null), item(385, "use")])
      await assert.rejects(storeAnswers(database, whose, [change]), {
        message: "Not saved",
      });
  }
  assert.deepEqual(
    sqlite
      .prepare("SELECT question FROM answers")
      .all()
      .map(({ question }) => question),
    ["item/4151"],
  );
});

test("answers stay with a new name and newer export, and go with the export", async () => {
  const { database, sqlite } = setup();
  const [change] = [item(4151, "keep")];
  await storeAnswers(database, hers, [change]);
  sqlite.exec(`
    UPDATE characters SET key = 'durial321', name = 'Durial321' WHERE id = 'c1';
    INSERT INTO exports VALUES ('c1', 2, '{"a":1}')
      ON CONFLICT DO UPDATE SET modified = excluded.modified, text = excluded.text;`);
  const renamed = { ...hers, character: "Durial321" };
  assert.deepEqual((await loadAnswers(database, renamed))?.items, {
    4151: { plan: "keep" },
  });
  // The character itself can stay, for their screenshots.
  sqlite.exec("DELETE FROM exports WHERE character_id = 'c1'");
  assert.equal(await loadAnswers(database, renamed), null);
  assert.equal(
    sqlite.prepare("SELECT count(*) AS left FROM answers").get()?.left,
    0,
  );
});

test("skips answers that this version cannot read", async () => {
  const { database, sqlite } = setup();
  const add = sqlite.prepare("INSERT INTO answers VALUES ('c1', ?, ?)");
  add.run("item/1", '{"plan":"sell later"}');
  add.run("item/2", '{"plan":"use","new":true}');
  add.run("item/x", '{"plan":"use"}');
  add.run("activity/Something new", "{}");
  add.run("deathpileHours", "-1");
  add.run("hoursADay", "25");
  add.run("theme", '"dark"');
  assert.deepEqual(await loadAnswers(database, hers), {
    ...nothing,
    items: { 2: { plan: "use" } },
  });
});

test("only keeps so many", async () => {
  const { database, sqlite } = setup();
  sqlite.exec(`
    WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${maxAnswers})
    INSERT INTO answers SELECT 'c1', 'item/' || i, '{"plan":"use"}' FROM n;`);
  await assert.rejects(storeAnswers(database, hers, [item(99_999, "keep")]), {
    message: "Too many answers",
  });
  await storeAnswers(database, hers, [item(1, null)]);
  await storeAnswers(database, hers, [item(99_999, "keep")]);
});
