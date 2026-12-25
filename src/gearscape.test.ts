import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "./data.ts";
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

test("lists each item once, from every storage", () => {
  const text = gearscapeText([
    row("Bank", "4151", "Abyssal whip", 1),
    row("Bank", "995", "Coins", 100),
    row("Bank Coins", "995", "Coins", 100, { copy: true }),
    row("Deathbank (Hespori)", "4151", "Abyssal whip", 2),
    row("STASH", "1163", "Rune full helm", 1),
    row("Slayer", "", "Slayer reward points", 50),
    row("Potion Storage", "", "Super combat potion(1)", 12, {
      potion: { id: 12695, name: "Super combat potion(4)", favourite: false },
    }),
  ]);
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
