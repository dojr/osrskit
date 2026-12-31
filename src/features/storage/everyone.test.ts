import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "./data.ts";
import {
  matchItems,
  shareItems,
  sumWealth,
  type Member,
  type SharedItem,
} from "./everyone.ts";

const row = (
  storage: string,
  item_name: string,
  quantity: number,
  more?: Partial<Item>,
): Item => ({
  category: "world",
  storage,
  item_id: { Coins: "995", Whip: "4151", Bones: "526" }[item_name] ?? "",
  item_name,
  noted: "False",
  quantity,
  updated: "",
  price: { Coins: 1, Whip: 2_000_000, Bones: 50 }[item_name],
  ...more,
});
const al: Member = {
  id: "a",
  label: "Iron Al",
  rows: [
    row("Bank", "Coins", 100),
    row("Bank Coins", "Coins", 100, { copy: true }),
    row("Death's Coffer", "Coins", 900),
    row("Shed", "Bones", 3),
    row("Bank", "Bones", 10),
    row("Bank", "Bones", 5, { noted: "True", item_id: "527" }),
    row("Slayer", "Points", 7),
  ],
};
const bob: Member = {
  id: "b",
  label: "Bob",
  rows: [row("Bank", "Whip", 1), row("Bank", "Bones", 2)],
};
const brief = (items: SharedItem[]) =>
  items.map(({ name, quantity, value, owners }) => [
    name,
    quantity,
    value,
    owners
      .map(
        ({ label, places }) =>
          label +
          ": " +
          places
            .map(({ storage, quantity }) => storage + " " + quantity)
            .join(", "),
      )
      .join("; "),
  ]);

test("wealth leaves out copies and what cannot be withdrawn", () => {
  assert.deepEqual(sumWealth(al.rows, "price"), {
    value: 100 + 18 * 50,
    coins: 100,
  });
});

test("counts platinum tokens as the coins they are worth", () => {
  const tokens = row("Bank", "Platinum token", 2, {
    item_id: "13204",
    price: 1000,
  });
  assert.deepEqual(sumWealth([tokens], "price"), { value: 2000, coins: 2000 });
});

test("adds up each item, and says who has it and where", () => {
  assert.deepEqual(brief(shareItems([al, bob], "price")), [
    ["Whip", 1, 2_000_000, "Bob: Bank 1"],
    ["Bones", 20, 1000, "Iron Al: Bank 15, Shed 3; Bob: Bank 2"],
    ["Coins", 100, 100, "Iron Al: Bank 100"],
    ["Coins", 900, 0, "Iron Al: Death's Coffer 900"],
    ["Points", 7, 0, "Iron Al: Slayer 7"],
  ]);
});

test("finds items by name, ID or location", () => {
  const items = shareItems([al, bob], "price");
  const names = (term: string) =>
    matchItems(items, term).map(({ name }) => name);
  assert.deepEqual(names("whi"), ["Whip"]);
  assert.deepEqual(names("526"), ["Bones"]);
  assert.deepEqual(names("shed"), ["Bones"]);
  assert.deepEqual(names("zulrah"), []);
});

test("values by high alch when asked", () => {
  const whip = row("Bank", "Whip", 2, { alch: 72_000 });
  assert.equal(sumWealth([whip], "alch").value, 144_000);
  const [item] = shareItems([{ ...bob, rows: [whip] }], "alch");
  assert.equal(item?.value, 144_000);
});
