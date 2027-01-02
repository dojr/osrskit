import assert from "node:assert/strict";
import { test } from "node:test";
import { identityFixtures } from "../../../../../packages/core/test/identity-fixtures.ts";
import { hasDwms, parseDwmsSaved } from "./dwms-saved.ts";
import { items } from "@osrskit/game-data/items";

const seen = 1767225600000; // 2026-01-01T00:00:00Z

/** The profile file with settings of one invented character. */
function file(settings: string[], { type = "STANDARD" } = {}) {
  return [
    "#RuneLite configuration",
    "rsprofile.rsprofile.AbC-1_x.accountHash=123",
    "rsprofile.rsprofile.AbC-1_x.displayName=Iron Al",
    `rsprofile.rsprofile.AbC-1_x.type=${type}`,
    "loottracker.rsprofile.AbC-1_x.drops_NPC_Goblin={}",
    ...settings.map((line) => "dudewheresmystuff.rsprofile.AbC-1_x." + line),
  ].join("\n");
}
/** Each location's items as [id, name, quantity], with notes marked. */
function read(...settings: string[]) {
  const [character] = parseDwmsSaved(file(settings), items);
  return Object.fromEntries(
    character.export.containers.map(({ category, name, items: list }) => [
      category + "/" + name,
      list.map(({ id, name: item, quantity, noted }) =>
        noted ? [id, item, quantity, "noted"] : [id, item, quantity],
      ),
    ]),
  );
}

test("finds characters and what kind they are", () => {
  const text = file(["accountType=2", "carryable.inventory="], {
    type: "GRID_MASTER",
  });
  assert.ok(hasDwms(text));
  const [{ accountHash, ultimate, export: saved }] = parseDwmsSaved(
    text,
    items,
  );
  assert.deepEqual(
    [accountHash, ultimate, saved.character, saved.mode],
    ["123", true, "Iron Al", "Grid Master"],
  );
  assert.ok(!hasDwms(file([])));
  assert.deepEqual(parseDwmsSaved(file([]), items), []);
});

test("keeps signed account hashes, special modes, and missing display names", () => {
  const { special, unnamed } = identityFixtures;
  const text = [
    "#RuneLite configuration",
    "rsprofile.rsprofile.special.accountHash=" + special.accountHash,
    "rsprofile.rsprofile.special.displayName=" + special.name,
    "rsprofile.rsprofile.special.type=" + special.profileType,
    "dudewheresmystuff.rsprofile.special.carryable.inventory=",
    "rsprofile.rsprofile.unnamed.accountHash=" + unnamed.accountHash,
    "rsprofile.rsprofile.unnamed.type=STANDARD",
    "dudewheresmystuff.rsprofile.unnamed.carryable.inventory=",
  ].join("\n");

  const saved = parseDwmsSaved(text, items);
  assert.deepEqual(
    saved.map(({ accountHash, export: { character, mode } }) => [
      accountHash,
      character,
      mode,
    ]),
    [
      [special.accountHash, special.name, special.mode],
      [unnamed.accountHash, undefined, undefined],
    ],
  );
});

test("reads lists of items, and joins what does not stack", () => {
  assert.deepEqual(
    read(
      "carryable.inventory=385x1,-1x1,385x1,4152x3",
      `stash.28958=${seen};1205x1`,
      `sailing.boat2=${seen};440x7;12;34;5`,
      `poh.magicWardrobe=${seen};10499x1`,
    ),
    {
      "carryable/Inventory": [
        [385, "Shark", 2],
        [4152, "Abyssal whip", 3, "noted"],
      ],
      "stash/STASH #28958": [[1205, "Bronze dagger", 1]],
      "sailing/Sailing Boat 2": [[440, "Iron ore", 7]],
      "poh/POH Magic Wardrobe": [[10499, "Ava's accumulator", 1]],
    },
  );
});

test("reads quantities that are saved in a fixed order", () => {
  assert.deepEqual(
    read(
      `carryable.herbSack=${seen};1,0,0,0,30,0,0,0,0,0,0,0,0,0,0`,
      "minigames.slayer=4321",
      "coins.blastfurnace=5000",
      `world.leprechaun=${seen};1,0,0,1,1,0,0,1,0,0,0,0;1;10;4;500`,
    ),
    {
      "carryable/Herb Sack": [
        [199, "Grimy guam leaf", 1],
        [207, "Grimy ranarr weed", 30],
      ],
      "minigames/Slayer": [[0, "Slayer reward points", 4321]],
      "coins/Blast Furnace Coffer": [[995, "Coins", 5000]],
      "world/Tool Leprechaun": [
        [5341, "Rake", 1],
        [7409, "Magic secateurs", 1],
        [13353, "Gricoller's can", 1],
        [22997, "Bottomless compost bucket", 1],
      ],
    },
  );
});

test("knows when something was seen, if it ever was", () => {
  const [{ export: saved }] = parseDwmsSaved(
    file([
      `carryable.lootingbag=${seen};`,
      "carryable.seedbox=-1;",
      "carryable.runepouch=",
    ]),
    items,
  );
  assert.deepEqual(
    saved.containers.map(({ name, observed, updatedAt }) => [
      name,
      observed,
      updatedAt,
    ]),
    [
      ["Looting Bag", true, "2026-01-01T00:00:00.000Z"],
      ["Seed Box", false, undefined],
      ["Rune Pouch", true, undefined],
    ],
  );
});

test("only has the deathbanks and piles that are still there", () => {
  const [{ export: saved }] = parseDwmsSaved(
    file([
      "minutesPlayed=1000",
      `death.deathbank.a=${seen};995x9;a;false;-1;HESPORI`,
      `death.deathbank.b=${seen};995x9;b;false;${seen};ZULRAH`,
      `death.deathbank.c=${seen};995x9;c;true;-1;VORKATH`,
      "death.deathpile.d=385x1;d;3089,3468,0;true;1042;-1",
      "death.deathpile.e=385x1;e;3089,3469,0;false;550;-1",
      `death.deathpile.f=385x1;f;3089,3470,0;false;0;${seen}`,
    ]),
    items,
  );
  assert.deepEqual(
    saved.containers.map(({ name, deathbank, deathpile }) => [
      name,
      deathbank ?? deathpile,
    ]),
    [
      ["Deathbank (Hespori)", { type: "Hespori", locked: false }],
      ["Deathbank (Vorkath - Locked)", { type: "Vorkath", locked: true }],
      ["Deathpile (3089, 3468)", { minutesLeft: 42 }],
      ["Deathpile (3089, 3469)", { minutesLeft: 5 }],
    ],
  );
});
