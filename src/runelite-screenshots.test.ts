import assert from "node:assert/strict";
import { test } from "node:test";
import {
  folderCharacter,
  readShots,
  suggestShots,
} from "./runelite-screenshots.ts";

const read = async () => new File([], "");
const from = (...paths: string[]) =>
  readShots(paths.map((path) => ({ path: path.split("/"), read })));
const only = (path: string) => {
  const [shot] = from(path);
  if (!shot) return undefined;
  const { kind, title, number, value } = shot;
  return [kind, title, number, value];
};
const at = "2026-12-02_11-46-28.png";

test("reads what each is of from its name", () => {
  const cases: [string, unknown[]][] = [
    ["Levels/Attack(99)", ["level", "Attack", 99, null]],
    ["Levels/combat(126)", ["level", "Combat", 126, null]],
    ["Quests/Quest(Cook's Assistant)", ["quest", "Cook's Assistant", null]],
    ["Deaths/Death", ["death", "Death", null]],
    ["Pets/Pet", ["pet", "Pet", null]],
    [
      "Collection Log/Collection log (Obsidian cape (r))",
      ["collection", "Obsidian cape (r)", null],
    ],
    [
      "Combat Achievements/Combat task (3, 2, 1 - Mage)",
      ["combat-task", "3, 2, 1 - Mage", null],
    ],
    ["Boss Kills/Barrows(1,024)", ["boss", "Barrows", 1024, null]],
    ["Clue Scroll Rewards/Elite(55)", ["clue", "Elite", 55, null]],
    [
      "Valuable Drops/Valuable drop 107 x Dragon arrowtips (195,275 coins)",
      ["drop", "Dragon arrowtips", 107, 195275],
    ],
    [
      "Valuable Drops/Valuable drop Ring (i) (1,000 coins)",
      ["drop", "Ring (i)", 1, 1000],
    ],
    [
      "Untradeable Drops/Untradeable drop Clue scroll (hard)",
      ["drop", "Clue scroll (hard)", 1, null],
    ],
    ["Kingdom Rewards/Kingdom 2026-12-02", ["kingdom", "Kingdom rewards"]],
    ["Chest Loot/The Gauntlet", ["chest", "The Gauntlet", null]],
  ];
  for (const [name, [kind, title, number = null, value = null]] of cases)
    assert.deepEqual(only(`screenshots/Al/${name} ${at}`), [
      kind,
      title,
      number,
      value,
    ]);
});

test("reads the time, also of several in one second", () => {
  const [shot] = from("Al/Levels/Attack(99) 2026-12-02_11-46-28(1).png");
  assert.equal(shot.taken, "2026-12-02T11:46:28");
  assert.equal(shot.folder, "Al");
});

test("leaves out others' deaths and what RuneLite did not take", () => {
  assert.deepEqual(
    from(
      `screenshots/Al/Deaths/Death Zezima ${at}`,
      `screenshots/Al/Friends Chat Kicks/Kick Zezima ${at}`,
      "screenshots/Al/Levels/holiday.png",
      `screenshots/Al/Levels/Attack(99) 2026-13-02_11-46-28.png`,
      `screenshots/Al/invocations/invocationscreenshot ${at}`,
      `Levels/Attack(99) ${at}`,
      `Phone/${at}`,
    ),
    [],
  );
});

test("takes those without a category beside others of RuneLite's", () => {
  assert.deepEqual(
    from(
      `screenshots/Al/${at}`,
      `screenshots/Al/Levels/Attack(2) 2026-12-01_11-46-28.png`,
      `screenshots/Phone/${at}`,
    ).map(({ kind, folder }) => [kind, folder]),
    [
      ["manual", "Al"],
      ["level", "Al"],
    ],
  );
});

test("tells special worlds from hyphens in a name", () => {
  assert.equal(folderCharacter("Iron-Al"), "Iron-Al");
  assert.equal(
    folderCharacter("Al-Demonic Pacts League"),
    "Al (Demonic Pacts League)",
  );
  assert.equal(folderCharacter("Zezima"), "Zezima");
});

test("suggests the best first, and only one of the same moment", () => {
  const shots = from(
    "Al/Levels/Attack(98) 2026-01-01_00-00-00.png",
    "Al/Levels/Attack(99) 2026-01-02_00-00-00.png",
    "Al/Pets/Pet 2026-01-03_00-00-00.png",
    "Al/Collection Log/Collection log (Fire cape) 2026-01-04_00-00-00.png",
    "Al/Boss Kills/TzTok-Jad(1) 2026-01-04_00-00-05.png",
    "Al/Boss Kills/TzTok-Jad(2) 2026-01-05_00-00-00.png",
    "Al/Valuable Drops/Valuable drop Elysian sigil (900,000,000 coins) 2026-01-06_00-00-00.png",
    "Al/Collection Log/Collection log (Elysian sigil) 2026-01-06_00-00-01.png",
    "Al/Valuable Drops/Valuable drop Rune axe (7,000 coins) 2026-01-07_00-00-00.png",
    "Al/Quests/Quest(Dragon Slayer II) 2026-01-08_00-00-00.png",
    "Al/Quests/Quest(Dragon Slayer I) 2026-01-09_00-00-00.png",
    "Al/Collection Log/Collection log (Cape pouch) 2026-01-10_00-00-00.png",
    "Al/Deaths/Death 2026-01-11_00-00-00.png",
  );
  assert.deepEqual(
    suggestShots(shots, (name) =>
      name === "Elysian sigil" ? 900_000_000 : undefined,
    ).map(({ title }) => title),
    ["Pet", "Fire cape", "Elysian sigil", "Attack", "Dragon Slayer II"],
  );
});
