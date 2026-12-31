import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item, StorageInfo } from "../storage/data.ts";
import {
  betterAlched,
  potionDose,
  runway,
  splitUp,
  suppliesIn,
  supplyKind,
  unseen,
} from "./tidy.ts";

const row = (
  storage: string,
  id: number,
  item_name: string,
  quantity = 1,
  more?: Partial<Item>,
): Item => ({
  category: "carryable",
  storage,
  item_id: id ? String(id) : "",
  item_name,
  noted: "False",
  quantity,
  updated: "",
  ...more,
});
const storage = (name: string, more?: Partial<StorageInfo>): StorageInfo => ({
  category: "world",
  name,
  observed: true,
  ...more,
});
const bank = [storage("Bank")];

test("tells doses from charges", () => {
  assert.deepEqual(potionDose("Prayer potion(3)"), ["Prayer potion", 3]);
  assert.deepEqual(potionDose("Saradomin brew(4)"), ["Saradomin brew", 4]);
  assert.deepEqual(potionDose("Super restore(1)"), ["Super restore", 1]);
  assert.deepEqual(potionDose("Moonlight moth mix (2)"), [
    "Moonlight moth mix",
    2,
  ]);
  for (const name of [
    "Amulet of glory(4)",
    "Ring of dueling(2)",
    "Waterskin(4)",
    "Ranarr potion (unf)",
    "Weapon poison(++)",
    "Shark",
  ])
    assert.deepEqual(potionDose(name), [name, 0]);
});

test("finds what is split up, with the most to move first", () => {
  const rows = [
    row("Bank", 1513, "Magic logs", 4000, { price: 1000 }),
    row("Sailing Boat 1", 1513, "Magic logs", 300, { price: 1000 }),
    // Counted in doses, whatever they are in.
    row("Bank", 2434, "Prayer potion(4)", 10, { price: 8000 }),
    row("Potion Storage", 143, "Prayer potion(1)", 100, {
      price: 2000,
      potion: { id: 2434, name: "Prayer potion(4)", favourite: true },
    }),
    row("Bank", 5295, "Ranarr seed", 5),
    row("Seed Vault", 5295, "Ranarr seed", 50),
    // Two stacks in one place are not split up.
    row("Bank", 385, "Shark", 5),
    row("Bank", 385, "Shark", 6),
  ];
  assert.deepEqual(
    splitUp({ rows, storages: bank }).map(({ name, away, piles }) => [
      name,
      away,
      piles.map(({ storage, quantity }) => [storage, quantity]),
    ]),
    [
      [
        "Magic logs",
        300_000,
        [
          ["Bank", 4000],
          ["Sailing Boat 1", 300],
        ],
      ],
      [
        "Prayer potion",
        80_000,
        [
          ["Potion Storage", 100],
          ["Bank", 40],
        ],
      ],
      [
        "Ranarr seed",
        0,
        [
          ["Seed Vault", 50],
          ["Bank", 5],
        ],
      ],
    ],
  );
});

test("does not count what is in several places on purpose", () => {
  const elsewhere = (storage: string, category: string, id = 560) =>
    splitUp({
      rows: [
        row("Bank", id, "Item", 5),
        row(storage, id, "Item", 5, { category }),
      ],
      storages: bank,
    }).length;
  assert.equal(elsewhere("Looting Bag", "carryable"), 1);
  assert.equal(elsewhere("Looting Bag", "carryable", 995), 0);
  assert.equal(elsewhere("Rune Pouch", "carryable"), 0);
  assert.equal(elsewhere("Inventory", "carryable"), 0);
  assert.equal(elsewhere("Gravestone", "death"), 0);
  assert.equal(elsewhere("STASH", "stash"), 0);
  assert.equal(elsewhere("POH Armour Case", "poh"), 0);
});

test("treats an Ultimate Ironman's inventory as storage", () => {
  const rows = [
    row("Inventory", 561, "Nature rune", 5),
    // A note, which has another ID.
    row("Inventory", 1514, "Magic logs", 40, { noted: "True" }),
    row("Sailing Boat 1", 1513, "Magic logs", 300),
  ];
  assert.deepEqual(
    splitUp({ rows, storages: [storage("Inventory")] }).map(({ name }) => name),
    ["Magic logs"],
  );
});

test("lists what is worth more alched than sold", () => {
  const rows = [
    // 38,400 - 100 against 38,000 - 760.
    row("Bank", 1319, "Rune 2h sword", 200, { price: 38_000, alch: 38_400 }),
    row("Inventory", 1319, "Rune 2h sword", 10, {
      price: 38_000,
      alch: 38_400,
    }),
    // Only the tax makes this one worth it.
    row("Bank", 1213, "Rune dagger", 1, { price: 5000, alch: 5001 }),
    row("Bank", 1303, "Rune longsword", 1, { price: 5000, alch: 5000 }),
    row("Bank", 4151, "Abyssal whip", 1, { price: 2_000_000, alch: 72_000 }),
    row("Bank", 6570, "Fire cape", 1),
    row("Equipment", 1127, "Rune platebody", 1, { price: 1, alch: 39_000 }),
  ];
  const items = betterAlched({ rows, storages: bank }, 100);
  assert.deepEqual(
    items.map(({ name, quantity, profit }) => [name, quantity, profit]),
    [
      ["Rune 2h sword", 210, 1060],
      ["Rune dagger", 1, 1],
    ],
  );
  assert.deepEqual(betterAlched({ rows, storages: bank }, undefined), []);
});

test("lists storages that were never seen, or long ago", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  const storages = [
    storage("Bank", { updated: "2026-12-25 10:00 UTC" }),
    storage("Seed Vault", { updated: "2026-10-01 10:00 UTC" }),
    storage("Tackle Box", { updated: "2026-09-01 10:00 UTC", imported: true }),
    storage("Coal Bag", { observed: false }),
    storage("Gravestone", { category: "death", observed: false }),
  ];
  const { complete, never, old } = unseen({ rows: [], storages }, now);
  assert.equal(complete, true);
  assert.deepEqual(
    never.map(({ name, how }) => [name, how]),
    [
      ["Coal Bag", "Check or empty it once."],
      [
        "119 of 119 units",
        "Open the STASH chart in your house, or the noticeboard in Watson's.",
      ],
    ],
  );
  assert.deepEqual(
    old.map(({ name }) => name),
    ["Tackle Box", "Seed Vault"],
  );
});

test("knows when an export only has what is not empty", () => {
  const rows = [row("Bank", 385, "Shark")];
  const { complete, never } = unseen({ rows, storages: bank }, Date.now());
  assert.equal(complete, false);
  assert.deepEqual(never, []);
});

test("works out how long supplies last", () => {
  const stacks = suppliesIn({
    rows: [
      row("Bank", 2434, "Prayer potion(4)", 78),
      row("Potion Storage", 143, "Prayer potion(1)", 100),
      row("Bank", 560, "Death rune", 900),
      row("Rune Pouch", 560, "Death rune", 100),
    ],
    storages: bank,
  });
  const prayer = { name: "Prayer potion", id: "2434", perTrip: 16 };
  const runes = { name: "Death rune", id: "560", perTrip: 300 };
  const { lines, first } = runway(
    [prayer, runes, { name: "Shark", id: "385", perTrip: 0 }],
    stacks,
  );
  assert.deepEqual(
    lines.map(({ stack, trips }) => [stack?.quantity, trips]),
    [
      [412, 25],
      [1000, 3],
      [undefined, undefined],
    ],
  );
  assert.equal(first?.supply, runes);
  // Nothing left of one means no more trips.
  const gone = runway(
    [prayer, { name: "Shark", id: "385", perTrip: 5 }],
    stacks,
  );
  assert.equal(gone.first?.trips, 0);
  assert.deepEqual(
    stacks.map((stack) => supplyKind(stack).kind),
    ["Runes", "Potions"],
  );
});
