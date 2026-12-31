import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item, StorageInfo } from "../storage/data.ts";
import { gearscapeText } from "./gearscape.ts";

const row = (
  storage: string,
  item_id: string,
  item_name: string,
  quantity: number,
  more?: Partial<Item>,
): Item => ({
  category: "world",
  storage,
  item_id,
  item_name,
  noted: "False",
  quantity,
  updated: "",
  ...more,
});

const storages = (...names: string[]) =>
  names.map((name): StorageInfo => ({ category: "", name, observed: true }));

test("lists each item once, from every storage", () => {
  const rows = [
    row("Bank", "4151", "Abyssal whip", 1),
    row("Bank", "995", "Coins", 100),
    row("Bank Coins", "995", "Coins", 100, { copy: true }),
    row("Deathbank (Hespori)", "4151", "Abyssal whip", 2),
    row("STASH", "1163", "Rune full helm", 1),
    row("Slayer", "", "Slayer reward points", 50),
    row("Potion Storage", "", "Super combat potion(1)", 12, {
      potion: { id: 12695, name: "Super combat potion(4)", favourite: false },
    }),
  ];
  const text = gearscapeText({ rows, storages: storages("Bank") });
  assert.deepEqual(text.split("\n"), [
    "Item id\tItem name\tItem quantity",
    "4151\tAbyssal whip\t3",
    "995\tCoins\t100",
    "1163\tRune full helm\t1",
    "12695\tSuper combat potion(4)\t12",
  ]);
  // GearScape's own check of what is pasted.
  assert.match(
    text,
    /^Item id\tItem name\tItem quantity\s(([0-9]+\t([^\t]+)\t[0-9]+\s*)+)$/,
  );
});

test("leaves out what an Ultimate Ironman cannot take out of the costume room", () => {
  const rows = [
    // All of the Void Knight armour, but not the elite one with the same gloves.
    row("POH Armour Case", "8839", "Void knight top", 1),
    row("POH Armour Case", "8840", "Void knight robe", 1),
    row("POH Armour Case", "8842", "Void knight gloves", 1),
    row("POH Armour Case", "13072", "Elite void top", 1),
    // Only one piece, but there is another one to use.
    row("POH Magic Wardrobe", "6916", "Infinity top", 1),
    row("POH Magic Wardrobe", "6918", "Infinity hat", 1),
    row("Inventory", "6918", "Infinity hat", 1),
    // Not part of a set.
    row("POH Cape Rack", "6570", "Fire cape", 1),
  ];
  const ids = (...names: string[]) =>
    gearscapeText({ rows, storages: storages(...names) })
      .split("\n")
      .slice(1)
      .map((line) => line.split("\t")[0]);
  assert.deepEqual(ids("Inventory", "POH Armour Case"), [
    "8839",
    "8840",
    "8842",
    "6918",
    "6570",
  ]);
  assert.equal(ids("Bank", "Inventory").length, 7);
});
