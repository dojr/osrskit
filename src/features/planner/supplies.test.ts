import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { itemBook } from "../../shared/item-facts.ts";
import {
  pack,
  readStorages,
  type Activity,
  type Stack,
  type Storages,
} from "./planner.ts";
import {
  boosts,
  drains,
  prayerMinutes,
  prayerPotions,
  regeneration,
  suggestPotions,
  type Style,
} from "./supplies.ts";

const items = itemBook(
  JSON.parse(
    readFileSync(
      new URL("../../shared/item-facts.json", import.meta.url),
      "utf8",
    ),
  ),
);
const potion = (name: string, quantity: number, noted = false) => {
  const { id } = items.find(name)!;
  // Notes come right after their item.
  if (noted) assert.ok(items.get(id + 1)?.noted, name);
  return { id: noted ? id + 1 : id, name, quantity };
};
const storages = (list: (Stack & { name: string })[]): Storages =>
  readStorages(
    {
      containers: [
        {
          name: "Inventory",
          category: "carryable",
          observed: true,
          items: [
            { id: 11941, name: "Looting bag", quantity: 1, noted: false },
            ...list.map((stack) => ({
              ...stack,
              noted: items.get(stack.id)!.noted,
            })),
          ],
        },
      ],
    } as unknown as Parameters<typeof readStorages>[0],
    items,
  );
const names = (stacks: Stack[]) =>
  Object.fromEntries(
    stacks.map(({ id, quantity }) => [items.get(id)!.name, quantity]),
  );
const stocked = storages([
  potion("Super combat potion(4)", 100, true),
  potion("Ranging potion(4)", 100, true),
  potion("Magic potion(4)", 100, true),
  potion("Imbued heart", 1),
  potion(regeneration, 100, true),
  potion("Prayer potion(4)", 100, true),
  potion("Blighted super restore(4)", 100, true),
]);
const suggest = (
  styles: Style[],
  { slots = 10, from = stocked, setup = [] as Stack[] } = {},
) =>
  suggestPotions({
    slots,
    styles,
    prayerShare: 0.6,
    setup,
    storages: from,
    items,
  });

test("only names potions that exist", () => {
  for (const name of [
    ...Object.values(boosts).flat(),
    ...prayerPotions,
    regeneration,
  ])
    assert.ok(items.find(name)?.tradeable, name);
});

test("picks potions by style, one to regenerate and the most for prayer", () => {
  const heart = [{ id: items.find("Imbued heart")!.id, quantity: 1 }];
  assert.deepEqual(names(suggest(["melee", "magic"], { setup: heart })), {
    "Super combat potion(4)": 1,
    [regeneration]: 1,
    "Prayer potion(4)": 5,
  });
  assert.deepEqual(names(suggest(["ranged", "magic"])), {
    "Ranging potion(4)": 1,
    "Imbued heart": 1,
    [regeneration]: 1,
    "Prayer potion(4)": 4,
  });
  assert.deepEqual(names(suggest(["melee"], { slots: 1 })), {
    "Super combat potion(4)": 1,
  });
});

test("only picks what there is, and fills up with super restores", () => {
  const from = storages([
    potion("Prayer potion(4)", 2),
    potion("Super restore(4)", 50, true),
    potion("Blighted super restore(4)", 50, true),
  ]);
  assert.deepEqual(names(suggest(["melee"], { from })), {
    "Prayer potion(4)": 2,
    "Super restore(4)": 4,
  });
  assert.deepEqual(suggest(["melee"], { from: storages([]) }), []);
});

test("suggests what can also be packed", () => {
  const trip: Activity = { name: "A boss", unsafe: true, tripMinutes: 30 };
  const setup = { worn: [], inventory: [] };
  const { free } = pack(stocked, setup, trip, { items }).checked.slots;
  const potions = suggest(["melee", "ranged"], { slots: free });
  const { checked } = pack(stocked, { ...setup, inventory: potions }, trip, {
    items,
  });
  assert.deepEqual(checked.problems, []);
  const used = potions.reduce((sum, { quantity }) => sum + quantity, 0);
  assert.equal(checked.slots.free, free - used);
});

test("works out how long prayer lasts", () => {
  const go = (more: Partial<Parameters<typeof prayerMinutes>[0]>) =>
    prayerMinutes({
      level: 99,
      bonus: 0,
      drain: drains.protection,
      potions: 0,
      regenerations: 0,
      ...more,
    });
  // One point every 3 seconds, and half as fast at +30.
  assert.equal(go({}), 99 / 20);
  assert.equal(go({ bonus: 30 }), 99 / 10);
  assert.equal(go({ potions: 1 }), (99 + 4 * 31) / 20);
  // It runs out before the potion has given everything.
  const both = drains.protection + drains.damage;
  assert.equal(go({ drain: both, regenerations: 1 }), 99 / (60 - 8.25));
  // This one lasts longer than the potion does.
  assert.equal(
    go({ potions: 4, regenerations: 1 }),
    (99 + 4 * 4 * 31 + 264) / 20,
  );
  // It never runs out while the potion works.
  assert.equal(go({ bonus: 60, regenerations: 1 }), (99 + 264) * 0.15);
});
