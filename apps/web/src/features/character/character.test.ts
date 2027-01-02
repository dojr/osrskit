import assert from "node:assert/strict";
import test from "node:test";
import {
  combatLevel,
  diaryDone,
  diaryTierDone,
  isComplete,
  logPages,
  logProgress,
  nextLevel,
  readRuneProfile,
  readRuneProfileTime,
  searchLog,
  sortSkills,
  splitCharacterMode,
  totalLevel,
  totalXp,
  levelForXp,
  xpForLevel,
} from "./character.ts";

test("readRuneProfile parses a full RuneProfile account response", () => {
  const profile = readRuneProfile({
    username: "Zezima",
    accountType: { id: 2, key: "ultimate_ironman", name: "Ultimate Ironman" },
    clan: "Iron Clan",
    groupName: null,
    updatedAt: "2026-11-29 14:07:44.876202",
    skills: [
      { name: "Attack", level: 99, xp: 13034431 },
      { name: "Sailing", level: 42, xp: 45500 },
      { name: "Broken", level: -1, xp: 0 },
    ],
    quests: [
      {
        id: 1,
        name: "Cook's Assistant",
        points: 1,
        type: "free",
        state: "finished",
      },
      {
        id: 2,
        name: "Dragon Slayer I",
        points: 2,
        type: "free",
        state: "in_progress",
      },
      {
        id: 3,
        name: "Enter the Abyss",
        points: 0,
        type: "mini",
        state: "not_started",
      },
      { id: 4, name: "Bad", points: 1, type: "free", state: "unknown" },
    ],
    achievementDiaries: [
      {
        areaId: 1,
        area: "Ardougne",
        tiers: [
          { tier: "Easy", completed: 10, total: 10 },
          { tier: "Medium", completed: 12, total: 12 },
          { tier: "Hard", completed: 7, total: 12 },
          { tier: "Elite", completed: 0, total: 8 },
        ],
      },
    ],
    combatAchievements: [
      { id: 1, name: "Easy", completed: 41, total: 41 },
      { id: 2, name: "Medium", completed: 10, total: 64 },
    ],
    combatAchievementPoints: 61,
    combatAchievementTierReached: "Easy",
    collectionLog: {
      obtained: 1,
      total: 1738,
      tabs: [
        {
          name: "Bosses",
          obtained: 1,
          total: 381,
          pages: [
            {
              name: "Abyssal Sire",
              obtained: 1,
              total: 2,
              counters: [
                { label: "Abyssal Sire kills", type: "kc", value: 27 },
                { label: "Personal Best", type: "pb", value: null },
              ],
              items: [
                { id: 13262, name: "Abyssal orphan", quantity: 0 },
                { id: 7979, name: "Abyssal head", quantity: 2 },
              ],
            },
          ],
        },
      ],
    },
  });

  assert.equal(profile.username, "Zezima");
  assert.equal(profile.account, "ultimate_ironman");
  assert.equal(profile.clan, "Iron Clan");
  assert.equal(profile.groupName, undefined);
  assert.equal(profile.updatedAt, "2026-11-29T14:07:44Z");
  assert.equal(profile.skills.length, 2);
  assert.equal(profile.quests.points, 1);
  assert.equal(profile.quests.totalPoints, 3);
  assert.equal(profile.quests.list.length, 3);
  assert.equal(profile.diaries.length, 1);
  assert.equal(diaryTierDone(profile.diaries[0].easy), true);
  assert.equal(diaryTierDone(profile.diaries[0].hard), false);
  assert.equal(diaryDone(profile.diaries[0]), false);
  assert.deepEqual(profile.combatAchievements, {
    tiers: [
      { name: "Easy", completed: 41, total: 41 },
      { name: "Medium", completed: 10, total: 64 },
    ],
    points: 61,
    tierReached: "Easy",
  });
  assert.equal(profile.log?.obtained, 1);
  assert.equal(profile.log?.total, 1738);
  assert.deepEqual(profile.log?.tabs[0].entries[0].counts, [
    { name: "Abyssal Sire kills", count: 27 },
  ]);
  assert.equal(profile.log?.tabs[0].entries[0].observed, true);
});

test("readRuneProfile marks an unsynced collection log as not observed", () => {
  const profile = readRuneProfile({
    username: "Fresh",
    skills: [],
    quests: [],
    achievementDiaries: [],
    collectionLog: {
      obtained: 0,
      total: 1738,
      tabs: [
        {
          name: "Bosses",
          pages: [
            {
              name: "Zulrah",
              counters: [{ label: "Zulrah kills", type: "kc", value: null }],
              items: [{ id: 12921, name: "Pet snakeling", quantity: 0 }],
            },
          ],
        },
      ],
    },
  });
  assert.equal(profile.log?.tabs[0].entries[0].observed, false);
});

test("readRuneProfile rejects malformed answers", () => {
  assert.throws(() => readRuneProfile(null));
  assert.throws(() => readRuneProfile({}));
  assert.throws(() => readRuneProfile({ username: "" }));
});

test("readRuneProfileTime normalizes UTC timestamps", () => {
  assert.equal(
    readRuneProfileTime("2026-03-09 13:29:27.361694"),
    "2026-03-09T13:29:27Z",
  );
  assert.equal(
    readRuneProfileTime("2026-03-09T13:29:27Z"),
    "2026-03-09T13:29:27Z",
  );
  assert.equal(readRuneProfileTime("not a date"), undefined);
});

test("splitCharacterMode separates special world suffixes", () => {
  assert.deepEqual(splitCharacterMode("Zezima"), { name: "Zezima" });
  assert.deepEqual(splitCharacterMode("Zezima (Deadman)"), {
    name: "Zezima",
    mode: "Deadman",
  });
  assert.deepEqual(splitCharacterMode("Zezima (Leagues)"), {
    name: "Zezima",
    mode: "Leagues",
  });
});

test("skill totals, order, XP progress and combat level match the game", () => {
  assert.equal(xpForLevel(1), 0);
  assert.equal(xpForLevel(2), 83);
  assert.equal(xpForLevel(99), 13_034_431);
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(82), 1);
  assert.equal(levelForXp(83), 2);
  assert.equal(levelForXp(13_034_430), 98);
  assert.equal(levelForXp(200_000_000), 99);
  assert.equal(nextLevel({ level: 99, xp: 15_000_000 }), undefined);
  assert.deepEqual(nextLevel({ level: 1, xp: 40 }), {
    left: 43,
    fraction: 40 / 83,
  });

  const maxed = [
    { name: "Sailing", level: 99, xp: 13_034_431 },
    { name: "Attack", level: 99, xp: 13_034_431 },
    { name: "Strength", level: 99, xp: 13_034_431 },
    { name: "Defence", level: 99, xp: 13_034_431 },
    { name: "Hitpoints", level: 99, xp: 13_034_431 },
    { name: "Prayer", level: 99, xp: 13_034_431 },
    { name: "Ranged", level: 99, xp: 13_034_431 },
    { name: "Magic", level: 99, xp: 13_034_431 },
  ];
  assert.equal(combatLevel(maxed), 126);
  assert.equal(totalLevel(maxed), 99 * 8);
  assert.equal(totalXp(maxed), 13_034_431 * 8);
  assert.equal(sortSkills(maxed)[0].name, "Attack");
  assert.equal(sortSkills(maxed).at(-1)?.name, "Sailing");

  const starter = [
    { name: "Attack", level: 1, xp: 0 },
    { name: "Strength", level: 1, xp: 0 },
    { name: "Defence", level: 1, xp: 0 },
    { name: "Hitpoints", level: 10, xp: 1154 },
    { name: "Prayer", level: 1, xp: 0 },
    { name: "Ranged", level: 1, xp: 0 },
    { name: "Magic", level: 1, xp: 0 },
  ];
  assert.equal(combatLevel(starter), 3);
});

test("logProgress prefers reported totals and otherwise deduplicates items", () => {
  assert.deepEqual(logProgress({ obtained: 12, total: 1738, tabs: [] }), {
    obtained: 12,
    total: 1738,
  });
  assert.deepEqual(
    logProgress({
      tabs: [
        {
          name: "Bosses",
          entries: [
            {
              name: "A",
              observed: true,
              counts: [],
              items: [
                { id: 1, name: "Shared", quantity: 1 },
                { id: 2, name: "Missing", quantity: 0 },
              ],
            },
            {
              name: "B",
              observed: true,
              counts: [],
              items: [{ id: 1, name: "Shared", quantity: 1 }],
            },
          ],
        },
      ],
    }),
    { obtained: 1, total: 2 },
  );
});

test("searches items and pages of the whole collection log", () => {
  const page = (
    name: string,
    observed: boolean,
    items: [string, number][],
  ) => ({
    name,
    observed,
    counts: [],
    items: items.map(([name, quantity], i) => ({ id: i + 1, name, quantity })),
  });
  const pages = logPages({
    tabs: [
      {
        name: "Bosses",
        entries: [
          page("Kraken", true, [
            ["Kraken tentacle", 3],
            ["Jar of dirt", 0],
          ]),
          page("Zulrah", false, []),
        ],
      },
      { name: "Other", entries: [page("Slayer", true, [["Trident", 1]])] },
    ],
  });
  assert.deepEqual(pages.map(isComplete), [false, false, true]);
  const found = (term: string, missing = false) =>
    searchLog(pages, term, missing).map(({ page, items }) => [
      page.tab,
      page.name,
      ...items.map(({ name }) => name),
    ]);
  assert.deepEqual(found("jar"), [["Bosses", "Kraken", "Jar of dirt"]]);
  // All of a page's items, when it is the page that was searched for.
  assert.deepEqual(found("kraken"), [
    ["Bosses", "Kraken", "Kraken tentacle", "Jar of dirt"],
  ]);
  assert.deepEqual(found("kraken", true), [
    ["Bosses", "Kraken", "Jar of dirt"],
  ]);
  assert.deepEqual(found("trident"), [["Other", "Slayer", "Trident"]]);
  assert.deepEqual(found("trident", true), []);
  // Nothing is known of its items, but the page is there.
  assert.deepEqual(found("zul", true), [["Bosses", "Zulrah"]]);
});
