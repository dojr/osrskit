import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item, StorageInfo } from "./data.ts";
import { ownedElsewhere, stashUnits } from "./owned-elsewhere.ts";
import { stashLabel } from "./stash.ts";
import { stashSlots } from "./stash-sets.ts";
import { items } from "@osrskit/game-data/items";
import notes from "./stash-notes.json" with { type: "json" };

const row = (
  storage: string,
  id: number,
  item_name: string,
  more?: Partial<Item>,
): Item => ({
  category: storage.startsWith("POH ") ? "poh" : "bank",
  storage,
  item_id: String(id),
  item_name,
  noted: "False",
  quantity: 1,
  updated: "",
  ...more,
});
const storage = (name: string, more?: Partial<StorageInfo>): StorageInfo => ({
  category: name.startsWith("POH ") ? "poh" : "bank",
  name,
  observed: true,
  ...more,
});
const unit = (id: number, more?: Partial<StorageInfo>) =>
  storage(stashLabel("STASH #" + id), { category: "stash", ...more });
const bank = storage("Bank");

/** What it says about each piece a unit takes, and how many are missing. */
function needs(id: number, rows: Item[], storages = [bank]) {
  const found = ownedElsewhere({ rows, storages }).requirementsOf(
    stashLabel("STASH #" + id),
  )!;
  return [found.pieces.map(({ owned }) => owned), found.missing];
}
const summary = (sections: { name: string; group?: string; note?: string }[]) =>
  sections.map(({ name, group, note }) => [group, name, note]);

test("knows every STASH unit, and no item fits twice in one", () => {
  assert.equal(stashUnits.size, 119);
  for (const [name, { pieces, sets }] of stashUnits) {
    assert.ok(!name.startsWith("STASH"), name);
    for (const slots of sets) {
      const ids = slots.flatMap((slot) => [...slot.ids]);
      assert.equal(new Set(ids).size, ids.length, name);
      for (const { piece, ids } of slots)
        if (sets.length === 1) assert.ok(ids.has(piece.id), piece.name);
    }
    assert.ok(pieces.length, name);
  }
});

test("has the note of everything a STASH unit takes", () => {
  const ids = [...Array(100_000).keys()].flatMap((unit) =>
    stashSlots("STASH #" + unit).flatMap((set) =>
      set.flatMap(({ ids }) => ids),
    ),
  );
  const expected = ids.flatMap((id) => {
    const note = items.noteOf(id);
    return note === undefined ? [] : [[String(note), id]];
  });
  assert.deepEqual(notes, Object.fromEntries(expected));
});

test("says where the requirements of a STASH unit are", () => {
  const rows = [
    row("Bank", 1093, "Rune plateskirt", { quantity: 1200 }),
    row("Inventory", 1093, "Rune plateskirt"),
    row("Bank", 5716, "Dragon spear(p+)"),
  ];
  assert.deepEqual(needs(29035, rows), [
    [
      undefined,
      "You have Dragon spear(p+) in Bank",
      "You have 1,200 in Bank, 1 in Inventory",
    ],
    1,
  ]);
});

test("only counts the variants that are accepted", () => {
  // An uncharged glory for one unit, and any for the other.
  const glory = (id: number, name: string) => [row("Bank", id, name)];
  assert.equal(needs(29012, glory(1712, "Amulet of glory(4)"))[1], 3);
  assert.equal(needs(29012, glory(1704, "Amulet of glory"))[1], 2);
  assert.equal(needs(29030, glory(1712, "Amulet of glory(4)"))[1], 2);
  assert.equal(needs(29030, glory(19707, "Amulet of eternal glory"))[1], 2);
  // A crystal bow needs charges, and mystic robes have to be the blue ones.
  assert.equal(needs(29050, [row("Bank", 23985, "Crystal bow")])[1], 1);
  assert.equal(needs(29017, [row("Bank", 4099, "Mystic hat (dark)")])[1], 3);
});

test("counts notes, but lists them after the item itself", () => {
  const noted = { noted: "True", quantity: 5 };
  const rows = [
    row("Bank", 1128, "Rune platebody", noted),
    row("Inventory", 1127, "Rune platebody"),
    row("Bank", 7343, "Rune shield (h2)", noted),
  ];
  assert.deepEqual(needs(29017, rows)[0], [
    undefined,
    undefined,
    "You have 1 in Inventory, 5 in Bank (noted)",
  ]);
  assert.deepEqual(needs(29022, rows)[0], [
    undefined,
    "You have Rune shield (h2) × 5 in Bank (noted)",
  ]);
});

test("wants a whole set where a mix is refused", () => {
  const helm = row("Bank", 4753, "Verac's helm");
  const flail = row("Bank", 4982, "Verac's flail 100");
  const brassard = row("Bank", 4757, "Verac's brassard");
  const skirt = row("Bank", 4759, "Verac's plateskirt");
  const other = row("Bank", 4722, "Dharok's platelegs");
  assert.deepEqual(needs(29042, []), [[undefined], 4]);
  assert.equal(needs(29042, [helm, flail, brassard, other])[1], 1);
  assert.equal(needs(29042, [helm, flail, brassard, skirt])[1], 0);
  // Broken, so it cannot be worn.
  const broken = row("Bank", 4980, "Verac's helm 0");
  assert.equal(needs(29042, [broken, flail, brassard, skirt])[1], 1);

  const hat = row("Bank", 6400, "Menaphite red hat");
  const top = row("Bank", 6394, "Menaphite purple top");
  const kilt = row("Bank", 6406, "Menaphite red kilt");
  assert.equal(needs(29045, [hat, top, kilt])[1], 1);
});

test("leaves out what cannot be fetched", () => {
  const whip = (storage: string, more?: Partial<Item>) =>
    needs(29059, [row(storage, 4151, "Abyssal whip", more)])[1];
  assert.equal(whip("Bank"), 2);
  assert.equal(whip("Looting Bag", { category: "carryable" }), 2);
  assert.equal(whip("STASH", { category: "stash" }), 3);
  assert.equal(whip("Gravestone", { category: "death" }), 3);
  assert.equal(whip("Grand Exchange Offers", { category: "world" }), 3);
  assert.equal(whip("POH Boss Lair Display"), 3);
  assert.equal(whip("POH Armour Case"), 2);
});

test("knows what an Ultimate Ironman cannot get to", () => {
  const without = (rows: Item[]) =>
    needs(29017, rows, [storage("Inventory")])[1];
  const hat = row("POH Magic Wardrobe", 4089, "Mystic hat");
  assert.equal(without([hat]), 3);
  assert.equal(needs(29017, [hat])[1], 2);
  const bagged = row("Looting Bag", 4089, "Mystic hat", {
    category: "carryable",
  });
  assert.equal(without([bagged]), 3);
  assert.equal(without([{ ...bagged, storage: "Inventory" }]), 2);
});

test("lists the STASH units that can be filled", () => {
  const rows = [
    row("Bank", 1635, "Gold ring"),
    row("Bank", 1654, "Gold necklace"),
    row("Bank", 1351, "Bronze axe"),
    row("Bank", 1061, "Leather boots"),
    row("Bank", 1949, "Chef's hat"),
    row("Bank", 1137, "Iron med helm"),
    row("Bank", 1639, "Emerald ring"),
    // Filled already.
    row(stashLabel("STASH #28977"), 1639, "Emerald ring", {
      category: "stash",
    }),
  ];
  const { sections, contested } = ownedElsewhere({
    rows,
    storages: [bank, unit(34736), unit(34738, { built: false }), unit(28959)],
  }).stashes();
  assert.deepEqual(summary(sections), [
    ["Ready to fill", "Varrock, Aris's tent", "Beginner"],
    ["Ready once built", "Lumbridge, Bob's Axes", "Beginner"],
    [
      "One item short",
      "Varrock, Fine Clothes",
      "Beginner · may be filled already",
    ],
    ["One item short", "Rimmington mine", "Easy · may be filled already"],
    ["One item short", "Wizards' Tower bridge", "Easy"],
  ]);
  assert.equal(contested, false);
});

test("says when units want the same item", () => {
  const rows = (quantity: number) => [
    row("Bank", 10394, "Flared trousers"),
    row("Bank", 1052, "Cape of Legends", { quantity }),
    row("Bank", 4151, "Abyssal whip"),
    row("Bank", 6135, "Spined chaps"),
    row("Bank", 2572, "Ring of wealth"),
    row("Bank", 5547, "Death tiara"),
  ];
  const contested = (quantity: number) =>
    ownedElsewhere({ rows: rows(quantity), storages: [bank] }).stashes()
      .contested;
  assert.equal(contested(1), true);
  assert.equal(contested(2), false);
});

test("lists the costume sets that can be completed", () => {
  const rows = [
    row("POH Armour Case", 13258, "Angler hat"),
    row("POH Armour Case", 13259, "Angler top"),
    row("Bank", 13260, "Angler waders"),
    row("Inventory", 13261, "Angler boots"),
    // Nothing of these is in the house yet.
    row("Bank", 5574, "Initiate sallet"),
    row("Bank", 5575, "Initiate hauberk"),
    // The name of a piece, but another item.
    row("POH Treasure Chest (Easy)", 10458, "Saradomin robe top"),
    row("Bank", 4041, "Saradomin cloak"),
    row("Bank", 9771, "Agility cape"),
    row("Bank", 9772, "Agility hood"),
  ];
  const stored = ownedElsewhere({
    rows,
    storages: [
      bank,
      storage("POH Armour Case"),
      storage("POH Treasure Chest (Easy)"),
      // The set may be in there already.
      storage("POH Cape Rack", { observed: false }),
    ],
  });
  const { sections } = stored.costumes();
  assert.deepEqual(summary(sections), [
    ["Ready to complete", "Angler's outfit", "Armour Case"],
    ["One piece short", "Initiate armour", "Armour Case"],
  ]);
  assert.deepEqual(
    sections[0].slots?.map((piece) => ("id" in piece ? piece.owned : "stored")),
    ["stored", "stored", "You have 1 in Bank", "You have 1 in Inventory"],
  );
});
