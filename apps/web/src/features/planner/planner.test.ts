import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Export } from "../storage/export-file";
import { items } from "@osrskit/game-data/items";
import { xpForLevel } from "../character/character.ts";
import type { AccountFacts } from "./account-facts.ts";
import { withChanges } from "./answers.ts";
import { openPlanner, planSchema, setupSchema, type Plan } from "./planner.ts";

const demons = "Tormented Demons";
const account: AccountFacts = {
  ultimate: true,
  levels: { Attack: 99, Defence: 99, Magic: 99, Prayer: 99, Slayer: 99 },
  xp: {},
  quests: ["While Guthix Sleeps"],
  diaries: {},
};
const noteOf = (id: number) => {
  for (let note = id + 1; note < id + 20; note++)
    if (items.get(note)?.noted && items.get(note)?.id === id) return note;
  throw Error("No note of " + id);
};
/** "Shark (noted)" is a note. */
const itemOf = (text: string, quantity: number) => {
  const name = text.replace(/ \(noted\)$/, "");
  const known = items.find(name);
  assert.ok(known, name);
  const noted = name !== text;
  return { id: noted ? noteOf(known.id) : known.id, name, noted, quantity };
};
type Container = Export["containers"][number];
const storage = (
  name: string,
  has: Record<string, number> = {},
  more: Partial<Container> = {},
): Container => ({
  category: "carryable",
  name,
  observed: true,
  updatedAt: "2026-12-01T10:00:00Z",
  items: Object.entries(has).map(([name, amount]) => itemOf(name, amount)),
  ...more,
});
const open = (
  containers: Container[],
  more: Partial<Parameters<typeof openPlanner>[0]> = {},
) =>
  openPlanner({
    from: { version: 1, character: "Zezima", containers },
    account,
    ...more,
  });
const codes = (found: { code: string }[]) => found.map(({ code }) => code);
const oneStep = (step: Plan["steps"][number]): Plan => ({ steps: [step] });
const move = (item: string | number, from: string, to: string, quantity = 1) =>
  oneStep({ moves: [{ item, quantity, from, to }] });
const problems = (planner: ReturnType<typeof open>, plan: Plan) =>
  codes(planner.check(plan).steps[0].problems);

test("everything can be sent as JSON and comes back the same", () => {
  const planner = open([
    storage("Inventory", { Shark: 3, "Abyssal whip": 1 }),
    storage("Equipment"),
  ]);
  const suggested = planner.suggest({
    activity: demons,
    worn: ["Abyssal whip"],
    inventory: [],
  });
  const sent = JSON.parse(JSON.stringify(suggested));
  const plan = planSchema.parse(sent.plan);
  assert.deepEqual(plan, suggested.plan);
  assert.deepEqual(planner.check(plan), suggested.simulated);
  const { changed } = suggested.simulated.steps[0];
  assert.deepEqual(changed.find(({ name }) => name === "Equipment")?.items, [
    { id: 4151, name: "Abyssal whip", quantity: 1 },
  ]);
});

test("a plan cannot say what an activity is like or how long it takes", () => {
  const step = { moves: [], activity: demons };
  assert.ok(planSchema.safeParse({ steps: [step] }).success);
  for (const claim of [
    { unsafe: false },
    { hours: 0 },
    { activity: "Somewhere safe" },
    { activity: { name: demons, unsafe: false } },
  ])
    assert.ok(
      !planSchema.safeParse({ steps: [{ ...step, ...claim }] }).success,
      JSON.stringify(claim),
    );
  const planner = open([
    storage("Deathbank (Zulrah)", { "Abyssal whip": 1 }, { category: "death" }),
  ]);
  assert.deepEqual(
    problems(planner, oneStep({ moves: [], activity: demons })),
    ["deathbank-at-risk"],
  );
  // Moving something else around does not put it at risk.
  assert.deepEqual(problems(planner, oneStep({ moves: [] })), []);
});

test("works out the time from the player's rate, or else the wiki's", () => {
  const plan = oneStep({ moves: [], activity: demons, kills: 110 });
  const wiki = open([]).check(plan);
  assert.equal(wiki.hours, 2);
  assert.equal(wiki.steps[0].time?.from, "wiki");
  const own = open([], {
    answers: { activities: { [demons]: { killsAnHour: 44 } } },
  });
  assert.equal(own.check(plan, { hours: 3 }).ok, true);
  assert.equal(own.check(plan).steps[0].time?.from, "player");
  // What was worked out for their gear goes before the wiki, not before them.
  const estimated = open([], { rates: { [demons]: 40 } });
  assert.equal(estimated.check(plan).hours, 2.75);
  assert.equal(estimated.check(plan).steps[0].time?.from, "estimate");
  assert.equal(estimated.prepared([]).check(plan).hours, 2.75);
  const both = open([], {
    rates: { [demons]: 40 },
    answers: { activities: { [demons]: { killsAnHour: 44 } } },
  });
  assert.equal(both.check(plan).steps[0].time?.from, "player");

  const late = own.check(
    { steps: [...plan.steps, ...plan.steps] },
    { hours: 4 },
  );
  assert.equal(late.hours, 5);
  assert.equal(late.ok, false);
  assert.deepEqual(codes(late.problems), ["too-long"]);

  const unknown = oneStep({ moves: [], activity: demons });
  assert.equal(own.check(unknown).ok, true);
  assert.equal(own.check(unknown).hours, undefined);
  assert.deepEqual(codes(own.check(unknown, { hours: 4 }).problems), [
    "no-time",
  ]);
});

test("a storage that was never looked into is not empty", () => {
  const planner = open([
    storage("Inventory", { "Seed box": 1 }),
    storage("Seed Box", {}, { observed: false, updatedAt: undefined }),
    storage("Herb Sack"),
  ]);
  assert.deepEqual(
    problems(planner, move("Ranarr seed", "Seed Box", "Inventory")),
    ["not-known"],
  );
  assert.ok(
    problems(
      planner,
      move("Grimy ranarr weed", "Herb Sack", "Inventory"),
    ).includes("not-there"),
  );
  const { storages } = planner.observed();
  assert.deepEqual(
    storages.map(({ name, known }) => [name, known]),
    [
      ["Inventory", true],
      ["Seed Box", false],
      ["Herb Sack", true],
    ],
  );
});

test("keeps what was seen apart from what would happen", () => {
  const planner = open([
    storage("Inventory", { Shark: 2 }),
    storage("Equipment", {}, { updatedAt: "2026-12-02T10:00:00Z" }),
  ]);
  const before = structuredClone(planner.observed());
  assert.equal(before.seen, "2026-12-02T10:00:00Z");
  const plan = move("Shark", "Inventory", "Nowhere", 2);
  const once = planner.check(plan);
  assert.deepEqual(once.source, { character: "Zezima", seen: before.seen });
  assert.deepEqual(once.steps[0].changed, [{ name: "Inventory", items: [] }]);
  assert.deepEqual(planner.observed(), before);
  assert.deepEqual(planner.check(plan), once);
  // Within one plan, a step does start where the last one ended.
  const twice = planner.check({ steps: [...plan.steps, ...plan.steps] });
  assert.deepEqual(
    twice.steps.map((step) => codes(step.problems)),
    [[], ["not-there"]],
  );
});

test("finds items by the names it lists them with", () => {
  const planner = open([
    storage("Inventory", { Shark: 1, "Shark (noted)": 5 }),
    storage(
      "POH Magic Wardrobe",
      {},
      {
        category: "poh",
        items: [11850, 13579].map((id) => ({
          id,
          name: "Graceful hood",
          noted: false,
          quantity: 1,
        })),
      },
    ),
  ]);
  const [{ items: listed }] = planner.observed().storages;
  assert.deepEqual(
    listed.map(({ name }) => name),
    ["Shark", "Shark (noted)"],
  );
  assert.deepEqual(
    problems(planner, move("shark (noted)", "Inventory", "Nowhere", 5)),
    [],
  );
  assert.deepEqual(
    problems(planner, move("Shark", "Inventory", "Nowhere", 5)),
    ["not-there"],
  );
  const { steps } = planner.check(
    oneStep({
      moves: [
        {
          item: "Shark (noted)",
          quantity: 5,
          from: "Inventory",
          to: "Inventory",
          as: "Shark",
        },
      ],
    }),
  );
  assert.deepEqual(steps[0].problems, []);
  assert.equal(steps[0].slots.used, 6);
  assert.deepEqual(
    problems(planner, move("Graceful hood", "POH Magic Wardrobe", "Inventory")),
    ["ambiguous-item"],
  );
  assert.deepEqual(problems(planner, move("Sharkk", "Inventory", "Nowhere")), [
    "unknown-item",
  ]);
});

test("calls STASH units by where they are", () => {
  const place = "Easy · Lumbridge Swamp shed";
  const planner = open([
    storage("Inventory", { "Bronze dagger": 1 }),
    storage("STASH #28958", {}, { category: "stash" }),
  ]);
  assert.equal(planner.observed().storages[1].name, place);
  const [step] = planner.check(move("Bronze dagger", "Inventory", place)).steps;
  assert.deepEqual(codes(step.problems), ["stash-set"]);
  assert.ok(step.problems[0].message.startsWith(place));
  assert.equal(step.changed.at(-1)?.name, place);
});

test("does not take names of JavaScript's own for storages", () => {
  const planner = open([storage("Inventory", { Shark: 1 })]);
  for (const name of ["constructor", "toString", "__proto__"]) {
    assert.deepEqual(problems(planner, move("Shark", "Inventory", name)), [
      "no-such-place",
    ]);
    assert.deepEqual(problems(planner, move("Shark", name, "Inventory")), [
      "not-there",
    ]);
  }
});

test("fills the slots that a setup leaves with potions and food", () => {
  const supplies = {
    "Super combat potion(4) (noted)": 5,
    "Prayer potion(4) (noted)": 100,
    "Shark (noted)": 500,
  };
  const setup = setupSchema.parse({
    activity: demons,
    kills: 55,
    worn: ["Abyssal whip"],
    inventory: [{ item: "Dharok's greataxe", quantity: 1 }],
    styles: ["melee"],
    fill: "Shark",
  });
  const has = {
    ...supplies,
    "Abyssal whip": 1,
    "Dharok's greataxe": 1,
    "Looting bag": 1,
  };
  const potionsWith = (damagePrayer: "always" | "partly") => {
    const { simulated, potions } = open([storage("Inventory", has)], {
      answers: { activities: { [demons]: { damagePrayer } } },
    }).suggest(setup);
    assert.deepEqual(simulated.steps[0].problems, []);
    assert.equal(simulated.ok, true);
    assert.equal(simulated.steps[0].slots.free, 0);
    assert.equal(simulated.hours, 1);
    return Object.fromEntries(potions.map((p) => [p.name, p.quantity]));
  };
  const always = potionsWith("always");
  assert.equal(always["Super combat potion(4)"], 1);
  assert.ok(
    always["Prayer potion(4)"] > potionsWith("partly")["Prayer potion(4)"],
  );
});

test("brings the potions that a player chose, and no others", () => {
  const go = (potions?: Record<string, number>) => {
    const { room, simulated, ...suggested } = open([
      storage("Inventory", {
        "Looting bag": 1,
        "Super combat potion(4) (noted)": 5,
        "Prayer potion(4) (noted)": 100,
        "Super restore(4) (noted)": 3,
      }),
    ]).suggest(
      setupSchema.parse({
        ...bare,
        styles: ["melee"],
        potions:
          potions &&
          Object.entries(potions).map(([item, quantity]) => ({
            item,
            quantity,
          })),
      }),
    );
    return {
      room: room.now,
      free: simulated.steps[0].slots.free,
      codes: codes([...simulated.problems, ...simulated.steps[0].problems]),
      potions: Object.fromEntries(
        suggested.potions.map(({ name, quantity }) => [name, quantity]),
      ),
    };
  };
  const picked = go();
  assert.equal(picked.potions["Super combat potion(4)"], 1);

  const chosen = { "Prayer potion(4)": 3, "Super restore(4)": 2 };
  const own = go(chosen);
  assert.deepEqual(own.potions, chosen);
  assert.deepEqual(own.codes, []);
  // The slots that they can take stay the same, whatever is chosen.
  assert.equal(own.room, picked.room);
  assert.equal(own.free, own.room - 5);

  assert.deepEqual(go({}).potions, {});
  assert.deepEqual(go({ "Super restore(4)": 4 }).codes, ["not-owned"]);
  assert.ok(go({ "Prayer potion(4)": picked.room + 1 }).codes.length > 0);
});

test("says what a setup goes without", () => {
  const { simulated, missing } = open([storage("Inventory")]).suggest({
    activity: demons,
    worn: ["Abyssal whip"],
    inventory: [],
    drop: ["Abysal whip"],
  });
  assert.equal(simulated.ok, false);
  assert.deepEqual(codes(simulated.problems), ["unknown-item", "not-owned"]);
  assert.deepEqual(missing, [{ id: 4151, name: "Abyssal whip", quantity: 1 }]);
});

test("keeps and gets rid of what the player said", () => {
  // A sled is easy to replace, so it is left behind if nothing was said.
  const has = [storage("Inventory", { Sled: 1, "Shark (noted)": 5 })];
  const answers = {
    items: {
      [items.find("Sled")!.id]: { plan: "keep" },
      385: { plan: "discard" },
    },
  } as const;
  const setup = { activity: demons, worn: [], inventory: [] } as const;
  const names = (list: { name: string }[]) => list.map(({ name }) => name);
  const dropped = (
    more: Parameters<typeof open>[1],
    extra: { keep?: string[]; drop?: string[] } = {},
  ) => {
    const { rest, simulated } = open(has, more).suggest({
      ...setup,
      worn: [],
      inventory: [],
      ...extra,
    });
    return { dropped: names(rest.dropped), simulated };
  };
  assert.deepEqual(dropped({}).dropped, ["Sled"]);
  assert.deepEqual(dropped({ answers }).dropped, ["Shark (noted)"]);
  assert.equal(dropped({ answers }).simulated.ok, true);
  // What is said for one plan goes before what was answered.
  assert.deepEqual(
    dropped({ answers }, { keep: ["Shark (noted)"] }).dropped,
    [],
  );

  const planner = open(has, { answers });
  assert.deepEqual(problems(planner, move("Sled", "Inventory", "Nowhere")), [
    "player-keeps",
  ]);
  assert.deepEqual(
    problems(planner, move("Shark (noted)", "Inventory", "Nowhere", 5)),
    [],
  );
});

test("only leaves deathpiles for grinds as long as the player is fine with", () => {
  const has = [storage("Inventory", { "Fire cape": 1 })];
  const pile = { item: "Fire cape", from: "Inventory", to: "Deathpile" };
  /** One step for each number of kills, at 55 an hour. */
  const go = (deathpileHours: number | undefined, ...kills: unknown[]) => {
    const planner = open(has, {
      answers: {
        unsafeDeathpiles: true,
        deathpileHours,
        activities: { [demons]: { killsAnHour: 55, tripMinutes: 20 } },
      },
    });
    const steps = kills.map((kills, index) => ({
      moves: index ? [] : [{ ...pile, quantity: 1 }],
      activity: demons,
      kills,
    }));
    return planner
      .check(planSchema.parse({ steps }))
      .steps.map(({ problems }) => codes(problems));
  };
  assert.deepEqual(go(5, 275), [[]]);
  assert.deepEqual(go(5, 276), [["pile-grind-too-long"]]);
  assert.deepEqual(go(undefined, 5500), [[]]);
  assert.deepEqual(go(undefined, undefined), [[]]);
  assert.deepEqual(go(0, 1), [["pile-grind-too-long"]]);
  // Splitting it up does not make it any shorter.
  assert.deepEqual(go(5, 100, 175), [[], []]);
  assert.deepEqual(go(5, 200, 200), [
    ["pile-grind-too-long"],
    ["pile-grind-too-long"],
  ]);
  assert.deepEqual(go(5, 200, undefined), [["no-time"], ["no-time"]]);

  const suggest = (leave: "Deathpile" | undefined) =>
    open(has, {
      answers: {
        unsafeDeathpiles: true,
        deathpileHours: 5,
        activities: { [demons]: { tripMinutes: 20 } },
      },
    }).suggest(
      setupSchema.parse({
        activity: demons,
        kills: 5500,
        worn: [],
        inventory: [],
        leave,
      }),
    ).simulated;
  assert.deepEqual(codes(suggest("Deathpile").steps[0].problems), [
    "pile-grind-too-long",
  ]);
  assert.equal(suggest(undefined).ok, true);
});

/** What is asked about what is carried, by the name of the item. */
const asked = (suggested: ReturnType<ReturnType<typeof open>["suggest"]>) =>
  Object.fromEntries(
    suggested.questions.map(({ name, goes, hint }) => [
      name,
      [goes, hint?.plan],
    ]),
  );
const bare = { activity: demons, worn: [], inventory: [] } as const;
const bareSetup = () => setupSchema.parse(bare);

test("asks about what takes a slot and is not in the setup", () => {
  const { questions, ...rest } = open([
    storage("Inventory", {
      "Looting bag": 1,
      "Abyssal whip": 1,
      "Rune pouch": 1,
      Sled: 1,
      "Torstol seed": 26,
      "Fire cape": 1,
      "Saradomin brew(4)": 2,
      "Saradomin brew(4) (noted)": 90,
    }),
    storage("Looting Bag", { "Dragon claws": 1 }),
    storage("Rune Pouch", { "Blood rune": 100 }),
    storage("Seed Box", { "Attas seed": 13 }),
  ]).suggest({ ...bareSetup(), worn: ["Abyssal whip"] });
  assert.deepEqual(asked({ questions, ...rest }), {
    "Rune pouch": ["inventory", "keep"],
    Sled: ["behind", "discard"],
    "Torstol seed": ["bag", "use"],
    "Saradomin brew(4)": ["bag", "keep"],
    // It was in there already.
    "Dragon claws": ["bag", undefined],
  });
  // Notes are of the same item, so there is one question about both.
  const brews = questions.find(({ name }) => name === "Saradomin brew(4)");
  assert.deepEqual(
    brews?.stacks.map(({ quantity }) => quantity),
    [2, 90],
  );
});

test("keeps the questions in the same order, whatever is answered", () => {
  const has = [
    storage("Inventory", { "Looting bag": 1, "Dragon claws": 1, Sled: 1 }),
    storage("Looting Bag", { "Torstol seed": 5, "Granite maul": 1 }),
  ];
  const order = ["Dragon claws", "Sled", "Torstol seed", "Granite maul"];
  const id = (name: string) => items.find(name)!.id;
  for (const plan of ["keep", "use", "store", "discard"] as const)
    for (const name of order) {
      const answers = { items: { [id(name)]: { plan } } };
      const { questions } = open(has, { answers }).suggest(bareSetup());
      assert.deepEqual(
        questions.map(({ name }) => name),
        order,
      );
    }
});

test("gets rid of what is in the looting bag, which takes a new one", () => {
  const has = [
    storage("Inventory", { "Looting bag": 1, "Granite maul": 1 }),
    storage("Looting Bag", {
      "Dragon claws": 1,
      ...Object.fromEntries(
        ["Guam", "Marrentill", "Tarromin", "Harralander", "Ranarr"].map(
          (herb) => [`${herb} seed`, 5],
        ),
      ),
      "Shark (noted)": 5,
    }),
  ];
  const claws = items.find("Dragon claws")!.id;
  const { simulated, rest } = open(has, {
    answers: { items: { [claws]: { plan: "discard" } } },
  }).suggest(bareSetup());
  assert.equal(simulated.ok, true);
  assert.deepEqual(
    rest.dropped.map(({ name }) => name),
    ["Dragon claws"],
  );
  const [step] = simulated.steps;
  assert.ok(codes(step.notes).includes("new-bag"));
  const bag = step.changed.find(({ name }) => name === "Looting Bag")?.items;
  assert.ok(!bag?.some(({ id }) => id === claws));
  assert.ok(bag?.some(({ name }) => name === "Granite maul"));
  // Nothing has to be done to a bag that nothing comes out of.
  const { steps } = open(has).suggest(bareSetup()).simulated;
  assert.ok(!codes(steps[0].notes).includes("new-bag"));
});

test("says how much room there is, now and once things are used up", () => {
  const untradeable = { "Fire cape": 1, Sled: 1, "Book of the dead": 1 };
  const has = [
    storage("Inventory", { ...untradeable, "Barrows gloves": 1 }),
    storage("Equipment", { "Ava's assembler": 1, "Dragon gloves": 1 }),
  ];
  const id = (name: string) => items.find(name)!.id;
  const room = (answers: NonNullable<Parameters<typeof open>[1]>["answers"]) =>
    open(has, { answers }).suggest(bareSetup()).room;
  const { now } = room({});
  assert.deepEqual(room({}), { now, usedUp: now });
  const keep = { [id("Sled")]: { plan: "keep" } } as const;
  assert.deepEqual(room({ items: keep }), { now: now - 1, usedUp: now - 1 });
  const use = { [id("Sled")]: { plan: "use" } } as const;
  assert.equal(room({ items: use }).usedUp, now);
});

test("does not put away what the player keeps", () => {
  const has = [
    storage("Inventory", { "Dragon pickaxe": 1 }),
    storage("Pickaxe Statue (ToA)", {}, { category: "world" }),
  ];
  const pickaxe = items.find("Dragon pickaxe")!.id;
  const quests = [...account.quests, "Beneath Cursed Sands"];
  const goes = (plan?: "keep" | "store") => {
    const { questions, rest } = open(has, {
      account: { ...account, quests },
      answers: plan && { items: { [pickaxe]: { plan } } },
    }).suggest(bareSetup());
    return [questions[0]?.goes, questions[0]?.place, rest.stored.length];
  };
  const statue = "Pickaxe Statue (ToA)";
  assert.deepEqual(goes(), ["stored", statue, 1]);
  assert.deepEqual(goes("store"), ["stored", statue, 1]);
  assert.deepEqual(goes("keep"), ["bag", undefined, 0]);
});

test("shows changed answers before they are saved", () => {
  const answers = { items: { 385: { plan: "use" } } } as const;
  const next = withChanges(answers, [
    { about: "item", id: 385, answer: null },
    { about: "item", id: 4151, answer: { plan: "keep" } },
    { about: "activity", name: demons, answer: { tripMinutes: 20 } },
    { about: "unsafeDeathpiles", answer: true },
    { about: "deathpileHours", answer: 5 },
  ]);
  assert.deepEqual(next, {
    unsafeDeathpiles: true,
    deathpileHours: 5,
    activities: { [demons]: { tripMinutes: 20 } },
    items: { 4151: { plan: "keep" } },
  });
  assert.deepEqual(answers, { items: { 385: { plan: "use" } } });
});

test("does not plan for others than Ultimate Ironmen", () => {
  const planner = open([], { account: { ...account, ultimate: false } });
  const { ok, problems } = planner.check(oneStep({ moves: [] }));
  assert.equal(ok, false);
  assert.deepEqual(codes(problems), ["not-ultimate"]);
});

test("says so if levels and quests could not be checked", () => {
  const plan = oneStep({ moves: [], activity: demons });
  const without = open([], { account: undefined }).check(plan);
  assert.deepEqual(codes(without.notes), ["no-account"]);
  const { steps, notes } = open([], {
    account: { ...account, quests: [] },
  }).check(plan);
  assert.deepEqual(notes, []);
  assert.deepEqual(codes(steps[0].problems), ["quest"]);
});

test("needs no browser, page or server-only dependencies", () => {
  const packages = new Set<string>();
  const seen = new Set<string>();
  const follow = (file: URL) => {
    if (seen.has(file.href)) return;
    seen.add(file.href);
    const code = readFileSync(file, "utf8");
    assert.ok(!code.includes("import("), file.pathname);
    // Types are gone by the time that it runs.
    for (const [, kind, from] of code.matchAll(
      /^(?:import|export)\s+(type\s)?(?:[^;"=]*?from\s+)?"([^"]+)"/gm,
    )) {
      if (kind) continue;
      if (!from.startsWith(".")) packages.add(from);
      else if (from.endsWith(".ts") || from.endsWith(".js"))
        follow(new URL(from, file));
      else assert.ok(from.endsWith(".json"), `${file.pathname}: ${from}`);
    }
  };
  for (const name of ["planner.ts", "tormented-demons.ts", "account-facts.ts"])
    follow(new URL(name, import.meta.url));
  assert.ok(seen.size > 10);
  assert.deepEqual([...packages].sort(), [
    "@osrskit/core",
    "@osrskit/game-data/item-facts",
    "@osrskit/game-data/items",
    "zod",
  ]);
});

test("counts what is made of something as well once it is used up", () => {
  const has = [
    storage("Inventory", {
      "Irit seed": 20,
      "Gorilla bones": 3,
      Toadflax: 1,
    }),
  ];
  const id = (name: string) => items.find(name)!.id;
  const suggest = (name: string, how?: string, levels = { Farming: 99 }) => {
    const suggested = open(has, {
      account: { ...account, levels },
      answers: { items: { [id(name)]: { plan: "use", how } } },
    }).suggest(bareSetup());
    const { room, prep, questions } = suggested;
    return {
      frees: room.usedUp - room.now,
      prep,
      using: questions.find((question) => question.name === name)?.using,
    };
  };
  // The herbs take the slot that the seeds had.
  const seeds = suggest("Irit seed");
  assert.equal(seeds.using?.id, "plant");
  assert.equal(seeds.frees, 0);
  assert.ok(seeds.prep.hours > 0);
  const early = suggest("Irit seed", undefined, { Farming: 1 });
  assert.equal(early.using?.locked.length, 1);
  assert.deepEqual(early.prep, { hours: 0, unknown: [] });

  assert.equal(suggest("Gorilla bones", "bury").frees, 3);

  // There are several ways, so it takes the player to say which.
  const herb = suggest("Toadflax");
  assert.equal(herb.using, undefined);
  assert.deepEqual(herb.prep, { hours: 0, unknown: ["Toadflax"] });
  const how = "make-" + id("Saradomin brew(3)");
  assert.equal(suggest("Toadflax", how).using?.id, how);
});

test("starts over from what is left once something is used up", () => {
  const planner = open(
    [
      storage("Inventory", { "Gorilla bones": 3, Shark: 2 }),
      // Some storages are exported in parts with the same name.
      storage("Menagerie", { "Fire cape": 1 }, { category: "poh" }),
      storage("Menagerie", { "Abyssal whip": 1 }, { category: "poh" }),
      storage("Seed Box", {}, { observed: false, updatedAt: undefined }),
      {
        ...storage("LMS"),
        items: [{ id: 0, name: "LMS points", noted: false, quantity: 7 }],
      },
    ],
    {
      answers: {
        items: {
          [items.find("Gorilla bones")!.id]: { plan: "use", how: "bury" },
        },
      },
    },
  );
  const listed = ({ observed }: typeof planner) =>
    observed().storages.flatMap(({ name, items }) =>
      items.map((item) => `${name}: ${item.quantity} ${item.name}`),
    );
  const others = [
    "Menagerie: 1 Fire cape",
    "Menagerie: 1 Abyssal whip",
    "LMS: 7 LMS points",
  ];
  const all = ["Inventory: 3 Gorilla bones", "Inventory: 2 Shark", ...others];
  assert.deepEqual(listed(planner.prepared([])), all);

  const { questions } = planner.suggest(bareSetup());
  const after = planner.prepared(questions.filter(({ using }) => using));
  assert.deepEqual(listed(after), ["Inventory: 2 Shark", ...others]);
  assert.equal(
    after.observed().storages.find(({ name }) => name === "Seed Box")?.known,
    false,
  );
  // The one it came from stays as it was.
  assert.deepEqual(listed(planner), all);
});

const rift = "Guardians of the Rift";
/** Someone who can train Runecraft, with this much XP in it. */
const runecrafter = (xp?: number): AccountFacts => ({
  ...account,
  levels: { ...account.levels, Runecraft: 90 },
  xp: xp === undefined ? {} : { Runecraft: xp },
  quests: ["Temple of the Eye", "Sins of the Father"],
});
const nearly = (a: number | undefined, b: number) =>
  assert.ok(a !== undefined && Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("works out training from the XP there is, by the rate of each level", () => {
  const reach = (from: number | undefined, ...to: number[]) =>
    open([], { account: runecrafter(from) }).check({
      steps: to.map((xp) => ({ moves: [], activity: rift, xp })),
    });
  const [start, faster, last] = [75, 85, 99].map(xpForLevel);
  const both = reach(start, last);
  nearly(both.hours, (faster - start) / 50_000 + (last - faster) / 65_000);
  const time = both.steps[0].time;
  assert.ok(time && "left" in time);
  assert.equal(time.left, last - start);
  assert.equal(time.from, "wiki");
  // The second step starts where the first one ends.
  const split = reach(start, faster, last);
  nearly(split.hours, both.hours!);
  nearly(split.steps[1].time?.hours, (last - faster) / 65_000);
  assert.equal(reach(last, faster).hours, 0);

  // Nobody knows how long it takes without what they have now, and the wiki has
  // no rate for the lowest levels.
  assert.equal(reach(undefined, last).hours, undefined);
  assert.equal(reach(xpForLevel(30), last).hours, undefined);
  const plan = oneStep({ moves: [], activity: rift, xp: last });
  assert.deepEqual(
    codes(
      open([], { account: runecrafter() }).check(plan, { hours: 9 }).problems,
    ),
    ["no-time"],
  );
  // Kills say nothing about it.
  const kills = oneStep({ moves: [], activity: rift, kills: 5 });
  assert.equal(
    open([], { account: runecrafter(start) }).check(kills).hours,
    undefined,
  );

  const own = open([], {
    account: runecrafter(last - 100_000),
    answers: { activities: { [rift]: { xpAnHour: 50_000 } } },
  }).check(plan);
  assert.equal(own.hours, 2);
  assert.equal(own.steps[0].time?.from, "player");
});

test("suggests to use up what gives XP in the skill that is trained", () => {
  const has = [storage("Inventory", { "Daeyalt shard": 1000 })];
  const hint = (activity: typeof rift | typeof demons) =>
    open(has, { account: runecrafter(xpForLevel(90)) })
      .suggest({ activity, worn: [], inventory: [] })
      .questions.find(({ name }) => name === "Daeyalt shard")?.hint;
  assert.deepEqual(hint(rift), {
    plan: "use",
    why: "it gives Runecraft XP",
  });
  assert.notDeepEqual(hint(demons), hint(rift));
});

test("does not suggest to use up what only gives XP with things that are missing", () => {
  // Runes go in splitbark for a little experience.
  const { questions } = open(
    [storage("Inventory", { "Blood rune": 100_000, "Nature rune": 100_000 })],
    { account: runecrafter(xpForLevel(98)) },
  ).suggest({ activity: rift, worn: [], inventory: [] });
  assert.equal(questions.length, 2);
  for (const { hint } of questions) assert.notEqual(hint?.plan, "use");
});

test("says how long training takes once the prep is done", () => {
  const [start, last] = [90, 99].map(xpForLevel);
  const prepFor = (made: string, activity: typeof rift | typeof demons) => {
    const id = items.find("Daeyalt shard")!.id;
    const how = "make-" + items.find(made)!.id;
    return open([storage("Inventory", { "Daeyalt shard": 10_000 })], {
      account: runecrafter(start),
      answers: { items: { [id]: { plan: "use", how } } },
    }).suggest({ activity, xp: last, worn: [], inventory: [] });
  };
  const { prep, questions } = prepFor("Blood rune", rift);
  const [{ amount }] = questions[0].using!.experience;
  nearly(prep.training, (last - start - amount) / 65_000);
  // It is only about the skill that is trained, and what can be done already.
  assert.equal(prepFor("Blood rune", demons).prep.training, undefined);
  assert.equal(prepFor("Wrath rune", rift).prep.training, undefined);
});

test("leaves a deathbank alone for what is safe", () => {
  const planner = open(
    [
      storage("Inventory", { Shark: 1 }),
      storage("Deathbank (Hespori)", { "Abyssal whip": 1 }),
    ],
    { account: runecrafter(xpForLevel(90)) },
  );
  const setup = { worn: [], inventory: [] };
  const safe = planner.suggest({ ...setup, activity: rift });
  assert.deepEqual(codes(safe.simulated.steps[0].problems), []);
  assert.ok(!safe.questions.some(({ name }) => name === "Abyssal whip"));
  const unsafe = planner.suggest({ ...setup, activity: demons });
  assert.ok(unsafe.questions.some(({ name }) => name === "Abyssal whip"));
});
