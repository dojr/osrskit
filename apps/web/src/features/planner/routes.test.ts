import assert from "node:assert/strict";
import { test } from "node:test";
import { items } from "@osrskit/game-data/items";
import { xpForLevel } from "../character/character.ts";
import type { AccountFacts } from "./account-facts.ts";
import type { Answers } from "./answers.ts";
import { openPlanner, setupSchema } from "./planner.ts";
import { compareRoutes, type Compared } from "./routes.ts";

const demons = "Tormented Demons" as const;
const account: AccountFacts = {
  ultimate: true,
  levels: { Prayer: 99, Farming: 99, Herblore: 99, Crafting: 99 },
  xp: {},
  quests: ["While Guthix Sleeps"],
  diaries: {},
};
const idOf = (name: string) => {
  const item = items.find(name);
  assert.ok(item, name);
  return item.id;
};
/** Routes for 550 demons at 55 an hour, which is 10 hours. */
function compare({
  has,
  use = {},
  hours = {},
  own = {},
  kills = 550,
  styles,
  levels = account.levels,
  today,
  ...more
}: {
  has: Record<string, number>;
  /** What to use up, with the way if there are several. */
  use?: Record<string, string | undefined>;
  /** How long the player said that some of it takes. */
  hours?: Record<string, number>;
  own?: NonNullable<Answers["activities"]>[typeof demons];
  kills?: number | null;
  styles?: ("melee" | "magic")[];
  levels?: AccountFacts["levels"];
  today?: string;
} & Pick<Answers, "unsafeDeathpiles" | "deathpileHours" | "hoursADay">) {
  const answers: Answers = {
    ...more,
    activities: { [demons]: { killsAnHour: 55, ...own } },
    items: Object.fromEntries(
      Object.entries(use).map(([name, how]) => [
        idOf(name),
        { plan: "use", how, hours: hours[name] },
      ]),
    ),
  };
  const facts = { ...account, levels };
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
          items: Object.entries(has).map(([name, quantity]) => ({
            id: idOf(name),
            name,
            noted: false,
            quantity,
          })),
        },
      ],
    },
    account: facts,
    answers,
  });
  const setup = setupSchema.parse({
    activity: demons,
    worn: [],
    inventory: [],
    ...(kills !== null && { kills }),
    styles,
  });
  return compareRoutes({ planner, setup, account: facts, answers, today });
}
const ids = ({ routes }: Compared) => routes.map(({ id }) => id);
const route = ({ routes }: Compared, id: string) => {
  const found = routes.find((route) => route.id === id);
  assert.ok(found, id);
  return found;
};

test("only has going now if there is nothing to use up", () => {
  const compared = compare({ has: { "Gorilla bones": 3 } });
  assert.deepEqual(ids(compared), ["now"]);
  const now = route(compared, "now");
  assert.deepEqual(now.hours, {
    prep: 0,
    unknown: [],
    grind: 10,
    between: undefined,
    total: 10,
  });
  assert.equal(now.trip, undefined);
  assert.deepEqual(compared.waiting, []);
});

test("counts trips and the time between them once their length is known", () => {
  const trips = (own: Parameters<typeof compare>[0]["own"]) => {
    const { hours, trip } = route(compare({ has: {}, own }), "now");
    return [trip?.count, hours.between, hours.total];
  };
  assert.deepEqual(trips({}), [undefined, undefined, 10]);
  // 20 trips, with 5 minutes between them unless the player says otherwise.
  assert.deepEqual(trips({ tripMinutes: 30 }), [20, 95 / 60, 10 + 95 / 60]);
  assert.deepEqual(
    trips({ tripMinutes: 30, resetMinutes: 12 }),
    [20, 3.8, 13.8],
  );
  assert.deepEqual(trips({ tripMinutes: 30, resetMinutes: 0 }), [20, 0, 10]);

  // Restocks after trips 6, 12 and 18, on top of the 19 resets.
  const often = { tripMinutes: 30, resetMinutes: 6, restockMinutes: 20 };
  assert.deepEqual(trips({ ...often, restockTrips: 6 }), [20, 2.9, 12.9]);
  // None is needed after the last trip, and without how many it is not counted.
  assert.deepEqual(trips({ ...often, restockTrips: 20 }), [20, 1.9, 11.9]);
  assert.deepEqual(trips(often), [20, 1.9, 11.9]);

  const open = route(
    compare({ has: {}, own: { tripMinutes: 30 }, kills: null }),
    "now",
  );
  assert.deepEqual(open.trip, { minutes: 30, count: undefined });
  assert.equal(open.hours.total, undefined);
});

test("starts a route with what the prep leaves", () => {
  const compared = compare({
    has: { "Gorilla bones": 3 },
    use: { "Gorilla bones": "bury" },
  });
  // Burying takes seconds and frees slots, so there is no more to it.
  assert.deepEqual(ids(compared), ["now", "balanced"]);
  const now = route(compared, "now");
  const balanced = route(compared, "balanced");
  assert.equal(balanced.suggested.room.now, now.suggested.room.now + 3);
  assert.deepEqual(
    balanced.prep.map(({ name, use }) => [name, use.id]),
    [["Gorilla bones", "bury"]],
  );
  const { hours } = balanced;
  assert.ok(hours.prep > 0);
  assert.equal(hours.total, hours.prep + 10);
  assert.deepEqual(
    balanced.experience.map(({ skill }) => skill),
    ["Prayer"],
  );
  assert.deepEqual(balanced.storages.storages[0].items, []);
  assert.equal(now.storages.storages[0].items[0].quantity, 3);
});

test("keeps slow prep and what still needs something for the full one", () => {
  const brew = "make-" + idOf("Saradomin brew(3)");
  const compared = compare({
    has: { "Gorilla bones": 3, "Irit seed": 200, Toadflax: 2 },
    use: { "Gorilla bones": "bury", "Irit seed": undefined, Toadflax: brew },
  });
  assert.deepEqual(ids(compared), ["now", "balanced", "full"]);
  const names = (id: string) =>
    route(compared, id)
      .prep.map(({ name }) => name)
      .toSorted();
  assert.deepEqual(names("balanced"), ["Gorilla bones"]);
  assert.deepEqual(names("full"), ["Gorilla bones", "Irit seed", "Toadflax"]);
  assert.ok(route(compared, "full").hours.prep > 1);
});

test("has no prep that takes longer than a tenth of the grind", () => {
  const go = (kills: number) =>
    ids(
      compare({
        has: { "Gorilla bones": 25 },
        use: { "Gorilla bones": "bury" },
        kills,
      }),
    );
  assert.deepEqual(go(550), ["now", "balanced"]);
  // This is about a minute.
  assert.deepEqual(go(1), ["now", "full"]);
});

test("says why something can't be used up yet", () => {
  const compared = compare({
    has: { Toadflax: 2, "Irit seed": 5 },
    use: { Toadflax: undefined, "Irit seed": undefined },
    levels: { Prayer: 99, Farming: 1 },
  });
  assert.deepEqual(ids(compared), ["now"]);
  assert.deepEqual(
    Object.fromEntries(compared.waiting.map(({ name, why }) => [name, why])),
    { Toadflax: "no-way", "Irit seed": "locked" },
  );
});

test("only leaves a deathpile if the player is fine with it", () => {
  const go = (more: Partial<Parameters<typeof compare>[0]>) =>
    compare({
      has: { "Fire cape": 1, "Prayer potion(4)": 20 },
      own: { tripMinutes: 30 },
      styles: ["melee"],
      ...more,
    });
  assert.deepEqual(ids(go({})), ["now"]);
  assert.deepEqual(ids(go({ unsafeDeathpiles: true, own: {} })), ["now"]);
  assert.deepEqual(ids(go({ unsafeDeathpiles: true, deathpileHours: 9 })), [
    "now",
  ]);
  const compared = go({ unsafeDeathpiles: true, deathpileHours: 10 });
  assert.deepEqual(ids(compared), ["now", "pile"]);
  const pile = route(compared, "pile");
  assert.ok(
    pile.suggested.room.now > route(compared, "now").suggested.room.now,
  );
  // They have to be back before it is gone, however long the potions last.
  assert.ok(pile.trip && pile.trip.minutes < 45);
  // More trips of 60 minutes would be too long for one at all.
  assert.deepEqual(
    ids(go({ unsafeDeathpiles: true, own: { tripMinutes: 60 } })),
    ["now"],
  );
});

test("says what all the trips together need more of", () => {
  const short = (own: { tripMinutes?: number }) =>
    route(
      compare({ has: { "Prayer potion(4)": 25 }, own, styles: ["melee"] }),
      "now",
    ).short.map(({ name }) => name);
  assert.ok(!short({}).includes("Prayer potion(4)"));
  assert.ok(short({ tripMinutes: 30 }).includes("Prayer potion(4)"));
});

test("brings the same heart on every trip", () => {
  const { short, suggested } = route(
    compare({
      has: { "Imbued heart": 1 },
      own: { tripMinutes: 30 },
      styles: ["magic"],
    }),
    "now",
  );
  assert.deepEqual(
    suggested.potions.map(({ name }) => name),
    ["Imbued heart"],
  );
  assert.deepEqual(short, []);
});

test("says on which day each route is done", () => {
  const seeds = {
    has: { "Irit seed": 100 },
    use: { "Irit seed": undefined },
    own: { deadline: "2027-01-03" },
    today: "2026-12-31",
  };
  const compared = compare({ ...seeds, hoursADay: 3 });
  const now = route(compared, "now").schedule!;
  // 10 hours take 4 days of 3.
  assert.deepEqual([now.days, now.done], [4, "2027-01-03"]);
  assert.deepEqual(now.deadline, { spare: 0 });
  // The seeds need more than the few minutes that planting takes.
  const full = route(compared, "full");
  assert.ok(full.schedule!.growing! > full.hours.prep / 3);
  assert.ok(full.schedule!.deadline!.spare < 0);

  assert.equal(route(compare(seeds), "now").schedule!.hoursADay, 2);
  assert.equal(
    route(compare({ ...seeds, kills: null }), "now").schedule,
    undefined,
  );
  assert.equal(
    route(compare({ ...seeds, today: undefined }), "now").schedule,
    undefined,
  );
});

test("goes by what the player says that prep takes", () => {
  const brew = "make-" + idOf("Antidote+(4)");
  const full = (hours?: Record<string, number>) =>
    route(
      compare({ has: { Toadflax: 100 }, use: { Toadflax: brew }, hours }),
      "full",
    ).hours;
  // The roots and milk have to come from somewhere.
  assert.deepEqual(full().unknown, ["Toadflax"]);
  const said = full({ Toadflax: 6 });
  assert.deepEqual([said.prep, said.unknown, said.total], [6, [], 16]);
});

const rift = "Guardians of the Rift" as const;
/** Routes for someone who wants level 99 from level 95. */
function train({
  has,
  use = [],
  farming = 99,
  deathbank = {},
  wantsDeathbank,
}: {
  has: Record<string, number>;
  /** What to make blood runes of. */
  use?: string[];
  farming?: number;
  /** What is in one already. */
  deathbank?: Record<string, number>;
  wantsDeathbank?: boolean;
}) {
  const answers: Answers = {
    activities: { [rift]: { deathbank: wantsDeathbank } },
    items: Object.fromEntries(
      use.map((name) => [
        idOf(name),
        { plan: "use", how: "make-" + idOf("Blood rune") },
      ]),
    ),
  };
  const account: AccountFacts = {
    ultimate: true,
    levels: { Runecraft: 95, Farming: farming },
    xp: { Runecraft: xpForLevel(95) },
    quests: ["Temple of the Eye", "Sins of the Father"],
    diaries: {},
  };
  const storage = (
    category: "carryable" | "death",
    name: string,
    has: Record<string, number>,
  ) => ({
    category,
    name,
    observed: true,
    items: Object.entries(has).map(([name, quantity]) => ({
      id: idOf(name),
      name,
      noted: false,
      quantity,
    })),
  });
  const planner = openPlanner({
    from: {
      version: 1,
      character: "Zezima",
      containers: [
        storage("carryable", "Inventory", has),
        storage("death", "Deathbank (Hespori)", deathbank),
      ],
    },
    account,
    answers,
  });
  const setup = {
    activity: rift,
    xp: xpForLevel(99),
    worn: [],
    inventory: [],
    leave: planner.deathbankFor(rift).leave,
  };
  return compareRoutes({ planner, setup, account, answers });
}

test("prep that gives XP in the skill leaves less to train", () => {
  const compared = train({
    has: { "Daeyalt shard": 10_000 },
    use: ["Daeyalt shard"],
  });
  const now = route(compared, "now");
  const full = route(compared, "full");
  const gained = full.experience.find(({ skill }) => skill === "Runecraft")!;
  assert.ok(gained.amount > 100_000);
  const left = xpForLevel(99) - xpForLevel(95);
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6);
  near(now.hours.grind!, left / 65_000);
  near(full.hours.grind!, (left - gained.amount) / 65_000);
  assert.ok(full.hours.prep > 0);
  near(full.hours.total!, full.hours.prep + full.hours.grind!);
  // It takes no trips to a bank, so there is nothing to count between them.
  assert.equal(now.trip, undefined);
  assert.equal(now.hours.between, undefined);
});

test("does a safe grind with everything else in a deathbank", () => {
  const has = { "Abyssal whip": 1, "Imbued heart": 1, Shark: 5 };
  const free = (more: Partial<Parameters<typeof train>[0]> = {}) =>
    route(train({ has, ...more }), "now").suggested.room.now;
  assert.equal(free(), 28);
  // Not if they can't, don't want to or would lose what is in one.
  assert.ok(free({ farming: 64 }) < 28);
  assert.ok(free({ wantsDeathbank: false }) < 28);
  assert.ok(free({ deathbank: { "Dragon defender": 1 } }) < 28);
});

test("uses things up with only what that takes carried", () => {
  const has = {
    "Daeyalt shard": 10_000,
    "Colossal pouch": 1,
    // Worn, so these take no slot.
    "Boots of the Eye": 1,
    "Abyssal lantern (redwood logs)": 1,
    "Abyssal whip": 10,
  };
  const use = ["Daeyalt shard"];
  const [now, full] = (["now", "full"] as const).map((id) =>
    route(train({ has, use }), id),
  );
  // The shards, the pouch and the runes leave 25 slots, and 40 in the pouch.
  assert.ok(
    Math.abs(full.hours.prep - Math.ceil(10_000 / 65) / 55) < 1e-9,
    String(full.hours.prep),
  );
  assert.equal(now.suggested.room.now, 28);
  // The runes are made after everything went in the deathbank.
  assert.equal(full.suggested.room.now, 27);
  const alone = train({ has, use, wantsDeathbank: false }).routes.at(-1)!;
  assert.ok(alone.hours.prep > full.hours.prep);
});
