import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addTracker,
  combine,
  decodeKill,
  logCharacter,
  mergeKills,
  mergeTracker,
  parseLog,
  parseLogDate,
  parseTracker,
  totalKills,
} from "./loot-data.ts";

const line = (date: string, quantity = 1, killCount = -1) =>
  JSON.stringify({
    name: "Frost dragon",
    level: 1,
    killCount,
    type: "NPC",
    drops: [{ name: "Dragon bones", id: 536, quantity, price: 2000 }],
    date,
  });

test("reads both date formats Java writes", () => {
  const time = Date.UTC(2026, 11, 21, 16, 57, 18) / 1000;
  assert.equal(parseLogDate("Dec 21, 2026, 4:57:18 PM"), time);
  assert.equal(parseLogDate("Dec 21, 2026, 4:57:18\u202fPM"), time);
  assert.equal(
    parseLogDate("Jan 1, 2026, 12:00:00 AM"),
    Date.UTC(2026, 0, 1) / 1000,
  );
  assert.equal(parseLogDate("21 déc. 2026 16:57"), 0);
});

test("finds the character from the folder", () => {
  assert.equal(logCharacter("/loots/-417/npc/imp.log"), "-417");
  assert.equal(
    logCharacter("backup/loots/85-Pvp Arena/event/casket.log"),
    "85-Pvp Arena",
  );
  assert.equal(logCharacter("-417/imp.log"), "-417");
  assert.equal(logCharacter("npc/imp.log"), undefined);
  assert.equal(logCharacter("imp.log"), undefined);
});

test("keeps good lines when one is cut off, and skips empty loot", () => {
  const good = line("Dec 21, 2026, 4:57:18 PM", 1, 12);
  const empty = JSON.stringify({ name: "Casket", type: "EVENT", drops: [] });
  const { sources, skipped, names } = parseLog(
    [good, empty, good.slice(0, 40), ""].join("\r\n"),
  );
  assert.equal(skipped, 1);
  assert.equal(sources.length, 1);
  assert.equal(names.get(536), "Dragon bones");
  assert.deepEqual(decodeKill(sources[0].kills[0]).items, [[536, 1]]);
  assert.equal(decodeKill(sources[0].kills[0]).kc, 12);
});

test("counts kills in both copies once, but keeps repeats in one copy", () => {
  assert.deepEqual(mergeKills(["a", "a", "b"], ["a", "b", "c"]), [
    "a",
    "a",
    "b",
    "c",
  ]);
  const { kills } = parseLog(
    [
      line("Dec 21, 2026, 4:57:18 PM"),
      line("Dec 21, 2026, 4:57:18 PM"),
      line("Dec 2, 2026, 4:57:18 PM", 2),
    ].join("\n"),
  ).sources[0];
  assert.deepEqual(mergeKills(kills, kills), kills);
  const totals = totalKills(kills);
  assert.equal(totals.kills, 3);
  assert.deepEqual(totals.items, [[536, 4]]);
  assert.ok(totals.first < totals.last);
});

const properties = String.raw`
other.plugin.token=secret
rsprofile.rsprofile.abc-1.accountHash=-417
rsprofile.rsprofile.abc-1.type=STANDARD
rsprofile.rsprofile.abc-1.displayName=New Name
rsprofile.rsprofile.abc_2.accountHash=-417
rsprofile.rsprofile.abc_2.type=DEMONIC_PACTS_LEAGUE
rsprofile.rsprofile.abc_2.displayName=Old Name
loottracker.rsprofile.abc-1.drops_NPC_K'ril\ Tsutsaroth={"type"\:"NPC","name"\:"K\u0027ril Tsutsaroth","kills"\:5,"first"\:1000,"last"\:2000,"drops"\:[536,9,995,100]}
loottracker.rsprofile.abc_2.drops_NPC_Imp={"type"\:"NPC","name"\:"Imp","kills"\:1,"first"\:1,"last"\:1,"drops"\:[]}
loottracker.rsprofile.gone.drops_NPC_Imp={"type"\:"NPC","name"\:"Imp","kills"\:1,"first"\:1,"last"\:1,"drops"\:[]}
`;

test("reads only Loot Tracker's totals and names from a profile", () => {
  const { sources, names } = parseTracker(properties);
  assert.deepEqual([...names], [["-417", "New Name"]]);
  assert.deepEqual(
    sources.map(({ character, name }) => [character, name]),
    [
      ["-417", "K'ril Tsutsaroth"],
      ["-417-Demonic Pacts League", "Imp"],
    ],
  );
  assert.deepEqual(sources[0].totals, {
    kills: 5,
    first: 1000,
    last: 2000,
    items: [
      [536, 9],
      [995, 100],
    ],
  });
});

test("takes the larger record instead of adding them", () => {
  const log = {
    kills: 2,
    first: 500,
    last: 900,
    items: [
      [536, 2],
      [1, 7],
    ] as [number, number][],
    days: [],
  };
  const tracker = {
    kills: 5,
    first: 100,
    last: 900,
    items: [[536, 5]] as [number, number][],
  };
  const source = {
    key: "",
    character: "",
    type: "NPC" as const,
    name: "Imp",
    log,
    tracker: [tracker],
  };
  assert.deepEqual(combine(source), {
    kills: 5,
    undated: 3,
    first: 100,
    last: 900,
    items: [
      [536, 5],
      [1, 7],
    ],
  });
});

const totals = (kills: number, first: number, last: number) => ({
  kills,
  first,
  last,
  items: [[536, kills]] as [number, number][],
});

test("keeps the latest total for each time Loot Tracker started", () => {
  const before = totals(500, 100, 900);
  const reset = totals(1, 5000, 5000);
  const later = totals(80, 5000, 7000);
  assert.deepEqual(mergeTracker([before], [reset]), [before, reset]);
  // In any order, and any number of times.
  for (const files of [
    [before, reset, later],
    [later, before, reset, before],
  ])
    assert.deepEqual(
      files.reduce<(typeof before)[]>(
        (saved, file) => mergeTracker(saved, [file]),
        [],
      ),
      [before, later],
    );
});

test("adds up totals from before and after a reset", () => {
  assert.equal(addTracker([]), undefined);
  assert.deepEqual(
    addTracker([totals(500, 100, 900), totals(80, 5000, 7000)]),
    totals(580, 100, 7000),
  );
  assert.equal(
    addTracker([totals(5, 1, 2), totals(6, 3, 4), totals(7, 5, 6)])?.kills,
    18,
  );
});

test("does not add up totals that may have counted the same loot", () => {
  // They overlap, so the most that did not is 50 + 70.
  assert.deepEqual(
    addTracker([totals(50, 1, 10), totals(60, 5, 20), totals(70, 15, 30)]),
    totals(120, 1, 30),
  );
  // No start is known for the first one, so the second may include it.
  assert.deepEqual(
    addTracker([totals(500, 0, 900), totals(501, 5000, 7000)]),
    totals(501, 5000, 7000),
  );
});
