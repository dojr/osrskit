import assert from "node:assert/strict";
import { test } from "node:test";
import { readShots } from "../screenshots/runelite-screenshots.ts";
import type { ShotKind } from "../screenshots/shot-kinds.ts";
import {
  buildTimeline,
  charactersOf,
  coins,
  findSame,
  guessMerged,
  itemTier,
  looked99,
  moveSource,
  sourcesOf,
  type Highlight,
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
    { skill: "Sailing", to: 60 },
    { skill: "Fletching", to: 91 },
  ]);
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
  assert.equal(months(timeline)[0].deaths, 2);
});

test("counts the same file in two places once", () => {
  const twice = [
    ...shots("Quests/Quest(Biohazard) 2026-03-03"),
    ...shots("Bo/Quests/Quest(Biohazard) 2026-03-03"),
  ];
  assert.equal(buildTimeline(twice)!.shots.length, 1);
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
    month.pictured
      .concat(month.highlights)
      .map(({ title, detail, value }) => [title, detail, value]),
    [
      ["Beaver", "Pet", undefined],
      ["99 Magic", "", undefined],
      ["Tanzanite fang", "Drop", 11_358_165],
      ["First Zulrah", "", undefined],
    ],
  );
});

test("keeps a month's levels, quests and items apart", () => {
  const [{ pictured, capes, quests, items }] = months(
    buildTimeline(
      shots(
        "Pets/Pet 2026-01-05_07-18-43",
        "Collection Log/Collection log (Beaver) 2026-01-05_07-18-45",
        "Levels/Magic(99) 2026-01-10",
        "Quests/Quest(Biohazard) 2026-01-11",
        "Collection Log/Collection log (Fang) 2026-01-12",
        "Levels/Fishing(80) 2026-01-13",
        "Quests/Quest(Sea Slug) 2026-01-14",
      ),
    ),
  );
  const titles = (list: Highlight[]) => list.map(({ title }) => title).sort();
  assert.deepEqual(titles(pictured), ["99 Magic", "Beaver"]);
  assert.deepEqual(
    capes.map(({ title, item }) => [title, item]),
    [["99 Magic", "Magic cape"]],
  );
  assert.deepEqual(titles(quests), ["Biohazard", "Sea Slug"]);
  // The pet is not there again as its collection log item.
  assert.deepEqual(titles(items), ["Beaver", "Fang"]);
});

test("puts rare untradeable items before cheap ones", () => {
  const prices: Record<string, number> = { Heart: 67e6, Boots: 2e5, Cap: 9 };
  const [{ items }] = months(
    buildTimeline(
      shots(
        ...["Cap", "Boots", "Bludgeon claw", "Heart", "Fire cape"].map(
          (name, i) =>
            `Collection Log/Collection log (${name}) 2026-01-0${i + 1}`,
        ),
      ),
      (name) => prices[name],
    ),
  );
  assert.deepEqual(
    items.map(({ title }) => title),
    ["Fire cape", "Heart", "Bludgeon claw", "Boots", "Cap"],
  );
});

test("says what items are worth", () => {
  const prices: Record<string, number> = {
    "Infinity hat": 1_200_000,
    Coal: 150,
  };
  const timeline = buildTimeline(
    shots(
      "Collection Log/Collection log (Infinity hat) 2026-01-01",
      "Collection Log/Collection log (Log brace) 2026-01-02",
      // What RuneLite wrote is what it was worth then.
      "Valuable Drops/Valuable drop 100 x Coal (20,000 coins) 2026-01-03",
      "Untradeable Drops/Untradeable drop 10 x Coal 2026-01-04",
    ),
    (name) => prices[name],
  );
  assert.deepEqual(
    months(timeline)[0].days.map(({ others }) => others[0].value),
    [1_200_000, undefined, 20_000, 1500],
  );
  assert.deepEqual([950, 21_400, 2e6, 4_440_000].map(coins), [
    "950 GP",
    "21K GP",
    "2M GP",
    "4.4M GP",
  ]);
  // From above each, as in the plugin.
  assert.deepEqual(
    [20_000, 20_001, 100_001, 1_000_001, 10_000_001].map(itemTier),
    [undefined, "low", "medium", "high", "insane"],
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
        gains: [{ skill: "Mining", to: 42 }],
        others: ["Biohazard"],
        deaths: 1,
      },
      {
        date: "2026-01-06",
        gains: [{ skill: "Mining", to: 43 }],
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

const saved = (name: string, latest = "2026-01-01T12:00:00") => ({
  id: "id of " + name,
  name,
  latest,
});

test("keeps old names with the character", () => {
  const sources = sourcesOf(
    shots(
      "Old/Levels/Magic(2) 2026-01-01",
      "Mid/Levels/Magic(3) 2026-02-01",
      "New/Levels/Magic(4) 2026-03-01",
      "Other/Levels/Magic(5) 2026-04-01",
    ),
    [],
  );
  const names = (merged: Record<string, string>) =>
    charactersOf(sources, merged).map(({ sources }) =>
      sources.map(({ name }) => name).join(),
    );
  assert.deepEqual(names({}), ["Other", "New", "Mid", "Old"]);
  let merged = moveSource({}, "Old", "New");
  merged = moveSource(merged, "Mid", "New");
  assert.deepEqual(names(merged), ["Other", "New,Mid,Old"]);
  // Those that belonged to it come along.
  assert.deepEqual(names(moveSource(merged, "New", "Other")), [
    "Other,New,Mid,Old",
  ]);
  // And stay together when it leaves.
  assert.deepEqual(names(moveSource(merged, "New")), [
    "Other",
    "New",
    "Mid,Old",
  ]);
  assert.deepEqual(names(moveSource(merged, "Old")), [
    "Other",
    "New,Mid",
    "Old",
  ]);
  // What was guessed can go the other way round.
  assert.deepEqual(names({ Old: "New", New: "Old", Mid: "Old" }), [
    "Other",
    "New,Mid,Old",
  ]);
});

test("knows old names from the account", () => {
  const sources = ["Old name", "Newest", "Middle", "Someone else"];
  const names = [["Newest", "Middle", "Old Name"], ["Someone else"]];
  const guess = guessMerged(sources, names);
  assert.deepEqual(guess, { "Old name": "Newest", Middle: "Newest" });
  // One that is taken apart by hand stays so.
  assert.deepEqual(
    { ...guess, ...moveSource(guess, "Middle") },
    {
      "Old name": "Newest",
      Middle: "Middle",
    },
  );
  // Leagues are another character.
  assert.deepEqual(guessMerged(["Newest", "Newest-Deadman"], names), {});
});

test("puts a folder and the account together by name", () => {
  const folders = shots(
    "Al/Levels/Magic(2) 2026-01-01",
    "Al/Levels/Magic(3) 2026-01-03",
    "Zezima-Deadman/Levels/Magic(4) 2026-01-02",
  );
  assert.deepEqual(
    sourcesOf(folders, [
      saved("al", "2026-01-05T12:00:00"),
      saved("Zezima (Deadman)"),
      saved("Bo", "2026-01-04T12:00:00"),
    ]).map(({ name, count, account }) => [name, count, account]),
    [
      ["Al", 2, "id of al"],
      ["Bo", 0, "id of Bo"],
      ["Zezima-Deadman", 1, "id of Zezima (Deadman)"],
    ],
  );
});

test("keeps new items apart that are called the same", () => {
  const hats = shots(
    "Collection Log/Collection log (Chompy bird hat) 2026-01-01_12-00-00",
    "Collection Log/Collection log (Chompy bird hat) 2026-01-01_12-00-08",
  );
  assert.equal(buildTimeline(hats)!.shots.length, 2);
  // Dink's come in after each.
  const sent = hats.map((shot, i) => ({
    ...shot,
    id: "sent" + i,
    taken: ["2026-01-01T12:00:03", "2026-01-01T12:00:11"][i],
    value: 0,
  }));
  assert.equal(buildTimeline([...hats, ...sent])!.shots.length, 2);
});

test("counts what is in the folder and the account once", () => {
  const folder = shots(
    "Levels/Magic(98) 2026-01-01",
    "Levels/Magic(99) 2026-01-02",
    "Pets/Pet 2026-01-03",
    "Deaths/Death 2026-01-04_12-00-00",
    "Deaths/Death 2026-01-04_12-00-20",
  ).map((shot) => ({ ...shot, read: undefined }));
  const event = (kind: ShotKind, title: string, taken: string, rest = {}) => ({
    ...{ id: taken + title, folder: "Al", kind, title, taken },
    ...{ number: null, value: null, read, ...rest },
  });
  const timeline = buildTimeline([
    ...folder,
    // The same file, uploaded.
    event("level", "Magic", "2026-01-01T12:00:00", { number: 98 }),
    // From Dink.
    event("level", "Magic", "2026-01-02T12:00:04", { number: 99 }),
    event("pet", "Baby mole", "2026-01-03T12:00:04"),
    event("death", "Death", "2026-01-04T12:00:03", { value: 5 }),
    event("death", "Death", "2026-01-04T12:00:23", { value: 5 }),
    event("death", "Death", "2026-01-04T12:05:00", { value: 5 }),
    // Cannot go any higher, which is not another level.
    event("level", "Magic", "2026-01-05T12:00:00", { number: 127 }),
  ])!;
  assert.equal(timeline.shots.length, 7);
  const [{ pictured, highlights: others, gains, deaths, days }] =
    months(timeline);
  assert.equal(deaths, 3);
  assert.deepEqual(gains, [{ skill: "Magic", to: 99 }]);
  const highlights = [...pictured, ...others];
  assert.deepEqual(
    highlights.map(({ title }) => title),
    ["Baby mole", "99 Magic", "200M Magic XP", "98 Magic"],
  );
  // The picture from the account, as the folder cannot be read.
  assert.ok(highlights.every(({ shot }) => shot.read));
  assert.deepEqual(days.at(-1)!.gains, []);
});

test("finds which in the folder are in the account", () => {
  const [level, death, second, own, chat] = [
    "Levels/Attack(50) 2026-01-02_12-00-00",
    "Deaths/Death 2026-01-02_13-00-00",
    "Deaths/Death 2026-01-02_13-00-20",
    "Levels/Attack(51) 2026-01-03_12-00-00",
    "Hello 2026-01-04_12-00-00",
  ].map((name) => shots(name, "Levels/Cooking(2) 2020-01-01"));
  const folder = [level, death, second, own, chat].map(([first]) => first);
  const saved = (
    shot: (typeof folder)[number],
    hash: string,
    taken = shot.taken,
    value = shot.value,
  ) => ({ ...shot, id: hash, folder: "al", hash, taken, value });
  const same = findSame(folder, [
    saved(level[0], "same file"),
    // Dink's is a little later, and only of one of the two deaths.
    saved(death[0], "from Dink", "2026-01-02T13:00:05", 1000),
    // Another of the same name is not the same.
    saved(chat[0], "other", "2026-01-04T12:00:05"),
  ]);
  assert.deepEqual(
    folder.map((shot) => same.get(shot)?.hash),
    ["same file", "from Dink", undefined, undefined, undefined],
  );
});

const everySkill = (
  "Attack Strength Defence Ranged Prayer Magic Runecraft Hitpoints Crafting " +
  "Mining Smithing Fishing Cooking Firemaking Woodcutting Agility Herblore " +
  "Thieving Fletching Slayer Farming Construction Hunter Sailing"
).split(" ");
const all99 = (year: number, skills: string[]) =>
  skills.map((skill, i) => `Levels/${skill}(99) ${year}-01-${10 + (i % 20)}`);
const maxedOf = (timeline: ReturnType<typeof buildTimeline>) =>
  timeline!.shots
    .filter(({ kind }) => kind === "maxed")
    .map(({ taken, number }) => [taken.slice(0, 10), number]);

test("says when the last 99 of all was", () => {
  const most = everySkill.filter((skill) => skill !== "Prayer");
  const timeline = buildTimeline(
    shots(...all99(2026, most), "Levels/Prayer(99) 2026-02-03"),
  )!;
  assert.deepEqual(maxedOf(timeline), [["2026-02-03", 2376]]);
  assert.equal(timeline.maybeMaxed, undefined);
  const { pictured, capes, maxed } = months(timeline).at(-1)!;
  assert.ok(maxed);
  assert.equal(pictured[0].title, "Maxed");
  assert.equal(pictured[0].item, "Max cape");
  assert.deepEqual(
    capes.map(({ title }) => title),
    ["99 Prayer"],
  );
  // A shared one is built from these again.
  assert.deepEqual(maxedOf(buildTimeline(timeline.shots)), maxedOf(timeline));
});

test("needed no Sailing before it came out", () => {
  const before = all99(2025, everySkill.slice(0, -1));
  assert.deepEqual(maxedOf(buildTimeline(shots(...before))), [
    ["2025-01-29", 2277],
  ]);
  const after = all99(2026, everySkill.slice(0, -1));
  assert.deepEqual(maxedOf(buildTimeline(shots(...after))), []);
});

test("asks about the last 99 when others have no screenshot", () => {
  const most = all99(2026, everySkill.slice(3, -1));
  const names = [...most, "Levels/Sailing(99) 2026-02-03"];
  const taken = "2026-02-03T12:00:00";
  const timeline = buildTimeline(shots(...names))!;
  assert.deepEqual(maxedOf(timeline), []);
  assert.deepEqual(timeline.maybeMaxed, { skill: "Sailing", taken });

  const confirmed = buildTimeline(shots(...names), undefined, {
    [taken]: true,
  });
  assert.deepEqual(maxedOf(confirmed), [["2026-02-03", 2376]]);
  assert.equal(confirmed!.maybeMaxed, undefined);

  // The same one again says nothing, and another skill that went on does.
  const again = shots(...names, "Levels/Sailing(99) 2026-02-05");
  assert.equal(buildTimeline(again)!.maybeMaxed?.taken, taken);
  const later = shots(...names, "Levels/Attack(98) 2026-02-05");
  assert.equal(buildTimeline(later)!.maybeMaxed?.wasNot, true);
  // Too few to be close.
  assert.equal(buildTimeline(shots(...most.slice(5)))!.maybeMaxed, undefined);
});

test("puts maxing at the time that was looked up", () => {
  const most = all99(2026, everySkill.slice(3, -1));
  const names = [...most, "Levels/Sailing(99) 2026-02-03"];
  const maxedWith = (...when: string[]) =>
    buildTimeline(shots(...names), undefined, { "2026-02-03T12:00:00": when })!;
  // It has the picture of the 99 that it was with.
  const [same] = maxedWith("2026-02-03T12:00:03").shots.filter(
    ({ kind }) => kind === "maxed",
  );
  assert.equal(same.taken, "2026-02-03T12:00:00");
  assert.ok(same.read);
  // The last one has no screenshot here, and neither did the first time.
  const twice = maxedWith("2026-03-05T18:00:00", "2025-09-21T15:08:47");
  assert.deepEqual(maxedOf(twice), [
    ["2025-09-21", 2277],
    ["2026-03-05", 2376],
  ]);
  const last = months(twice).at(-1)!;
  assert.deepEqual(
    last.pictured.map(({ shot }) => shot.read),
    [undefined],
  );
  assert.ok(last.maxed);
  assert.deepEqual(last.capes, []);
});

test("has 99s without a screenshot around when they were", () => {
  const taken = shots(
    "Levels/Magic(99) 2026-02-02",
    "Levels/Cooking(97) 2026-02-05",
    "Levels/Cooking(98) 2026-02-07",
    "Levels/Mining(60) 2026-06-20",
  );
  const looked = [
    looked99("Cooking", "2026-02-07T10:20:00", "2026-02-28T17:54:00"),
    looked99("Fishing", "2026-04-01T10:00:00", "2026-04-07T09:00:00"),
    // There is a screenshot of this one.
    looked99("Magic", "2026-02-01T10:00:00", "2026-02-06T09:00:00"),
  ];
  const timeline = buildTimeline([...taken, ...looked])!;
  const [february, april, june] = months(timeline);
  const capesOf = ({ capes }: Month) =>
    capes.map(({ title, item, since }) => [title, item, since]);
  assert.deepEqual(capesOf(february), [
    ["99 Magic", "Magic cape", undefined],
    ["99 Cooking", "Cooking cape", "2026-02-07"],
  ]);
  assert.deepEqual(february.gains, [{ skill: "Magic", to: 99 }]);
  assert.equal(february.days.length, 3);
  // Nothing else was in that month.
  assert.deepEqual(capesOf(april), [
    ["99 Fishing", "Fishing cape", "2026-04-01"],
  ]);
  assert.deepEqual([april.month, april.days], ["2026-04", []]);
  assert.equal(june.month, "2026-06");
  assert.equal(timeline.daysPlayed, 4);
  // They are in a shared one too.
  const again = buildTimeline(timeline.shots)!;
  assert.deepEqual(months(again).map(capesOf), months(timeline).map(capesOf));
});
