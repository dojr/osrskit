import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "../storage/data.ts";
import {
  addSeen,
  chosenDays,
  compareDays,
  exportTime,
  replaces,
  sumDay,
  takePlaces,
  totalChange,
  type Changes,
  type Place,
  type Seen,
} from "./history.ts";
import { localDay } from "../../shared/time.ts";

const prices: Record<string, number> = { Coins: 1, Whip: 2_000_000, Bones: 50 };
const ids: Record<string, number> = {
  Coins: 995,
  Token: 13204,
  Whip: 4151,
  Bones: 526,
};
/** A storage with items by name, at the usual prices. */
const place = (name: string, items: Record<string, number> = {}): Place => [
  name === "Bank" ? "bank" : "world",
  name,
  Object.entries(items).map(([item, quantity]) => [
    ids[item] ?? 0,
    item,
    quantity,
    prices[item],
  ]),
];
/** Only what a test is about. */
const brief = (changes: Changes) => ({
  ...Object.fromEntries(
    (["gained", "lost", "moved"] as const).map((kind) => [
      kind,
      changes[kind].map(({ name, quantity, from, to }) => [
        name,
        quantity,
        [...from, "->", ...to].join(" "),
      ]),
    ]),
  ),
  appeared: changes.appeared.map(({ name, items, value }) => [
    name,
    items,
    value,
  ]),
  vanished: changes.vanished.map(({ name, items, value }) => [
    name,
    items,
    value,
  ]),
});
const none = { gained: [], lost: [], moved: [], appeared: [], vanished: [] };

test("a day is the player's own, by when the export is from", () => {
  const late = new Date(2026, 11, 24, 23, 50);
  const text = JSON.stringify({ updatedAt: late.toISOString() });
  // Copied to a phone the next morning.
  const time = exportTime(text, late.getTime() + 9 * 3_600_000);
  assert.equal(localDay(time), "2026-12-24");
  assert.equal(exportTime("{}", 5), 5);
  assert.equal(exportTime('{"updatedAt":"soon"}', 5), 5);
});

test("the last export of a day is kept, with the first prices for it", () => {
  assert.equal(replaces({ time: 2 }, { time: 1, priced: 1 }), true);
  assert.equal(replaces({ time: 1, priced: 5 }, { time: 2 }), false);
  // The same export again.
  assert.equal(replaces({ time: 1, priced: 5 }, { time: 1 }), true);
  assert.equal(replaces({ time: 1 }, { time: 1, priced: 5 }), false);
  assert.equal(replaces({ time: 1, priced: 9 }, { time: 1, priced: 5 }), false);
  assert.equal(replaces({ time: 1 }, { time: 1 }), false);
});

test("a day has every storage that was looked into, and no copies", () => {
  const row = (storage: string, more?: Partial<Item>): Item => ({
    category: "bank",
    storage,
    item_id: "995",
    item_name: "Coins",
    noted: "False",
    quantity: 10,
    updated: "",
    price: 1,
    ...more,
  });
  const info = (name: string, observed: boolean) => ({
    category: "bank",
    name,
    observed,
  });
  assert.deepEqual(
    takePlaces({
      storages: [info("Bank", true), info("Shed", true), info("Vault", false)],
      rows: [
        row("Bank"),
        row("Bank Coins", { copy: true }),
        row("Shed", { item_id: "", item_name: "Points", price: undefined }),
      ],
    }),
    [
      ["bank", "Bank", [[995, "Coins", 10, 1]]],
      ["bank", "Shed", [[0, "Points", 10]]],
    ],
  );
});

test("counts platinum tokens as the coins they are worth", () => {
  const places = [place("Bank", { Coins: 5, Token: 2 })];
  const day = { character: "Iron Al", day: "2026-12-24", time: 1, places };
  assert.equal(sumDay(day).coins, 2005);
});

test("a day without prices has no total", () => {
  const places = [
    place("Bank", { Whip: 2, Coins: 5 }),
    place("Death's Coffer", { Coins: 900 }),
  ];
  const day = { character: "Iron Al", day: "2026-12-24", time: 1, places };
  assert.equal(sumDay(day).value, undefined);
  assert.equal(sumDay(day).coins, 5);
  assert.deepEqual(sumDay({ ...day, priced: 3 }), {
    character: "Iron Al",
    day: "2026-12-24",
    time: 1,
    priced: 3,
    value: 4_000_005,
    coins: 5,
    recorded: 2,
  });
});

test("compares with a week before, or the closest day to it", () => {
  const days = ["2026-11-30", "2026-12-10", "2026-12-20", "2026-12-24"].map(
    (day) => ({ day }),
  );
  assert.deepEqual(chosenDays(days), [1, 3]);
  assert.deepEqual(chosenDays(days.slice(2)), [0, 1]);
  assert.deepEqual(chosenDays(days, "2026-11-30", "2026-12-20"), [0, 2]);
  // Not in order, or not a day that was saved.
  assert.deepEqual(chosenDays(days, "2026-12-24", "2026-12-20"), [1, 2]);
  assert.deepEqual(chosenDays(days, "2020-01-01", "x"), [1, 3]);
  assert.deepEqual(chosenDays(days, undefined, "2026-11-30"), [1, 3]);
});

test("tells gains, losses and moves apart", () => {
  const changes = compareDays(
    [place("Bank", { Whip: 1, Bones: 100, Coins: 9 }), place("Shed")],
    [place("Bank", { Bones: 30, Coins: 20 }), place("Shed", { Bones: 50 })],
  );
  assert.deepEqual(brief(changes), {
    ...none,
    gained: [["Coins", 11, "-> Bank"]],
    lost: [
      ["Whip", 1, "Bank ->"],
      ["Bones", 20, "Bank ->"],
    ],
    moved: [["Bones", 50, "Bank -> Shed"]],
  });
  assert.equal(totalChange(changes.lost), 2_001_000);
});

test("nothing changed between equal days", () => {
  const day = [place("Bank", { Whip: 1 }), place("Shed")];
  assert.deepEqual(brief(compareDays(day, day)), none);
});

test("a storage seen for the first time is not a gain", () => {
  assert.deepEqual(
    brief(
      compareDays(
        [place("Shed", { Bones: 5 })],
        [place("Shed", { Bones: 5 }), place("Bank", { Whip: 3, Coins: 7 })],
      ),
    ),
    { ...none, appeared: [["Bank", 2, 6_000_007]] },
  );
});

test("items moved to a new storage are not in what it adds", () => {
  assert.deepEqual(
    brief(
      compareDays(
        [place("Bank", { Whip: 1 })],
        [place("Bank"), place("Shed", { Whip: 1, Bones: 2 })],
      ),
    ),
    {
      ...none,
      moved: [["Whip", 1, "Bank -> Shed"]],
      appeared: [["Shed", 1, 100]],
    },
  );
});

test("a storage that another plugin leaves out is not a loss", () => {
  assert.deepEqual(
    brief(
      compareDays(
        [
          place("Bank", { Coins: 1 }),
          place("Shed", { Whip: 1 }),
          place("Inventory", { Bones: 10 }),
        ],
        // Put in the bank, which leaves the inventory out as it is empty.
        [place("Bank", { Coins: 1, Bones: 10 })],
      ),
    ),
    {
      ...none,
      moved: [["Bones", 10, "Inventory -> Bank"]],
      vanished: [["Shed", 1, 2_000_000]],
    },
  );
});

test("both days' own storages explain a move first", () => {
  assert.deepEqual(
    brief(
      compareDays(
        [place("Bank", { Bones: 10 }), place("Shed")],
        [
          place("Bank"),
          place("Attic", { Bones: 10 }),
          place("Shed", { Bones: 10 }),
        ],
      ),
    ),
    {
      ...none,
      moved: [["Bones", 10, "Bank -> Shed"]],
      appeared: [["Attic", 1, 500]],
    },
  );
});

test("a renamed boat is the same one, and notes are the same item", () => {
  const boat = (name: string, id: number): Place => [
    "sailing",
    name,
    [[id, "Plank", 4]],
  ];
  assert.deepEqual(
    brief(
      compareDays(
        [boat("Sailing Boat 1", 960)],
        [boat("Sailing Boat 1 · Pearl", 961)],
      ),
    ),
    none,
  );
});

test("coins put in Death's Coffer are gone", () => {
  assert.deepEqual(
    brief(
      compareDays(
        [place("Bank", { Coins: 50 }), place("Death's Coffer")],
        [place("Bank"), place("Death's Coffer", { Coins: 50 })],
      ),
    ),
    { ...none, lost: [["Coins", 50, "Bank ->"]] },
  );
});

test("finds the last day with an item, and where it all was", () => {
  const seen = new Map<string, Seen>();
  addSeen(seen, "2026-12-24", [place("Bank", { Bones: 1, Coins: 0 })]);
  addSeen(seen, "2026-12-20", [
    place("Bank", { Whip: 1, Bones: 8 }),
    place("Shed", { Whip: 2 }),
  ]);
  addSeen(seen, "2026-12-10", [place("Shed", { Whip: 9, Coins: 3 })]);
  assert.deepEqual(
    [...seen.values()].map(({ name, day, quantity, places }) => [
      name,
      day,
      quantity,
      places.map(({ name, quantity }) => name + " " + quantity).join(", "),
    ]),
    [
      ["Bones", "2026-12-24", 1, "Bank 1"],
      ["Whip", "2026-12-20", 3, "Bank 1, Shed 2"],
      ["Coins", "2026-12-10", 3, "Shed 3"],
    ],
  );
});
