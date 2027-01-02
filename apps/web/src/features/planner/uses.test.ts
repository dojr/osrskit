import assert from "node:assert/strict";
import { test } from "node:test";
import { items } from "@osrskit/game-data/items";
import type { AccountFacts } from "./account-facts.ts";
import { openPatches, patches } from "./patches.ts";
import data from "./prep-facts.json" with { type: "json" };
import { purposeOf, takesFor, usesFor } from "./uses.ts";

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
  xp: {},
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
const names = (list: { name: string }[] = []) => list.map(({ name }) => name);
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

test("counts the trips to an altar, with the pouches that they have", () => {
  const shards = (
    has: Record<string, number>,
    level = 99,
    // One of them is for the runes.
    slots = 14,
    name = "Blood rune",
  ) =>
    way(
      uses("Daeyalt shard", 530, {
        has,
        slots,
        account: account({ Runecraft: level }),
      }),
      name,
    );
  const trips = (hours?: number) => Math.round(hours! * 55);
  assert.equal(trips(shards({}).hours), 41);
  assert.equal(trips(shards({ "Colossal pouch": 1 }).hours), 10);
  // It holds less at a lower level.
  assert.equal(trips(shards({ "Colossal pouch": 1 }, 80).hours), 14);
  assert.equal(
    trips(shards({ "Small pouch": 1, "Medium pouch": 1 }, 1).hours),
    34,
  );
  assert.equal(trips(shards({}, 99, 0).hours), 530);

  const blood = shards({});
  assert.equal(blood.makes?.atLeast, true);
  assert.ok(blood.locked.includes("Sins of the Father to be finished"));
  // The wiki has no trips for these.
  assert.equal(shards({}, 99, 13, "Body rune").hours, undefined);
  assert.ok(uses("Daeyalt shard", 500).some(({ id }) => id === "trade"));
});

test("makes several runes of an essence at higher levels", () => {
  const natures = (level?: number) =>
    way(
      uses("Daeyalt shard", 100, {
        account: level ? account({ Runecraft: level }) : undefined,
      }),
      "Nature rune",
    );
  assert.equal(natures(90).makes?.quantity, 100);
  assert.equal(natures(91).makes?.quantity, 200);
  // It takes no more essence, so it gives no more experience.
  assert.deepEqual(natures(91).experience, natures(90).experience);
  // Without a character nobody knows.
  assert.equal(natures().makes?.quantity, 100);
});

test("goes the fast way to an altar with what that takes", () => {
  const natures = (has: Record<string, number>, name = "Nature rune") =>
    way(
      uses("Daeyalt shard", 6400, {
        has,
        slots: 25,
        account: account({ Runecraft: 98 }),
      }),
      name,
    );
  const near = (a: number | undefined, b: number) =>
    assert.ok(Math.abs(a! - b) < 1e-9, `${a} is not ${b}`);
  const pouch = { "Colossal pouch": 1 };
  const slow = natures(pouch);
  near(slow.hours, 100 / 55);
  assert.equal(slow.tip, undefined);
  for (const cape of ["Achievement diary cape", "Achievement diary cape (t)"]) {
    const fast = natures({ ...pouch, [cape]: 1 });
    near(fast.hours, 100 / 120);
    assert.deepEqual(names(fast.brings), ["Colossal pouch"]);
    assert.deepEqual(names(fast.wears), [cape]);
    assert.match(fast.tip!, /need a Nature tiara or a Catalytic tiara/);
    // It only goes near that one.
    assert.equal(natures({ [cape]: 1 }, "Blood rune").wears, undefined);
  }
  const wearing = (has: Record<string, number>) =>
    natures({ ...pouch, "Achievement diary cape": 1, ...has });
  const tiara = wearing({ "Catalytic tiara": 1 });
  assert.ok(names(tiara.wears).includes("Catalytic tiara"));
  assert.doesNotMatch(tiara.tip!, /tiara/);
  // The hat works as one.
  const hat = wearing({ "Catalytic tiara": 1, "Hat of the Eye (red)": 1 });
  assert.deepEqual(names(hat.wears), [
    "Hat of the Eye (red)",
    "Achievement diary cape",
  ]);
  assert.match(hat.tip!, /attuned/);
});

test("makes more runes in the Raiments of the Eye", () => {
  const made = (has: Record<string, number>, name = "Nature rune") =>
    way(
      uses("Daeyalt shard", 1000, {
        has,
        account: account({ Runecraft: 98 }),
      }),
      name,
    );
  const some = { "Hat of the Eye (red)": 1, "Robe top of the Eye (blue)": 1 };
  const all = { ...some, "Robe bottoms of the Eye": 1, "Boots of the Eye": 1 };
  const plain = made({});
  assert.equal(plain.makes?.quantity, 2000);
  assert.equal(made(some).makes?.quantity, 2400);
  assert.equal(made(some).makes?.atLeast, true);
  assert.equal(made(all).makes?.quantity, 3200);
  assert.equal(made(all).makes?.atLeast, undefined);
  assert.deepEqual(made(all).experience, plain.experience);
  assert.equal(made(all, "Body rune").makes?.quantity, 4800);
  assert.equal(
    way(uses("Pure essence", 100, { has: all }), "Wrath rune").makes?.quantity,
    160,
  );
  // Another colour of a piece adds nothing.
  assert.equal(
    made({ ...some, "Hat of the Eye (blue)": 1 }).makes?.quantity,
    2400,
  );
  // Only pouches need the lantern.
  const lantern = { "Abyssal lantern (redwood logs)": 1 };
  assert.equal(made(lantern).wears, undefined);
  assert.deepEqual(
    names(made({ ...lantern, "Colossal pouch": 1 }).wears),
    Object.keys(lantern),
  );
});

test("counts getting what is missing, or says that it is not known", () => {
  const toadflax = (has: Record<string, number> = {}) =>
    uses("Toadflax", 100, { has });
  const brew = way(toadflax(), "Saradomin brew(3)");
  const nests = brew.missing.find(({ name }) => name === "Crushed nest");
  assert.equal(nests?.getting?.hours, 5);
  // The vials are from a shop, which takes no time worth counting.
  assert.deepEqual(takesFor(brew, undefined), {
    hours: brew.hours! + 5,
    open: false,
  });
  const stocked = way(toadflax({ "Crushed nest": 80 }), "Saradomin brew(3)");
  assert.equal(takesFor(stocked, undefined).hours, stocked.hours! + 1);

  const antidote = way(toadflax(), "Antidote+(4)");
  assert.deepEqual(takesFor(antidote, undefined), {
    hours: antidote.hours!,
    open: true,
  });
  // The player knows best.
  assert.deepEqual(takesFor(antidote, 7), { hours: 7, open: false, own: true });
  assert.equal(takesFor(antidote, 0).open, false);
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
