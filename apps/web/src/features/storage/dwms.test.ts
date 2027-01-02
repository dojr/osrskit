import assert from "node:assert/strict";
import { test } from "node:test";
import { DwmsError, isDwmsCsv, toStorageJson } from "./dwms.ts";

const header = "ID,Name,Quantity,Storage Category,Storage Type\n";
/** Each location's items as [id, name, quantity], with notes marked. */
function read(...rows: string[]) {
  // Java ends rows the way the computer does, but the header always with \n.
  const text = header + rows.map((row) => row + "\r\n").join("");
  assert.ok(isDwmsCsv(text));
  const { containers } = JSON.parse(toStorageJson(text));
  return Object.fromEntries(
    containers.map(({ category, name, items }: any) => [
      category + "/" + name,
      items.map(({ id, name, quantity, noted }: any) =>
        noted ? [id, name, quantity, "noted"] : [id, name, quantity],
      ),
    ]),
  );
}

test("lists locations under the names storage.json has", () => {
  assert.deepEqual(
    read(
      "4151,Abyssal whip,1,world,Bank",
      "139,Prayer potion(1),40,world,Potion Storage",
      "10499,Ava's accumulator,1,poh,Magic Wardrobe",
      "440,Iron ore,7,sailing,Boat 2",
      "995,Coins,1000,coins,Blast Furnace",
      "440,Iron ore,5,world,Blast Furnace",
      "995,Coins,10,death,Grave",
      "560,Death rune,3,carryable,Rune Pouch",
    ),
    {
      "bank/Bank": [[4151, "Abyssal whip", 1]],
      "bank/Potion Storage": [[139, "Prayer potion(1)", 40]],
      "poh/POH Magic Wardrobe": [[10499, "Ava's accumulator", 1]],
      "sailing/Sailing Boat 2": [[440, "Iron ore", 7]],
      "coins/Blast Furnace Coffer": [[995, "Coins", 1000]],
      "world/Blast Furnace": [[440, "Iron ore", 5]],
      "death/Gravestone": [[995, "Coins", 10]],
      "carryable/Rune Pouch": [[560, "Death rune", 3]],
    },
  );
});

test("does not count coins twice", () => {
  assert.deepEqual(
    read(
      "995,Coins,500,carryable,Inventory",
      "995,Coins,500,coins,Inventory",
      "995,Coins,900,coins,Bank",
      "995,Coins,900,world,Bank",
      "995,Coins,20,coins,Looting Bag",
    ),
    {
      "carryable/Inventory": [[995, "Coins", 500]],
      "bank/Bank": [[995, "Coins", 900]],
    },
  );
});

test("adds up items that do not stack, apart from notes", () => {
  assert.deepEqual(
    read(
      "385,Shark,1,carryable,Inventory",
      "385,Shark (noted),50,carryable,Inventory",
      "385,Shark,1,carryable,Inventory",
    ),
    {
      "carryable/Inventory": [
        [385, "Shark", 2],
        [385, "Shark", 50, "noted"],
      ],
    },
  );
});

test("does not take minigame points for the item they are shown as", () => {
  assert.deepEqual(
    read(
      "563,Telekinetic Points,300,minigames,Mage Training Arena",
      "964,Points,120,minigames,Slayer",
      "-2,Mox resin,900,minigames,Mastering Mixology",
      "11725,Super ranging (1),12,minigames,Nightmare Zone",
      "563,Law rune,8,carryable,Inventory",
    ),
    {
      "minigames/Mage Training Arena": [[0, "Telekinetic pizzazz points", 300]],
      "minigames/Slayer": [[0, "Slayer reward points", 120]],
      "minigames/Mastering Mixology": [[0, "Mox resin", 900]],
      "minigames/Nightmare Zone": [[11725, "Super ranging (1)", 12]],
      "carryable/Inventory": [[563, "Law rune", 8]],
    },
  );
});

test("tells STASH units with the same name apart by what is in them", () => {
  assert.deepEqual(
    read(
      "2497,Black d'hide chaps,1,stash,Agility Pyramid",
      "20374,Zamorak godsword (or),1,stash,Varrock Castle",
      "1361,Black axe,1,stash,Varrock Castle",
      "638,Green robe top,1,stash,Varrock Castle",
      "1,Something,1,stash,A new place",
    ),
    {
      "stash/STASH #29022": [[2497, "Black d'hide chaps", 1]],
      "stash/STASH #29055": [[20374, "Zamorak godsword (or)", 1]],
      "stash/STASH #28983": [[1361, "Black axe", 1]],
      "stash/STASH #28970": [[638, "Green robe top", 1]],
      "stash/A new place": [[1, "Something", 1]],
    },
  );
});

test("reads an export with nothing in it", () => {
  assert.deepEqual(read(), {});
});

test("explains combined exports and refuses anything else", () => {
  const combined = "ID,Name,Quantity\n995,Coins,5\n";
  assert.ok(isDwmsCsv(combined));
  assert.throws(() => toStorageJson(combined), DwmsError);
  // Cut off in the middle of a row.
  assert.throws(() => read("995,Coins,5,world"), /Invalid/);
  // Anything else is left for the storage.json reader to refuse.
  assert.equal(toStorageJson('{"version":1}'), '{"version":1}');
  assert.ok(!isDwmsCsv('{"version":1}'));
});

test("reads a synced CSV, with its names and times", () => {
  const synced =
    "category,storage,item_id,item_name,noted,quantity,updated\r\n";
  const text =
    synced +
    [
      "carryable,Herb Sack,,Grimy guam leaf,False,4,2026-12-22 01:01 UTC",
      "carryable,Inventory,386,Shark,True,50,",
      "coins,Inventory Coins,995,Coins,False,500,",
      'death,"Active Deathpile (3200,3201,0)",995,Coins,False,10,',
      "",
    ].join("\r\n");
  // The same file is written again, so it is followed.
  assert.ok(!isDwmsCsv(text));
  assert.deepEqual(JSON.parse(toStorageJson(text)).containers, [
    {
      category: "carryable",
      name: "Herb Sack",
      updatedAt: "2026-12-22T01:01Z",
      observed: true,
      items: [{ id: 0, name: "Grimy guam leaf", noted: false, quantity: 4 }],
    },
    {
      category: "carryable",
      name: "Inventory",
      updatedAt: "",
      observed: true,
      items: [{ id: 386, name: "Shark", noted: true, quantity: 50 }],
    },
    {
      category: "death",
      name: "Active Deathpile (3200,3201,0)",
      updatedAt: "",
      observed: true,
      items: [{ id: 995, name: "Coins", noted: false, quantity: 10 }],
    },
  ]);
  // Cut off while it was being written.
  assert.throws(() => toStorageJson(text + "carryable,Inv"), /Invalid/);
});
