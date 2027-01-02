import assert from "node:assert/strict";
import { test } from "node:test";
import type { Skill } from "@osrskit/game-data/item-facts";
import { items } from "@osrskit/game-data/items";
import type { AccountFacts } from "./account-facts.ts";
import type { Answers } from "./answers.ts";
import { openPlanner, setupSchema } from "./planner.ts";
import { estimateRate } from "./rate.ts";

const demons = "Tormented Demons";
const skills: Skill[] = [
  "Attack",
  "Strength",
  "Defence",
  "Hitpoints",
  "Ranged",
  "Magic",
  "Prayer",
];
const account: AccountFacts = {
  ultimate: true,
  levels: Object.fromEntries(skills.map((skill) => [skill, 99])),
  xp: {},
  quests: ["King's Ransom", "A Kingdom Divided", "While Guthix Sleeps"],
  diaries: {},
};
const armour = ["Bandos chestplate", "Bandos tassets", "Barrows gloves"];
const melee = [...armour, "Emberlight", "Dragon defender"];
const bow = ["Scorching bow", "Amethyst arrow"];
const planner = openPlanner({
  from: {
    version: 1,
    character: "Zezima",
    containers: [
      {
        category: "carryable",
        name: "Inventory",
        observed: true,
        updatedAt: "2026-12-01T10:00:00Z",
        items: ["Super combat potion(4)", "Ranging potion(4)"].map((name) => ({
          id: items.find(name)!.id,
          name,
          noted: false,
          quantity: 5,
        })),
      },
    ],
  },
});
function rate(
  worn: string[],
  bring: string[],
  {
    styles = ["melee", "ranged"],
    potions,
    who = account,
    ...own
  }: NonNullable<Answers["activities"]>[typeof demons] & {
    who?: AccountFacts;
  } = {},
) {
  const setup = setupSchema.parse({
    activity: demons,
    worn,
    inventory: bring.map((item) => ({ item, quantity: 1 })),
    styles,
    potions: potions?.map(({ id, quantity }) => ({ item: id, quantity })),
  });
  return estimateRate({
    setup,
    observed: planner.observed(),
    account: who,
    answers: { activities: { [demons]: own } },
  });
}

test("goes by whether it is their Slayer task", () => {
  const helmet = ["Slayer helmet (i)", ...melee];
  const always = rate(helmet, bow, { onTask: "always" })!;
  const { onTask, offTask } = always;
  assert.ok(onTask > offTask && offTask > 30, JSON.stringify(always));
  assert.equal(always.killsAnHour, onTask);
  assert.equal(rate(helmet, bow, { onTask: "never" })!.killsAnHour, offTask);
  assert.equal(rate(helmet, bow)!.killsAnHour, offTask);
  const { killsAnHour } = rate(helmet, bow, { onTask: "sometimes" })!;
  assert.ok(killsAnHour > offTask && killsAnHour < onTask);
  // Without the helmet it makes no difference.
  const bare = rate(melee, bow, { onTask: "always" })!;
  assert.equal(bare.onTask, bare.offTask);
});

test("uses whatever is brought to swap to, however it is worn", () => {
  const some = rate(melee, bow)!.killsAnHour;
  const more = rate(melee, [
    ...bow,
    "Black d'hide body",
    "Black d'hide chaps",
    "Necklace of anguish",
    "Dragon 2h sword",
  ])!.killsAnHour;
  assert.ok(more > some, `${more} and ${some}`);
  // Which of it is worn at the start makes no difference.
  const swapped = rate(
    [...armour, ...bow],
    ["Emberlight", "Dragon defender"],
  )!.killsAnHour;
  assert.ok(Math.abs(swapped - some) <= 1, `${swapped} and ${some}`);
  // What is no gear, or not known to the calculator, is not in the way.
  assert.equal(rate(melee, [...bow, "Shark"])!.killsAnHour, some);
});

test("counts the potions and prayers that they use", () => {
  const usual = rate(melee, bow)!.killsAnHour;
  assert.ok(rate(melee, bow, { potions: [] })!.killsAnHour < usual);
  assert.ok(rate(melee, bow, { damagePrayer: "partly" })!.killsAnHour < usual);
  const low = { ...account, levels: { ...account.levels, Prayer: 43 } };
  assert.ok(rate(melee, bow, { who: low })!.killsAnHour < usual);
});

test("only casts what the character can", () => {
  const mage = { styles: ["melee" as const, "magic" as const] };
  assert.ok(rate(melee, [], mage));
  assert.equal(
    rate(melee, [], { ...mage, who: { ...account, quests: [] } }),
    undefined,
  );
});

test("has no estimate without a second style or their levels", () => {
  assert.equal(rate(melee, bow, { styles: ["melee"] }), undefined);
  assert.equal(rate(melee, bow, { styles: [] }), undefined);
  assert.equal(rate(melee, []), undefined);
  assert.equal(
    estimateRate({
      setup: setupSchema.parse({
        activity: demons,
        worn: melee,
        inventory: [],
        styles: ["melee", "magic"],
      }),
      observed: planner.observed(),
    }),
    undefined,
  );
});
