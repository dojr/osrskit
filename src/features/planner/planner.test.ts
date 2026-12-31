import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { AccountFacts } from "./account-facts.ts";
import type { Export } from "../storage/export-file";
import { itemBook } from "../../shared/item-facts.ts";
import {
  checkPlan,
  checkStep,
  homesFor,
  pack,
  packAndStore,
  readStorages,
  type Activity,
  type Move,
  type Stack,
} from "./planner.ts";
import { fillStash } from "./stash-sets.ts";
import { tradeableForm } from "./storage-rules.ts";

const items = itemBook(
  JSON.parse(
    readFileSync(
      new URL("../../shared/item-facts.json", import.meta.url),
      "utf8",
    ),
  ),
);
const id = (name: string) => {
  const item = items.find(name);
  assert.ok(item, name);
  return item.id;
};
const noteOf = (name: string) => {
  const base = id(name);
  for (let note = base + 1; note < base + 20; note++)
    if (items.get(note)?.noted && items.get(note)?.id === base) return note;
  throw Error("No note of " + name);
};
const stack = (name: string, quantity = 1): Stack => ({
  id: id(name),
  quantity,
});
const bag: Stack = { id: 11941, quantity: 1 };

const categories: [RegExp, string][] = [
  [/^STASH/, "stash"],
  [/^POH/, "poh"],
  [/^Sailing/, "sailing"],
  [/^Death/, "death"],
  [/Coffer$/, "coins"],
];
/** Storages with these items in them, and enough points for a looting bag. */
function storages(places: Record<string, Stack[]>, lms = 5, minutesLeft = 60) {
  const containers: Export["containers"] = Object.entries({
    Inventory: [],
    Equipment: [],
    "Looting Bag": [],
    ...places,
  }).map(([name, stacks]) => ({
    category: categories.find(([like]) => like.test(name))?.[1] ?? "carryable",
    name,
    observed: true,
    ...(name.startsWith("Deathpile") && { deathpile: { minutesLeft } }),
    items: stacks.map(({ id, quantity }) => ({
      id,
      name: items.get(id)!.name,
      noted: items.get(id)!.noted,
      quantity,
    })),
  }));
  containers.push({
    category: "minigames",
    name: "Last Man Standing",
    observed: true,
    items: [{ id: 0, name: "LMS points", noted: false, quantity: lms }],
  });
  return readStorages({ version: 1, containers }, items);
}

const boss: Activity = { name: "A boss", unsafe: true, tripMinutes: 30 };
const skilling: Activity = { name: "Skilling", unsafe: false };
const account: AccountFacts = {
  ultimate: true,
  updatedAt: "",
  levels: { Attack: 70, Strength: 60, Slayer: 50 },
  quests: ["Cook's Assistant"],
  diaries: { Karamja: ["easy"] },
};
const codes = (found: { code: string }[]) => found.map(({ code }) => code);
const inside = (
  { places }: ReturnType<typeof storages>,
  name: string,
): Record<string, number> =>
  Object.fromEntries(
    (places.get(name)?.stacks ?? []).map(({ id, quantity }) => [
      items.get(id)!.name + (items.get(id)!.noted ? " (noted)" : ""),
      quantity,
    ]),
  );
const move = (name: string, from: string, to: string, quantity = 1): Move => ({
  ...stack(name, quantity),
  from,
  to,
});
const check = (
  before: ReturnType<typeof storages>,
  moves: Move[],
  activity = skilling,
  context = {},
) => checkStep(before, { moves, activity }, { items, ...context });

test("takes everything out of a deathbank before going somewhere unsafe", () => {
  const before = storages({
    Inventory: [bag],
    "Deathbank (Hespori)": [
      stack("Coins", 100_000),
      stack("Abyssal whip"),
      stack("Fire cape"),
      { id: noteOf("Super restore(4)"), quantity: 50 },
    ],
  });
  assert.deepEqual(codes(check(before, [], boss).problems), [
    "deathbank-at-risk",
  ]);
  const { checked, extra } = pack(
    before,
    { worn: [stack("Abyssal whip")], inventory: [] },
    boss,
    { items },
  );
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(inside(checked.after, "Deathbank (Hespori)"), {});
  // The cape cannot go in the bag, but wearing it takes no slot.
  assert.deepEqual(inside(checked.after, "Equipment"), {
    "Abyssal whip": 1,
    "Fire cape": 1,
  });
  assert.deepEqual(inside(checked.after, "Looting Bag"), {
    Coins: 100_000,
    "Super restore(4) (noted)": 50,
  });
  assert.equal(extra.worn[0].id, id("Fire cape"));
  assert.equal(checked.slots.free, 27);
});

test("leaves a deathbank alone for something safe", () => {
  const { checked } = pack(
    storages({
      Inventory: [bag],
      "Deathbank (Hespori)": [stack("Hammer"), stack("Coins", 50_000)],
    }),
    { worn: [], inventory: [stack("Hammer")] },
    skilling,
    { items },
  );
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(codes(checked.notes), ["deathbank-fee"]);
  assert.deepEqual(inside(checked.after, "Deathbank (Hespori)"), {
    Coins: 50_000,
  });
});

test("brings the whole set of a STASH unit", () => {
  const unit = "STASH #50740";
  const before = storages({
    Inventory: [bag],
    [unit]: [
      stack("Blue Moon helm"),
      stack("Blue Moon chestplate"),
      stack("Blue Moon tassets"),
      stack("Blue Moon spear"),
    ],
  });
  assert.deepEqual(
    codes(check(before, [move("Blue Moon helm", unit, "Equipment")]).problems),
    ["stash-set"],
  );
  const { checked, alongside } = pack(
    before,
    { worn: [stack("Blue Moon helm")], inventory: [] },
    boss,
    { items },
  );
  assert.deepEqual(checked.problems, []);
  assert.equal(alongside.length, 3);
  assert.deepEqual(inside(checked.after, unit), {});
  assert.deepEqual(
    Object.keys(inside(checked.after, "Looting Bag")).sort(),
    ["Blue Moon chestplate", "Blue Moon spear", "Blue Moon tassets"].filter(
      (name) => items.find(name)!.tradeable,
    ),
  );
});

test("takes any whole Barrows set for its STASH unit, but no mix", () => {
  const unit = "STASH #29042";
  const ids = (...names: string[]) => names.map(id);
  const dharok = ids(
    "Dharok's helm",
    "Dharok's platebody",
    "Dharok's platelegs",
    "Dharok's greataxe",
  );
  assert.equal(fillStash(unit, dharok)?.length, 4);
  assert.equal(
    fillStash(unit, [...dharok.slice(1), ...ids("Verac's helm")]),
    undefined,
  );
  assert.equal(fillStash(unit, dharok.slice(0, 1)), undefined);
});

test("only puts tradeable items in a looting bag", () => {
  const { problems } = check(
    storages({ Inventory: [bag, stack("Fire cape"), stack("Abyssal whip")] }),
    [
      move("Fire cape", "Inventory", "Looting Bag"),
      move("Abyssal whip", "Inventory", "Looting Bag"),
    ],
  );
  assert.deepEqual(codes(problems), ["untradeable-in-bag"]);
  assert.deepEqual(problems[0].items, [id("Fire cape")]);
});

test("does not put more than 28 stacks in a bag", () => {
  const before = storages({
    Inventory: [bag],
    "Looting Bag": [stack("Shark", 27)],
    "Deathbank (Hespori)": [stack("Lobster", 3), stack("Coins", 5)],
  });
  const { checked, extra } = pack(before, { worn: [], inventory: [] }, boss, {
    items,
  });
  assert.deepEqual(checked.problems, []);
  assert.equal(checked.slots.bagUsed, 28);
  assert.deepEqual(extra.bag, [stack("Lobster")]);
  assert.deepEqual(
    codes(
      check(before, [move("Lobster", "Deathbank (Hespori)", "Looting Bag", 2)])
        .problems,
    ),
    ["bag-full"],
  );
});

test("pays for a new looting bag when the old one is emptied", () => {
  const places = {
    Inventory: [bag],
    "Looting Bag": [stack("Abyssal whip"), stack("Coins", 5)],
  };
  const wanted = { worn: [stack("Abyssal whip")], inventory: [] };
  const { step, checked } = pack(storages(places), wanted, boss, { items });
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(inside(checked.after, "Looting Bag"), { Coins: 5 });
  assert.deepEqual(codes(checked.notes).sort(), ["new-bag", "opens-bag"]);
  assert.equal(step.newBag, true);
  assert.equal(checked.after.points.get("LMS points"), 4);
  // Without a new one, there is nowhere for the coins to be.
  assert.deepEqual(
    codes(
      checkStep(storages(places), { ...step, newBag: false }, { items })
        .problems,
    ),
    ["no-bag"],
  );
});

test("says when there is too much to carry", () => {
  const { checked } = pack(
    storages({
      Inventory: [bag],
      "Deathbank (Hespori)": [stack("Shark", 60)],
    }),
    { worn: [], inventory: [] },
    boss,
    { items },
  );
  assert.deepEqual(codes(checked.problems), ["inventory-full"]);
  assert.equal(checked.slots.used, 33);
});

test("fills what is left with food, and keeps slots open for loot", () => {
  const places = {
    Inventory: [bag, stack("Shark", 4)],
    "Sailing Boat 1": [stack("Shark", 40)],
  };
  const wanted = { worn: [], inventory: [], fill: id("Shark") };
  const packed = pack(
    storages(places),
    wanted,
    { ...boss, freeSlots: 5 },
    { items },
  );
  assert.deepEqual(packed.checked.problems, []);
  assert.equal(packed.checked.slots.free, 5);
  assert.equal(inside(packed.checked.after, "Inventory").Shark, 22);

  const few = pack(
    storages({ ...places, "Sailing Boat 1": [stack("Shark", 2)] }),
    wanted,
    boss,
    { items },
  );
  assert.deepEqual(few.checked.problems, []);
  assert.equal(inside(few.checked.after, "Inventory").Shark, 6);
});

test("unnotes food that is only there as notes", () => {
  const { checked } = pack(
    storages({ Inventory: [bag, { id: noteOf("Shark"), quantity: 30 }] }),
    { worn: [], inventory: [stack("Shark", 10)] },
    boss,
    { items },
  );
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(inside(checked.after, "Inventory").Shark, 10);
  assert.deepEqual(inside(checked.after, "Looting Bag"), {
    "Shark (noted)": 20,
  });
});

test("checks what can be worn", () => {
  const before = storages({
    Inventory: [
      stack("Dharok's greataxe"),
      stack("Dragon defender"),
      stack("Abyssal whip"),
      stack("Coins", 5),
    ],
  });
  const wear = (...names: string[]) =>
    codes(
      check(
        before,
        names.map((name) => move(name, "Inventory", "Equipment")),
        skilling,
        {
          account: {
            ...account,
            levels: { Attack: 70, Strength: 60, Defence: 60 },
          },
        },
      ).problems,
    ).sort();
  assert.deepEqual(wear("Abyssal whip", "Dragon defender"), []);
  assert.deepEqual(wear("Dharok's greataxe"), ["level-to-wear"]);
  assert.deepEqual(wear("Dharok's greataxe", "Dragon defender"), [
    "level-to-wear",
    "slot-taken",
  ]);
  assert.deepEqual(wear("Dharok's greataxe", "Abyssal whip"), [
    "level-to-wear",
    "slot-taken",
  ]);
  assert.deepEqual(wear("Coins"), ["not-wearable"]);
});

test("only takes a costume out when its whole set is there", () => {
  const eye = [
    "Hat of the Eye",
    "Robe top of the Eye",
    "Robe bottoms of the Eye",
    "Boots of the Eye",
  ].map((name) => stack(name));
  const wardrobe = "POH Magic Wardrobe";
  const take = (pieces: Stack[]) =>
    codes(
      check(storages({ [wardrobe]: pieces }), [
        move("Hat of the Eye", wardrobe, "Equipment"),
      ]).problems,
    );
  assert.deepEqual(take(eye), []);
  assert.deepEqual(take(eye.slice(0, 3)), ["costume-set"]);
  const { checked, missing } = pack(
    storages({ [wardrobe]: eye.slice(0, 3) }),
    { worn: [stack("Hat of the Eye")], inventory: [] },
    skilling,
    { items },
  );
  assert.deepEqual(missing, [stack("Hat of the Eye")]);
  assert.deepEqual(codes(checked.problems), ["not-owned"]);
});

test("stores whole sets to make room, but no pieces that would be stuck", () => {
  const eye = [
    "Hat of the Eye",
    "Robe top of the Eye",
    "Robe bottoms of the Eye",
    "Boots of the Eye",
  ].map((name) => stack(name));
  const { checked, store } = packAndStore(
    storages({
      Inventory: [bag, ...eye, stack("Coins", 900)],
      "POH Magic Wardrobe": [],
      "LMS Coffer": [],
    }),
    { worn: [], inventory: [] },
    boss,
    { items },
  );
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(store.map(({ place }) => place).sort(), [
    "LMS Coffer",
    "POH Magic Wardrobe",
  ]);
  assert.equal(checked.slots.free, 27);
  const wardrobe = storages({ "POH Magic Wardrobe": [] });
  assert.equal(homesFor(eye, wardrobe, { items }).length, 1);
  assert.deepEqual(homesFor(eye.slice(1), wardrobe, { items }), []);
  // It may not have been built if it was never seen.
  assert.deepEqual(homesFor(eye, storages({}), { items }), []);
});

test("puts single items in the house, and leaves a spare behind", () => {
  const wardrobe = "POH Magic Wardrobe";
  const lantern = stack("Abyssal lantern (redwood logs)");
  const places = (inHouse: Stack[]) =>
    storages({
      Equipment: [lantern],
      Inventory: [bag],
      [wardrobe]: inHouse,
      "POH Cape Rack": [stack("Construct. hood")],
    });
  // With both hands full, it would take a slot.
  const wanted = { worn: [stack("Dharok's greataxe")], inventory: [] };
  const withAxe = (inHouse: Stack[]) => {
    const before = places(inHouse);
    before.places.get("Inventory")!.stacks.push(stack("Dharok's greataxe"));
    return before;
  };
  const empty = packAndStore(withAxe([]), wanted, boss, { items });
  assert.deepEqual(empty.checked.problems, []);
  assert.deepEqual(
    inside(empty.checked.after, wardrobe)["Abyssal lantern (redwood logs)"],
    1,
  );
  assert.equal(empty.checked.slots.free, 27);

  const full = withAxe([lantern]);
  const spare = packAndStore(full, wanted, boss, { items });
  assert.deepEqual(spare.checked.problems, []);
  assert.deepEqual(spare.dropped, [lantern]);
  assert.deepEqual(codes(spare.checked.notes), ["spare"]);
  const kept = packAndStore(full, { ...wanted, keep: [lantern.id] }, boss, {
    items,
  });
  assert.deepEqual(kept.dropped, []);
  assert.equal(kept.checked.slots.free, 26);

  // One lit with other logs has its own spot.
  const other = packAndStore(
    withAxe([stack("Abyssal lantern")]),
    wanted,
    boss,
    { items },
  );
  assert.deepEqual(other.dropped, []);
  assert.equal(other.checked.slots.free, 27);
  assert.deepEqual(codes(other.checked.notes), ["costume-may-be-stuck"]);

  const twice = move("Abyssal lantern (redwood logs)", "Equipment", wardrobe);
  assert.deepEqual(codes(check(full, [twice]).problems), ["costume-twice"]);
  const wrong = { ...twice, to: "POH Cape Rack" };
  assert.deepEqual(codes(check(full, [wrong]).problems), ["not-a-costume"]);
});

test("brings a Construction cape even if the house has one", () => {
  const cape = stack("Construct. cape(t)");
  const { checked, dropped } = packAndStore(
    storages({
      Equipment: [cape],
      Inventory: [bag, stack("Fire cape")],
      "POH Cape Rack": [cape, stack("Construct. hood")],
    }),
    { worn: [stack("Fire cape")], inventory: [] },
    boss,
    { items },
  );
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(dropped, []);
  assert.equal(checked.slots.used, 2);
});

test("swaps the runes in a pouch, and buys or sells some first", () => {
  const before = storages({
    Inventory: [bag, stack("Divine rune pouch")],
    "Rune Pouch": [
      stack("Blood rune", 6000),
      stack("Nature rune", 8000),
      stack("Law rune", 50),
    ],
    "Deathbank (Hespori)": [
      stack("Blood rune", 90_000),
      stack("Soul rune", 12_000),
    ],
  });
  const wanted = {
    worn: [],
    inventory: [stack("Divine rune pouch")],
    pouch: [
      stack("Soul rune", 12_000),
      stack("Fire rune", 16_000),
      stack("Cosmic rune", 500),
      stack("Law rune", 50),
    ],
  };
  const { checked, bought } = pack(before, wanted, boss, { items });
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(inside(checked.after, "Rune Pouch"), {
    "Law rune": 50,
    "Soul rune": 12_000,
    "Fire rune": 16_000,
    "Cosmic rune": 500,
  });
  assert.deepEqual(inside(checked.after, "Looting Bag"), {
    "Blood rune": 96_000,
    "Nature rune": 8000,
  });
  assert.equal(bought.length, 2);
  const less = pack(before, { ...wanted, sell: [id("Nature rune")] }, boss, {
    items,
  });
  assert.deepEqual(less.checked.problems, []);
  assert.deepEqual(less.sold, [stack("Nature rune", 8000)]);
  assert.equal(less.checked.slots.bagUsed, 1);

  // Without the thread it only holds three kinds, and nothing sells soul runes.
  const small = storages({ Inventory: [stack("Rune pouch")] });
  const put = (name: string, quantity: number): Move =>
    move(name, "Shop", "Rune Pouch", quantity);
  assert.deepEqual(codes(check(small, [put("Fire rune", 16_001)]).problems), [
    "container-full",
  ]);
  assert.deepEqual(codes(check(small, [put("Soul rune", 5)]).problems), [
    "not-sold",
  ]);
  assert.deepEqual(codes(check(storages({}), [put("Fire rune", 5)]).problems), [
    "no-container",
  ]);
  assert.deepEqual(
    codes(
      check(storages({ Inventory: [stack("Fire cape")] }), [
        move("Fire cape", "Inventory", "Shop"),
      ]).problems,
    ),
    ["not-tradeable"],
  );
});

test("puts loose seeds in a seed box while it has room", () => {
  const seeds = ["Ranarr", "Toadflax", "Snapdragon", "Kwuarm", "Avantoe"];
  const { checked, store } = packAndStore(
    storages({
      Inventory: [
        bag,
        stack("Open seed box"),
        stack("Ranarr seed", 5),
        stack("Torstol seed", 26),
        stack("Irit seed", 9),
      ],
      "Seed Box": seeds.map((name) => stack(name + " seed", 3)),
    }),
    { worn: [], inventory: [] },
    boss,
    { items },
  );
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(
    store.map(({ place }) => place),
    ["Seed Box"],
  );
  assert.equal(inside(checked.after, "Seed Box")["Ranarr seed"], 8);
  assert.equal(Object.keys(inside(checked.after, "Seed Box")).length, 6);
  assert.deepEqual(inside(checked.after, "Looting Bag"), { "Irit seed": 9 });
});

test("leaves behind what is easy to replace or not wanted", () => {
  const before = storages({
    Inventory: [
      bag,
      stack("Locator orb"),
      stack("Celestial ring"),
      stack("Imbued heart"),
      stack("Colossal pouch"),
      stack("Raw shark", 2),
      { id: noteOf("Raw shark"), quantity: 500 },
    ],
  });
  const wanted = {
    worn: [],
    inventory: [stack("Imbued heart")],
    drop: [id("Colossal pouch"), id("Imbued heart")],
  };
  const { checked, dropped } = pack(before, wanted, boss, { items });
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(dropped, [
    stack("Colossal pouch"),
    stack("Locator orb"),
    stack("Raw shark", 2),
  ]);
  assert.deepEqual(codes(checked.notes), [
    "thrown-away",
    "easy-to-replace",
    "easy-to-replace",
    "fill-bag",
  ]);
  // Notes take one slot for all of it, so those are worth keeping.
  assert.deepEqual(inside(checked.after, "Looting Bag"), {
    "Raw shark (noted)": 500,
  });
  // It is needed after all, so it stays.
  assert.equal(inside(checked.after, "Inventory")["Imbued heart"], 1);
});

test("leaves a pickaxe in the statue, if it is empty and can be used", () => {
  const statue = "Pickaxe Statue (ToA)";
  const quests = ["Beneath Cursed Sands"];
  const go = (inStatue: Stack[], quests: string[]) =>
    packAndStore(
      storages({
        Inventory: [bag, stack("Dragon pickaxe")],
        [statue]: inStatue,
      }),
      { worn: [], inventory: [] },
      boss,
      { items, account: { ...account, quests } },
    ).store.length;
  assert.equal(go([], quests), 1);
  assert.equal(go([], []), 0);
  assert.equal(go([stack("Rune pickaxe")], quests), 0);
  const before = storages({
    Inventory: [stack("Dragon pickaxe"), stack("Shark")],
    [statue]: [stack("Rune pickaxe")],
  });
  for (const item of ["Dragon pickaxe", "Shark"])
    assert.deepEqual(
      codes(check(before, [move(item, "Inventory", statue)]).problems),
      ["tool-store"],
    );
});

test("repairs armour for the bag, if there are coins and room for it", () => {
  const used = { id: 29031, quantity: 1 };
  const degraded = stack("Dharok's helm 50");
  const go = (cash: number, more: Stack[]) =>
    pack(
      storages({
        Inventory: [bag, used, degraded, ...more],
        "LMS Coffer": [stack("Coins", cash)],
      }),
      // Something is worn in both slots.
      {
        worn: [stack("Fighter torso"), stack("Fighter hat")],
        inventory: [],
      },
      boss,
      { items, account: { ...account, levels: { Smithing: 93, Defence: 45 } } },
    );
  const gear = [stack("Fighter torso"), stack("Fighter hat")];
  const rich = go(2_000_000, gear);
  assert.deepEqual(rich.checked.problems, []);
  assert.deepEqual(inside(rich.checked.after, "Looting Bag"), {
    "Eclipse Moon chestplate": 1,
    "Dharok's helm": 1,
  });
  assert.match(
    rich.checked.notes.find(({ code }) => code === "changes-form")!.message,
    /1,500,000 coins, or 802,500 coins/,
  );
  // Only one of them can be paid for.
  const poor = go(1_500_000, gear);
  assert.deepEqual(poor.checked.problems, []);
  assert.equal(poor.checked.slots.bagUsed, 1);
  // It would not free a slot if the bag is full without it.
  const full = go(2_000_000, [...gear, stack("Shark", 28)]);
  assert.deepEqual(codes(full.checked.notes), ["fill-bag"]);
  assert.equal(full.checked.slots.used, 3);

  const checkRepair = (cash: number) =>
    codes(
      check(
        storages({
          Inventory: [bag, used],
          "LMS Coffer": [stack("Coins", cash)],
        }),
        [
          {
            ...used,
            from: "Inventory",
            to: "Looting Bag",
            as: id("Eclipse Moon chestplate"),
          },
        ],
      ).problems,
    );
  assert.deepEqual(checkRepair(1_500_000), []);
  assert.deepEqual(checkRepair(1_499_999), ["not-enough-coins"]);
});

test("only takes a chugging barrel apart when asked, as it loses potions", () => {
  const barrel = stack("Chugging barrel");
  const before = storages({
    Inventory: [bag, barrel],
    "Chugging Barrel": [stack("Prayer potion(1)", 70)],
  });
  const wanted = { worn: [], inventory: [] };
  assert.equal(pack(before, wanted, boss, { items }).checked.slots.used, 2);
  const { checked } = pack(before, { ...wanted, convert: [barrel.id] }, boss, {
    items,
  });
  assert.deepEqual(checked.problems, []);
  assert.equal(checked.slots.used, 1);
  assert.deepEqual(inside(checked.after, "Chugging Barrel"), {});
  assert.match(checked.notes[0].message + checked.notes[1].message, /loses/);
});

test("uncharges things for the bag, if what comes out also fits", () => {
  const horn = stack("Horn of Plenty");
  const sceptre = stack("Accursed sceptre");
  const go = (carried: Stack[], sharks: number) =>
    pack(
      storages({ Inventory: [bag, ...carried, stack("Shark", sharks)] }),
      { worn: [stack("Dragon claws")], inventory: [] },
      boss,
      { items },
    ).checked;
  const both = go([horn, sceptre], 24);
  assert.equal(both.slots.used, 1);
  assert.deepEqual(inside(both.after, "Looting Bag"), {
    "Horn of Plenty (empty)": 1,
    "Gryphon feather": 1,
    "Accursed sceptre (u)": 1,
    "Revenant ether": 1000,
    Shark: 24,
  });
  assert.match(both.notes[0].message, /uncharged.*comes out/);
  // With one slot left in the bag, it would only move the problem.
  const tight = go([horn], 27);
  assert.deepEqual(codes(tight.notes), ["fill-bag"]);
  assert.deepEqual(tight.slots, { used: 2, free: 26, bagUsed: 27 });
  // Unless there already are feathers to add it to.
  const more = go([horn, stack("Gryphon feather", 50)], 26);
  assert.deepEqual(more.slots, { used: 1, free: 27, bagUsed: 28 });
  assert.equal(inside(more.after, "Looting Bag")["Gryphon feather"], 51);
});

test("knows the uncharged form of everything that holds ether", () => {
  for (const [charged, empty] of [
    ["Craw's bow", "Craw's bow (u)"],
    ["Webweaver bow", "Webweaver bow (u)"],
    ["Viggora's chainmace", "Viggora's chainmace (u)"],
    ["Ursine chainmace", "Ursine chainmace (u)"],
    ["Thammaron's sceptre", "Thammaron's sceptre (u)"],
    ["Thammaron's sceptre (a)", "Thammaron's sceptre (au)"],
    ["Accursed sceptre", "Accursed sceptre (u)"],
    ["Accursed sceptre (a)", "Accursed sceptre (au)"],
  ])
    assert.equal(tradeableForm(items.find(charged)!, items)?.id, id(empty));
});

test("leaves the rest in a new deathbank for something safe only", () => {
  const before = storages({
    Equipment: [stack("Fire cape")],
    Inventory: [bag, stack("Hammer"), stack("Fire cape")],
    "Looting Bag": [stack("Abyssal whip")],
  });
  const wanted = {
    worn: [],
    inventory: [stack("Hammer")],
    leave: "Deathbank (Hespori)",
  };
  const { checked } = pack(before, wanted, skilling, { items });
  assert.deepEqual(checked.problems, []);
  assert.deepEqual(inside(checked.after, "Inventory"), { Hammer: 1 });
  assert.deepEqual(inside(checked.after, "Deathbank (Hespori)"), {
    "Fire cape": 2,
    "Abyssal whip": 1,
  });
  assert.deepEqual(
    codes(pack(before, wanted, boss, { items }).checked.problems),
    ["deathbank-at-risk"],
  );
  // Dying there again loses what is still there.
  const again = checkStep(
    checked.after,
    {
      moves: [move("Hammer", "Inventory", "Deathbank (Hespori)")],
      activity: skilling,
    },
    { items },
  );
  assert.deepEqual(codes(again.problems), ["deathbank-at-risk"]);
});

test("only allows deathpiles on short trips, and unsafe ones if turned on", () => {
  const before = storages({ Inventory: [stack("Fire cape")] });
  const go = (activity: Activity, unsafeDeathpiles = false) =>
    codes(
      pack(before, { worn: [], inventory: [], leave: "Deathpile" }, activity, {
        items,
        settings: { unsafeDeathpiles },
      }).checked.problems,
    );
  assert.deepEqual(go({ ...skilling, tripMinutes: 30 }), []);
  assert.deepEqual(go(skilling), ["pile-too-long"]);
  assert.deepEqual(go({ ...skilling, tripMinutes: 45 }), ["pile-too-long"]);
  assert.deepEqual(go(boss), ["pile-unsafe"]);
  assert.deepEqual(go(boss, true), []);

  const old = storages({ "Deathpile (1, 2)": [stack("Fire cape")] }, 5, 20);
  assert.deepEqual(codes(check(old, [], boss).problems), ["pile-too-long"]);
});

test("knows what ghost storage works for", () => {
  const drop = (container: string, inside: string, content: Stack) =>
    check(storages({ Inventory: [stack(container)], [inside]: [content] }), [
      move(container, "Inventory", "Nowhere"),
    ]);
  const pouch = drop("Rune pouch", "Rune Pouch", stack("Blood rune", 100));
  assert.deepEqual(pouch.problems, []);
  assert.deepEqual(codes(pouch.notes), ["ghost-storage"]);
  assert.deepEqual(inside(pouch.after, "Rune Pouch"), { "Blood rune": 100 });
  for (const [container, name, content] of [
    ["Plank sack", "Plank Sack", stack("Oak plank", 5)],
    ["Coal bag", "Coal Bag", stack("Coal", 5)],
  ] as const)
    assert.deepEqual(codes(drop(container, name, content).problems), [
      "ghost-storage",
    ]);
});

test("knows what a cargo hold takes", () => {
  const boat = "Sailing Boat 1";
  const before = storages({
    Inventory: [
      stack("Shark"),
      stack("Abyssal whip"),
      { id: noteOf("Shark"), quantity: 9 },
    ],
    [boat]: [],
  });
  const fish = check(before, [move("Shark", "Inventory", boat)]);
  assert.deepEqual(fish.problems, []);
  assert.deepEqual(codes(fish.notes), ["lost-with-boat"]);
  assert.deepEqual(
    codes(check(before, [move("Abyssal whip", "Inventory", boat)]).problems),
    ["not-cargo"],
  );
  assert.deepEqual(
    codes(
      check(before, [
        { id: noteOf("Shark"), quantity: 9, from: "Inventory", to: boat },
      ]).problems,
    ),
    ["noted-cargo"],
  );
});

test("checks levels, quests and diaries", () => {
  const { problems } = check(
    storages({}),
    [],
    {
      ...skilling,
      needs: {
        levels: { Slayer: 60, Attack: 70, Sailing: 2 },
        quests: ["Cook's Assistant", "Dragon Slayer II"],
        diaries: [
          ["Karamja", "easy"],
          ["Karamja", "hard"],
        ],
      },
    },
    { account },
  );
  assert.deepEqual(codes(problems), ["level", "level", "quest", "diary"]);
});

test("rejects moves that a model made up", () => {
  const before = storages({ Inventory: [stack("Shark", 2)] });
  const one = (move: Move) => codes(check(before, [move]).problems);
  assert.deepEqual(one(move("Shark", "Inventory", "Equipment", 3)), [
    "not-there",
    "not-wearable",
  ]);
  assert.deepEqual(one(move("Shark", "Bank", "Inventory")), ["not-there"]);
  assert.deepEqual(one(move("Shark", "Inventory", "Magic Box")), [
    "no-such-place",
  ]);
  assert.deepEqual(one(move("Shark", "Inventory", "Looting Bag", -1)), [
    "bad-quantity",
  ]);
  assert.deepEqual(
    one({ id: 999_999_999, quantity: 1, from: "Inventory", to: "Nowhere" }),
    ["unknown-item"],
  );
  assert.deepEqual(
    one({ ...move("Shark", "Inventory", "Inventory"), as: id("Coins") }),
    ["wrong-form"],
  );
});

test("follows a plan from step to step and adds up its time", () => {
  const before = storages({ Inventory: [stack("Shark")] });
  const steps = [
    { moves: [], activity: skilling, hours: 40 },
    {
      moves: [move("Shark", "Inventory", "Nowhere")],
      activity: boss,
      hours: 30,
    },
  ];
  assert.equal(checkPlan(before, steps, { items, hours: 70 }).ok, true);
  assert.deepEqual(
    codes(checkPlan(before, steps, { items, hours: 60 }).problems),
    ["too-long"],
  );
  const twice = checkPlan(before, [steps[1], steps[1]], { items });
  assert.deepEqual(codes(twice.steps[1].problems), ["not-there"]);
  assert.deepEqual(
    codes(
      checkPlan(before, [{ moves: [], activity: boss }], { items }).problems,
    ),
    ["no-time"],
  );
});

test("never loses, copies or misplaces anything", () => {
  // The same numbers every time, so that a failure can be looked into.
  let seed = 7;
  const random = (below: number) =>
    (seed = (seed * 48271) % 2147483647) % below;
  const names = [
    "Abyssal whip",
    "Fire cape",
    "Coins",
    "Shark",
    "Blood rune",
    "Dragon defender",
    "Dharok's greataxe",
    "Amulet of fury",
    "Boots of the Eye",
    "Hat of the Eye",
    "Imbued heart",
    "Dragon boots",
    "Barrows gloves",
    "Locator orb",
    "Colossal pouch",
  ];
  const all = [...names.map(id), noteOf("Shark"), noteOf("Super restore(4)")];
  const some = (most: number) =>
    Array.from({ length: random(most + 1) }, () => {
      const item = all[random(all.length)];
      return {
        id: item,
        quantity: 1 + random(items.get(item)!.stackable ? 1000 : 3),
      };
    });
  const total = ({ places }: ReturnType<typeof storages>) => {
    const sums = new Map<number, number>();
    for (const { stacks } of places.values())
      for (const { id: item, quantity } of stacks) {
        const base = items.get(item)!.id;
        if (base !== bag.id) sums.set(base, (sums.get(base) ?? 0) + quantity);
      }
    return Object.fromEntries([...sums].sort(([a], [b]) => a - b));
  };
  let fine = 0;
  for (let round = 0; round < 400; round++) {
    const before = storages({
      Inventory: random(2) ? [bag] : [],
      "Looting Bag": some(3).filter(({ id }) => items.get(id)!.tradeable),
      "Deathbank (Hespori)": some(14),
      "Sailing Boat 1": [stack("Shark", random(30))].filter(
        ({ quantity }) => quantity,
      ),
      "LMS Coffer": [],
    });
    const owned = JSON.stringify(total(before));
    const { checked, dropped } = packAndStore(
      before,
      {
        worn: random(2) ? [stack("Abyssal whip")] : [],
        inventory: random(2) ? [stack("Imbued heart")] : [],
        ...(random(2) && { fill: id("Shark") }),
        ...(random(2) && { drop: [id("Colossal pouch")] }),
      },
      random(2) ? boss : skilling,
      { items },
    );
    assert.equal(JSON.stringify(total(before)), owned, "changed its input");
    checked.after.places.set("Nowhere", {
      name: "Nowhere",
      category: "",
      observed: true,
      stacks: dropped,
    });
    assert.deepEqual(total(checked.after), total(before));
    assert.ok(checked.slots.bagUsed <= 28);
    for (const { code } of checked.problems)
      assert.ok(["not-owned", "inventory-full"].includes(code), code);
    if (!checked.problems.length) fine++;
  }
  assert.ok(fine > 50, `only ${fine} fit`);
});
