import assert from "node:assert/strict";
import { test } from "node:test";
import { items } from "../../shared/items.ts";
import type { AccountFacts } from "./account-facts.ts";
import { openPatches, patches } from "./patches.ts";
import data from "./prep-facts.json" with { type: "json" };
import { purposeOf, usesFor } from "./uses.ts";

const idOf = (name: string) => {
  const item = items.find(name);
  assert.ok(item, name);
  return item.id;
};
const account = (
  levels: AccountFacts["levels"],
  more: Partial<AccountFacts> = {},
): AccountFacts => ({
  ultimate: true,
  levels,
  quests: [],
  diaries: {},
  ...more,
});
/** Ways to use up this much of an item, with other things that are owned. */
const uses = (
  name: string,
  quantity: number,
  {
    has = {},
    slots = 28,
    account,
  }: {
    has?: Record<string, number>;
    slots?: number;
    account?: AccountFacts;
  } = {},
) =>
  usesFor(
    { id: idOf(name), quantity },
    {
      items,
      slots,
      account,
      owned: Object.entries({ ...has, [name]: quantity }).map(
        ([name, quantity]) => ({ id: idOf(name), quantity }),
      ),
    },
  );
const way = (list: ReturnType<typeof uses>, made: string) => {
  const found = list.find(({ makes }) => makes?.name === made);
  assert.ok(found, made);
  return found;
};
const lacks = ({ missing }: ReturnType<typeof uses>[number]) =>
  Object.fromEntries(missing.map(({ name, quantity }) => [name, quantity]));

test("follows a herb up to the potion", () => {
  const brew = way(
    uses("Grimy toadflax", 100, { has: { "Crushed nest": 40 } }),
    "Saradomin brew(3)",
  );
  assert.equal(brew.uses, 100);
  assert.equal(brew.makes?.quantity, 100);
  assert.deepEqual(lacks(brew), { "Vial of water": 100, "Crushed nest": 60 });
  // 8 to clean one and 180 to finish the potion.
  assert.deepEqual(brew.experience, [{ skill: "Herblore", amount: 18_800 }]);
  assert.ok(!uses("Toadflax", 100).some(({ name }) => name.includes("(unf)")));
});

test("breaks down an unfinished potion that is missing", () => {
  const eggs = "Red spiders' eggs";
  assert.deepEqual(lacks(way(uses(eggs, 10), "Super restore(3)")), {
    Snapdragon: 10,
    "Vial of water": 10,
  });
  const has = { "Snapdragon potion (unf)": 10 };
  assert.deepEqual(lacks(way(uses(eggs, 10, { has }), "Super restore(3)")), {});
});

test("takes longer with fewer free slots", () => {
  const [many] = uses("Uncut emerald", 280);
  const [few] = uses("Uncut emerald", 280, { slots: 7 });
  // Two ticks each, and 15 seconds for each inventory.
  assert.equal(Math.round(many.hours! * 3600), 280 * 1.2 + 10 * 15);
  assert.equal(Math.round(few.hours! * 3600), 280 * 1.2 + 40 * 15);
  assert.ok(
    Number.isFinite(uses("Uncut emerald", 280, { slots: -3 })[0].hours),
  );
});

test("plants in the patches that a character can get to", () => {
  const [all] = uses("Irit seed", 30);
  assert.deepEqual(all.runs, {
    patch: "herb patch",
    count: 3,
    patches: 10,
    growMinutes: 80,
  });
  const [some] = uses("Irit seed", 30, { account: account({ Farming: 50 }) });
  // Falador, Catherby, Ardougne and Hosidius.
  assert.deepEqual(some.runs, {
    patch: "herb patch",
    count: 8,
    patches: 4,
    growMinutes: 80,
  });
  assert.deepEqual(some.locked, []);
  assert.ok(some.makes!.quantity < all.makes!.quantity);
  // Six lives, and 81 in 256 to keep one at level 99.
  assert.equal(all.makes?.quantity, Math.floor((30 * 6) / (1 - 81 / 256)));
  const [early] = uses("Irit seed", 30, { account: account({ Farming: 30 }) });
  assert.deepEqual(early.locked, ["44 Farming, and it is 30"]);
});

test("puts what a character can do before what gives more", () => {
  const list = uses("Toadflax", 10, { account: account({ Herblore: 40 }) });
  assert.equal(list[0].makes?.name, "Agility potion(3)");
  assert.deepEqual(way(list, "Saradomin brew(3)").locked, [
    "81 Herblore, and it is 40",
  ]);
});

test("does not know how long making runes takes", () => {
  const shards = uses("Daeyalt shard", 500, { account: account({}) });
  const blood = way(shards, "Blood rune");
  assert.equal(blood.hours, undefined);
  assert.equal(blood.makes?.atLeast, true);
  assert.ok(blood.locked.includes("Sins of the Father to be finished"));
  assert.ok(shards.some(({ id }) => id === "trade"));
});

test("offers bones and has nothing for what is not used up", () => {
  const [altar, bury] = uses("Dragon bones", 10);
  assert.deepEqual([altar.id, bury.id], ["altar", "bury"]);
  assert.equal(altar.experience[0].amount, 2520);
  assert.equal(bury.experience[0].amount, 720);
  for (const name of ["Coins", "Voidwaker", "Prayer potion(4)"])
    assert.deepEqual(uses(name, 5), [], name);
});

test("only suggests to use up what has one purpose", () => {
  for (const name of [
    "Torstol seed",
    "Magic sapling",
    "Grimy irit leaf",
    "Raw shark",
    "Dragon bones",
    "Ensouled dragon head",
  ])
    assert.ok(purposeOf(idOf(name), items), name);
  for (const name of ["Toadflax", "Crystal seed", "Logs", "Voidwaker"])
    assert.equal(purposeOf(idOf(name), items), undefined, name);
});

test("has facts that can be right", () => {
  const known = (id: number) => assert.ok(items.get(id), String(id));
  for (const [made, quantity, ticks, materials] of data.recipes) {
    known(made as number);
    assert.ok((quantity as number) > 0);
    assert.ok(ticks === null || (ticks as number) >= 0);
    for (const [id, count] of materials as number[][]) {
      known(id);
      assert.ok(count > 0);
    }
  }
  for (const [id, patch, level, each, minutes] of data.plants) {
    known(id as number);
    assert.ok(patches[patch as string], String(patch));
    assert.ok((level as number) >= 1 && (level as number) <= 99);
    assert.ok((each as number) > 0 && (minutes as number) > 0);
  }
  assert.equal(openPatches("herb patch"), 10);
});
