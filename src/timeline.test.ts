import assert from "node:assert/strict";
import { test } from "node:test";
import { readShots } from "./runelite-screenshots.ts";
import {
  buildTimeline,
  charactersOf,
  guessMerged,
  levelOn,
  moveFolder,
  type Month,
} from "./timeline.ts";

const read = async () => new File([], "");
/** Such as "Levels/Attack(50) 2026-01-02", at noon unless it says when. */
const shots = (...names: string[]) =>
  readShots(
    names.map((name) => {
      const path = name.split("/").length > 2 ? name : "Al/" + name;
      const file = /_\d\d-\d\d-\d\d$/.test(path) ? path : path + "_12-00-00";
      return { path: `screenshots/${file}.png`.split("/"), read };
    }),
  );
const months = (timeline: ReturnType<typeof buildTimeline>) =>
  timeline!.parts.flatMap((part): Month[] =>
    "month" in part ? [part.month] : [],
  );

test("goes on from the last level that is known", () => {
  const timeline = buildTimeline(
    shots(
      "Levels/Fletching(82) 2025-10-30",
      "Levels/Fletching(83) 2025-11-04",
      // One without a screenshot in between.
      "Levels/Fletching(91) 2025-11-30",
      "Levels/Sailing(2) 2025-11-19",
      "Levels/Sailing(60) 2025-11-20",
      "Levels/combat(119) 2025-11-08",
    ),
  )!;
  assert.deepEqual(months(timeline)[1].gains, [
    { skill: "Sailing", from: undefined, to: 60 },
    { skill: "Fletching", from: 82, to: 91 },
  ]);
  const fletching = timeline.skills.find(({ name }) => name === "Fletching")!;
  assert.equal(levelOn(fletching, 0), 82);
  assert.equal(levelOn(fletching, 4), 82);
  assert.equal(levelOn(fletching, 5), 83);
  const sailing = timeline.skills.find(({ name }) => name === "Sailing")!;
  assert.equal(levelOn(sailing, 0), undefined);
  assert.equal(timeline.skills.length, 2);
});

test("counts a death once that was taken under both names", () => {
  const timeline = buildTimeline(
    shots(
      "Deaths/Death 2026-03-03_18-17-25",
      "Deaths/Doom Death 2026-03-03_18-17-26",
      "Deaths/Doom Death 2026-03-03_17-38-05",
      "Deaths/Death Zezima 2026-03-03_18-20-00",
    ),
  )!;
  assert.equal(timeline.deathTotal, 2);
  assert.equal(timeline.deaths.get(0), 2);
  assert.equal(months(timeline)[0].deaths, 2);
});

test("counts the same file in two places once", () => {
  const twice = [
    ...shots("Quests/Quest(Biohazard) 2026-03-03"),
    ...shots("Bo/Quests/Quest(Biohazard) 2026-03-03"),
  ];
  assert.equal(buildTimeline(twice)!.total, 1);
});

test("says where there are none for two weeks", () => {
  const timeline = buildTimeline(
    shots(
      "Levels/Agility(71) 2025-11-01",
      "Levels/Thieving(51) 2025-12-04",
      "Levels/Thieving(52) 2025-12-18",
      "Levels/Thieving(53) 2026-01-02",
      "Levels/Thieving(54) 2026-01-20",
    ),
  )!;
  assert.deepEqual(
    timeline.parts.map((part) => ("gap" in part ? part.gap : part.month.month)),
    [
      "2025-11",
      { from: "2025-11-02", to: "2025-12-03", days: 32 },
      "2025-12",
      { from: "2025-12-19", to: "2026-01-01", days: 14 },
      "2026-01",
    ],
  );
  // This one is within the month.
  assert.deepEqual(months(timeline)[2].gaps, [
    { from: "2026-01-03", to: "2026-01-19", days: 17 },
  ]);
  assert.equal(timeline.gaps.length, 3);
});

test("picks what says most about a month, and each item once", () => {
  const [month] = months(
    buildTimeline(
      shots(
        "Pets/Pet 2026-01-05_07-18-43",
        "Collection Log/Collection log (Beaver) 2026-01-05_07-18-45",
        "Boss Kills/Zulrah(1) 2026-01-06",
        "Boss Kills/Zulrah(37) 2026-01-07",
        "Valuable Drops/Valuable drop Ranarr seed (30,000 coins) 2026-01-08",
        "Valuable Drops/Valuable drop Tanzanite fang (11,358,165 coins) 2026-01-08",
        "Valuable Drops/Valuable drop Tanzanite fang (11,300,000 coins) 2026-01-09",
        "Levels/Magic(99) 2026-01-10",
        "Deaths/Death 2026-01-11",
      ),
    ),
  );
  assert.deepEqual(
    month.highlights.map(({ title, detail }) => [title, detail]),
    [
      ["Beaver", "Pet"],
      ["99 Magic", ""],
      ["Tanzanite fang", "11.4M GP"],
      ["First Zulrah", ""],
    ],
  );
});

test("lists what happened on each day", () => {
  const [month] = months(
    buildTimeline(
      shots(
        "Levels/Mining(40) 2026-01-05_10-00-00",
        "Levels/Mining(42) 2026-01-05_11-00-00",
        "Quests/Quest(Biohazard) 2026-01-05_12-00-00",
        "Deaths/Death 2026-01-05_13-00-00",
        "Levels/Mining(43) 2026-01-06",
      ),
    ),
  );
  assert.deepEqual(
    month.days.map(({ others, ...day }) => ({
      ...day,
      others: others.map(({ title }) => title),
    })),
    [
      {
        date: "2026-01-05",
        gains: [{ skill: "Mining", from: undefined, to: 42 }],
        others: ["Biohazard"],
        deaths: 1,
      },
      {
        date: "2026-01-06",
        gains: [{ skill: "Mining", from: 42, to: 43 }],
        others: [],
        deaths: 0,
      },
    ],
  );
});

test("notices when two characters were put together", () => {
  const ordered = ["Levels/Magic(3) 2026-01-05", "Levels/Magic(4) 2026-01-05"];
  assert.equal(buildTimeline(shots(...ordered))!.mixedUp, undefined);
  assert.deepEqual(
    buildTimeline(
      shots("Levels/Magic(90) 2026-01-02", "Bo/Levels/Magic(3) 2026-01-05"),
    )!.mixedUp,
    { skill: "Magic", from: 90, to: 3, date: "2026-01-05" },
  );
});

test("keeps folders of old names with the character", () => {
  const all = shots(
    "Old/Levels/Magic(2) 2026-01-01",
    "Mid/Levels/Magic(3) 2026-02-01",
    "New/Levels/Magic(4) 2026-03-01",
    "Other/Levels/Magic(5) 2026-04-01",
  );
  const folders = (merged: Record<string, string>) =>
    charactersOf(all, merged).map(({ latest, folders }) => [
      latest,
      folders.length,
    ]);
  assert.deepEqual(folders({}), [
    ["Other", 1],
    ["New", 1],
    ["Mid", 1],
    ["Old", 1],
  ]);
  let merged = moveFolder({}, "Old", "New");
  merged = moveFolder(merged, "Mid", "New");
  assert.deepEqual(folders(merged), [
    ["Other", 1],
    ["New", 3],
  ]);
  // Those that belonged to it come along.
  assert.deepEqual(folders(moveFolder(merged, "New", "Other")), [["Other", 4]]);
  // And stay together when it leaves.
  assert.deepEqual(folders(moveFolder(merged, "New")), [
    ["Other", 1],
    ["New", 1],
    ["Mid", 2],
  ]);
  assert.deepEqual(folders(moveFolder(merged, "Old")), [
    ["Other", 1],
    ["New", 2],
    ["Old", 1],
  ]);
});

test("knows old names from the account", () => {
  const folders = ["Old name", "Newest", "Middle", "Someone else"];
  const names = [["Newest", "Middle", "Old Name"], ["Someone else"]];
  assert.deepEqual(guessMerged(folders, names), {
    "Old name": "Newest",
    Middle: "Newest",
  });
  // Taken apart by hand before.
  assert.deepEqual(
    guessMerged(folders, names, (folder) => folder === "Middle"),
    { Middle: "Newest" },
  );
  // Leagues are another character.
  assert.deepEqual(guessMerged(["Newest", "Newest-Deadman"], names), {});
});
