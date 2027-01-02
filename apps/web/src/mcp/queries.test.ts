import assert from "node:assert/strict";
import { test } from "node:test";
import type { Export } from "../features/storage/export-file.ts";
import {
  findStorageOptions,
  formatSavedAnswers,
  getPlannerActivities,
  getStorages,
  listStorages,
  mergeAnswers,
  searchItems,
  summarizeAccount,
  summarizeProfile,
} from "./queries.ts";
import type { AccountSnapshot } from "./source.ts";

function buildSnapshot(containers: Export["containers"]): AccountSnapshot {
  return {
    meta: {
      source: "dwms",
      character: "Iron Al",
      ultimate: true,
      seen: "2026-12-15T18:00:00.000Z",
      fileModifiedAt: "2026-12-15T18:01:00.000Z",
      otherSources: [],
    },
    export: {
      version: 1,
      character: "Iron Al",
      containers,
    },
    availableCharacters: [
      {
        character: "Iron Al",
        sources: [
          {
            source: "dwms",
            seen: "2026-12-15T18:00:00.000Z",
            fileModifiedAt: "2026-12-15T18:01:00.000Z",
          },
        ],
      },
    ],
  };
}

const sampleSnapshot = buildSnapshot([
  {
    category: "carryable",
    name: "Inventory",
    observed: true,
    updatedAt: "2026-12-15T18:00:00.000Z",
    items: [
      { id: 385, name: "Shark", noted: false, quantity: 3 },
      { id: 386, name: "Shark", noted: true, quantity: 40 },
      { id: 995, name: "Coins", noted: false, quantity: 250_000 },
      { id: 13639, name: "Seed box", noted: false, quantity: 1 },
      { id: 5295, name: "Ranarr seed", noted: false, quantity: 5 },
    ],
  },
  {
    category: "carryable",
    name: "Looting Bag",
    observed: true,
    updatedAt: "2026-12-14T09:00:00.000Z",
    items: [
      { id: 386, name: "Shark", noted: true, quantity: 100 },
      { id: 4151, name: "Abyssal whip", noted: false, quantity: 1 },
    ],
  },
  {
    category: "carryable",
    name: "Herb Sack",
    observed: true,
    updatedAt: "2026-12-15T17:00:00.000Z",
    items: [],
  },
  {
    category: "carryable",
    name: "Seed Box",
    observed: false,
    items: [],
  },
  {
    category: "stash",
    name: "STASH #28958",
    observed: true,
    updatedAt: "2026-12-10T08:00:00.000Z",
    items: [{ id: 1205, name: "Bronze dagger", noted: false, quantity: 1 }],
  },
  {
    category: "death",
    name: "Deathbank (Hespori)",
    observed: true,
    updatedAt: "2026-12-15T12:00:00.000Z",
    deathbank: { type: "Hespori", locked: false },
    items: [{ id: 4718, name: "Dharok's greataxe", noted: false, quantity: 1 }],
  },
  {
    category: "death",
    name: "Deathpile (3089, 3468)",
    observed: true,
    deathpile: { minutesLeft: 38 },
    items: [{ id: 554, name: "Fire rune", noted: false, quantity: 500 }],
  },
  {
    category: "minigames",
    name: "Slayer",
    observed: true,
    items: [{ id: 0, name: "Slayer reward points", noted: false, quantity: 420 }],
  },
]);

test("summarizeAccount reports freshness bounds, unknown counts, and active death storage", () => {
  const result = summarizeAccount(sampleSnapshot);
  assert.equal(result.state, "observed");
  assert.equal(result.summary.totalLocations, 8);
  assert.equal(result.summary.observedLocations, 7);
  assert.equal(result.summary.unobservedLocations, 1);
  assert.equal(result.summary.nonEmptyObservedLocations, 6);
  assert.equal(result.summary.oldestObservedAt, "2026-12-10T08:00:00.000Z");
  assert.equal(result.summary.newestObservedAt, "2026-12-15T18:00:00.000Z");
  assert.deepEqual(result.summary.deathbanks, [
    {
      name: "Deathbank (Hespori)",
      type: "Hespori",
      locked: false,
      itemCount: 1,
      seen: "2026-12-15T12:00:00.000Z",
    },
  ]);
  assert.deepEqual(result.summary.deathpiles, [
    {
      name: "Deathpile (3089, 3468)",
      minutesLeft: 38,
      itemCount: 1,
    },
  ]);
});

test("listStorages distinguishes known: false from observed empty storage", () => {
  const all = listStorages(sampleSnapshot);
  const herbSack = all.storages.find((s) => s.name === "Herb Sack");
  const seedBox = all.storages.find((s) => s.name === "Seed Box");
  assert.deepEqual(herbSack, {
    name: "Herb Sack",
    category: "carryable",
    known: true,
    seen: "2026-12-15T17:00:00.000Z",
    itemCount: 0,
    totalQuantity: 0,
  });
  assert.deepEqual(seedBox, {
    name: "Seed Box",
    category: "carryable",
    known: false,
  });

  const nonEmpty = listStorages(sampleSnapshot, {
    categories: ["carryable"],
    nonEmptyOnly: true,
  });
  assert.deepEqual(
    nonEmpty.storages.map((s) => s.name),
    ["Inventory", "Looting Bag"],
  );
});

test("getStorages batch-fetches locations, resolves STASH labels, and reports missing names", () => {
  const result = getStorages(sampleSnapshot, {
    locations: [
      "inventory",
      "Seed Box",
      "STASH #28958",
      "Slayer",
      "Nonexistent Vault",
    ],
  });
  assert.deepEqual(result.notFound, ["Nonexistent Vault"]);
  assert.deepEqual(
    result.storages.map((s) => [s.name, s.known]),
    [
      ["Inventory", true],
      ["Seed Box", false],
      ["Easy · Lumbridge Swamp shed", true],
      ["Slayer", true],
    ],
  );
  assert.deepEqual(
    result.storages[0].items.slice(0, 2).map((i) => [i.id, i.name, i.noted, i.quantity]),
    [
      [385, "Shark", false, 3],
      [386, "Shark (noted)", true, 40],
    ],
  );
  // Points counter has no item ID.
  assert.deepEqual(result.storages[3].items, [
    { name: "Slayer reward points", noted: false, quantity: 420 },
  ]);
});

test("searchItems aggregates quantities across locations and lists unobserved storages in scope", () => {
  const result = searchItems(sampleSnapshot, {
    queries: ["Shark", 385, "Abyssal whip", "Ranarr seed"],
  });

  assert.deepEqual(result.unobservedLocations, ["Seed Box"]);

  // "Shark" matches unnoted Shark (3) + noted Shark (40 + 100 = 140)
  const sharkByName = result.results[0];
  assert.equal(sharkByName.totalQuantity, 143);
  assert.deepEqual(
    sharkByName.matches.map((m) => [m.name, m.totalQuantity]),
    [
      ["Shark (noted)", 140],
      ["Shark", 3],
    ],
  );
  assert.deepEqual(
    sharkByName.matches[0].locations.map((l) => [l.name, l.quantity]),
    [
      ["Inventory", 40],
      ["Looting Bag", 100],
    ],
  );

  // Numeric base ID 385 also matches noted Shark when includeNoted is true.
  assert.equal(result.results[1].totalQuantity, 143);

  // Unnoted-only exact search excludes noted Shark.
  const unnotedOnly = searchItems(sampleSnapshot, {
    queries: ["Shark"],
    match: "exact",
    includeNoted: false,
  });
  assert.equal(unnotedOnly.results[0].totalQuantity, 3);
  assert.equal(unnotedOnly.results[0].matches.length, 1);

  // Scoped search outside carryable has no unobserved locations.
  const deathOnly = searchItems(sampleSnapshot, {
    queries: ["greataxe"],
    categories: ["death"],
  });
  assert.deepEqual(deathOnly.unobservedLocations, []);
  assert.equal(deathOnly.results[0].totalQuantity, 1);
});

test("findStorageOptions surfaces looting bag, repair form, STASH, carried container, and cargo rules", () => {
  const result = findStorageOptions(sampleSnapshot, {
    items: [
      "Ranarr seed",
      "Dharok's greataxe 75",
      "Bronze dagger",
      "Seed box",
      "Shark",
      "Not a real item",
    ],
  });

  const [seed, axe75, dagger, seedBox, shark, missing] = result.results;
  assert.equal(seed.found, true);
  assert.ok(seed.eligibleStorages.carriedContainers.includes("Seed Box"));
  assert.equal(seed.lootingBag.allowed, true);

  assert.equal(axe75.found, true);
  assert.equal(axe75.lootingBag.allowed, false);
  assert.equal(axe75.lootingBag.tradeableForm?.name, "Dharok's greataxe");
  assert.equal(axe75.lootingBag.tradeableForm?.coins, 100_000);

  assert.equal(dagger.found, true);
  assert.ok(
    dagger.eligibleStorages.stashes.some(
      (s) => s.location === "Easy · Lumbridge Swamp shed" && s.occupied,
    ),
  );

  assert.equal(seedBox.found, true);
  assert.deepEqual(seedBox.ghostStorage, {
    container: "Seed Box",
    works: "yes",
  });

  assert.equal(shark.found, true);
  assert.equal(shark.eligibleStorages.cargoHold.allowed, true);
  assert.equal(shark.eligibleStorages.cargoHold.lostWithBoat, true);

  assert.equal(missing.found, false);
});

test("summarizeProfile and getPlannerActivities return structured compact data", () => {
  const unavailable = summarizeProfile({
    status: "not-found",
    checked: false,
    message: 'No RuneProfile page was found for "Iron Al".',
  });
  assert.equal(unavailable.checked, false);
  assert.equal(unavailable.status, "not-found");

  const activities = getPlannerActivities("Tormented Demons");
  assert.equal(activities.activities.length, 1);
  assert.equal(activities.activities[0].name, "Tormented Demons");
  assert.equal(activities.activities[0].unsafe, true);
  assert.ok(activities.activities[0].advice.length > 0);
  assert.ok(activities.activities[0].ask.length > 0);
});

test("mergeAnswers merges saved answers with per-call overrides without mutation", () => {
  const saved = {
    unsafeDeathpiles: false,
    deathpileHours: 2,
    hoursADay: 3,
    activities: {
      "Tormented Demons": {
        killsAnHour: 45,
        damagePrayer: "always" as const,
      },
    },
    items: {
      "4151": { plan: "keep" as const, why: "Best melee" },
      "385": { plan: "discard" as const },
    },
  };
  const overrides = {
    unsafeDeathpiles: true,
    activities: {
      "Tormented Demons": { killsAnHour: 50 },
    },
    items: {
      "385": { plan: "keep" as const },
    },
  };

  const merged = mergeAnswers(saved, overrides);
  assert.deepEqual(merged, {
    unsafeDeathpiles: true,
    deathpileHours: 2,
    hoursADay: 3,
    activities: {
      "Tormented Demons": {
        killsAnHour: 50,
        damagePrayer: "always",
      },
    },
    items: {
      "4151": { plan: "keep", why: "Best melee" },
      "385": { plan: "keep" },
    },
  });
  // Originals untouched
  assert.equal(saved.unsafeDeathpiles, false);
  assert.equal(saved.activities["Tormented Demons"].killsAnHour, 45);
});

test("formatSavedAnswers resolves item IDs to readable names", () => {
  const formatted = formatSavedAnswers({
    status: "loaded",
    loaded: true,
    character: "Iron Al",
    fetchedAt: "2026-12-30T10:00:00.000Z",
    answers: {
      activities: {
        "Tormented Demons": {
          killsAnHour: 48,
          worn: [4151],
          bring: [{ id: 385, quantity: 4 }],
        },
      },
      items: {
        "4151": { plan: "keep", why: "Main weapon" },
        "385": { plan: "use" },
      },
    },
  });
  assert.equal(formatted.loaded, true);
  assert.deepEqual(formatted.items, [
    { id: 4151, name: "Abyssal whip", plan: "keep", why: "Main weapon" },
    { id: 385, name: "Shark", plan: "use" },
  ]);
  assert.deepEqual(formatted.activities["Tormented Demons"], {
    killsAnHour: 48,
    worn: [{ id: 4151, name: "Abyssal whip" }],
    bring: [{ id: 385, name: "Shark", quantity: 4 }],
  });
});
