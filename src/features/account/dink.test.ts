import assert from "node:assert/strict";
import { test } from "node:test";
import { dinkSettings, isZone, readDink, timeIn } from "./dink.ts";

const send = (type: string, extra: object, rest: object = {}) =>
  readDink(
    JSON.stringify({
      type,
      extra,
      playerName: "Iron Al",
      dinkAccountHash: "abc",
      seasonalWorld: false,
      ...rest,
    }),
  );
/** What it is listed as: kind, title, number, value and tier. */
const listed = (...values: Parameters<typeof send>) =>
  send(...values)?.events.map(({ kind, title, number, value, tier }) => [
    kind,
    title,
    number,
    value,
    tier,
  ]);

test("reads who it is for", () => {
  const { player, account } = send(
    "QUEST",
    {},
    { playerName: "Iron\u00a0Al" },
  )!;
  assert.deepEqual([player, account], ["Iron Al", "abc"]);
});

test("reads what each picture is of", () => {
  assert.deepEqual(
    listed("LEVEL", {
      levelledSkills: { Attack: 70, Strength: 71 },
      allSkills: { Attack: 70, Strength: 71, Magic: 1 },
      combatLevel: { value: 80, increased: true },
    }),
    [
      ["level", "Attack", 70, null, null],
      ["level", "Strength", 71, null, null],
    ],
  );
  assert.deepEqual(
    listed("LEVEL", {
      levelledSkills: {},
      combatLevel: { value: 80, increased: true },
    }),
    [["level", "Combat", 80, null, null]],
  );
  assert.deepEqual(
    listed("COLLECTION", { itemName: "Zamorak chaps", price: 500812 }),
    [["collection", "Zamorak chaps", null, 500812, null]],
  );
  assert.deepEqual(listed("DEATH", { valueLost: 12_000_000 }), [
    ["death", "Death", null, 12_000_000, null],
  ]);
  assert.deepEqual(
    listed("COMBAT_ACHIEVEMENT", {
      tier: "GRANDMASTER",
      task: "Peach Conjurer",
    }),
    [["combat-task", "Peach Conjurer", null, null, "Grandmaster"]],
  );
  assert.deepEqual(
    listed("ACHIEVEMENT_DIARY", { area: "Varrock", difficulty: "ELITE" }),
    [["diary", "Varrock", null, null, "Elite"]],
  );
  assert.deepEqual(listed("CLUE", { clueType: "Hard", numberCompleted: 12 }), [
    ["clue", "Hard", 12, null, null],
  ]);
  assert.deepEqual(listed("KILL_COUNT", { boss: "Zulrah", count: 50 }), [
    ["boss", "Zulrah", 50, null, null],
  ]);
  assert.deepEqual(listed("QUEST", { questName: "Dragon Slayer I" }), [
    ["quest", "Dragon Slayer I", null, null, null],
  ]);
  // The game does not always say which.
  assert.deepEqual(listed("PET", { duplicate: false }), [
    ["pet", "Pet", null, null, null],
  ]);
});

test("a drop is its most valuable stack", () => {
  const items = [
    { name: "Coins", quantity: 5000, priceEach: 1 },
    { name: "Dragon bones", quantity: 10, priceEach: 2000 },
    { name: "Rune scimitar", quantity: 1, priceEach: 15000 },
  ];
  assert.deepEqual(listed("LOOT", { items }), [
    ["drop", "Dragon bones", 10, 20000, null],
  ]);
  assert.deepEqual(listed("LOOT", { items: [] }), []);
});

test("keeps nothing from special worlds or of anything else", () => {
  const quest = { questName: "Dragon Slayer I" };
  assert.deepEqual(listed("QUEST", quest, { seasonalWorld: true }), []);
  for (const type of ["LOGIN", "CHAT", "TRADE", "constructor", "toString"])
    assert.deepEqual(listed(type, quest), []);
  assert.deepEqual(listed("QUEST", {}), []);
  assert.deepEqual(listed("LEVEL", { levelledSkills: { Magic: "99" } }), []);
});

test("turns away what is not from Dink", () => {
  for (const payload of ["", "{", "[]", "null", "{}", '{"type":"LEVEL"}'])
    assert.equal(readDink(payload), undefined);
  assert.deepEqual(send("DEATH", {}, { extra: null })?.events.length, 1);
});

test("writes the time as the player's clock has it", () => {
  const time = Date.UTC(2026, 6, 1, 23, 5, 9);
  assert.equal(timeIn("Europe/Berlin", time), "2026-07-02T01:05:09");
  assert.equal(timeIn("America/Chicago", time), "2026-07-01T18:05:09");
  assert.equal(timeIn("UTC", Date.UTC(2026, 0, 2)), "2026-01-02T00:00:00");
  assert.ok(isZone("Asia/Tokyo"));
  assert.ok(!isZone("Gielinor/Varrock"));
});

test("the settings have the link", () => {
  const url = "https://example.com/dink/a";
  assert.equal(JSON.parse(dinkSettings(url)).discordWebhook, url);
});
