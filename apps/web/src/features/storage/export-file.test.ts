import assert from "node:assert/strict";
import { test } from "node:test";
import { parseExport } from "./export-file.ts";

const boat = {
  slot: 1,
  name: "The Salty Gull",
  type: "Sloop",
  capsized: false,
  hp: 90,
  maxHp: 100,
  facilities: [{ slot: 2, name: "Salvaging hook" }],
};
const item = { id: 995, name: "Coins", noted: false, quantity: 5 };
const container = {
  category: "sailing",
  name: "The Salty Gull",
  observed: true,
  updatedAt: "2026-12-02T11:46:28Z",
  items: [item],
  boat,
};
const file = { version: 1, character: "Zezima", containers: [container] };
const read = (change: object) =>
  parseExport(JSON.stringify({ ...file, ...change }));
const readContainer = (change: object) =>
  read({ containers: [{ ...container, ...change }] });

test("reads what the plugin saves", () => {
  const { character, rows, boats } = read({ mode: "Deadman" });
  assert.equal(character, "Zezima (Deadman)");
  assert.equal(rows[0].storage, "Sailing Boat 1 · The Salty Gull");
  assert.equal(rows[0].updated, "2026-12-02 11:46 UTC");
  assert.deepEqual(boats[0].facilities, boat.facilities);
});

test("reads what only some exports have", () => {
  // CSVs do not say whose they are, and counters have no item.
  assert.equal(read({ character: undefined }).character, undefined);
  const points = { ...item, id: 0, name: "Slayer points" };
  assert.equal(readContainer({ items: [points] }).rows[0].item_id, "");
  // Nothing in it was seen yet.
  const unseen = { observed: false, updatedAt: undefined, items: [] };
  assert.equal(readContainer(unseen).storages[0].updated, "");
  // A later version of the plugin may add more.
  assert.equal(read({ added: { later: true } }).rows.length, 1);
});

test("refuses anything that a page could not show", () => {
  for (const change of [
    { version: 2 },
    { character: { a: 1 } },
    { mode: 5 },
    { containers: {} },
  ])
    assert.throws(() => read(change), JSON.stringify(change));
  for (const change of [
    { category: "" },
    { observed: "no" },
    { updatedAt: 5 },
    { items: [{ ...item, id: ["995"] }] },
    { items: [{ ...item, name: "" }] },
    { items: [{ ...item, quantity: 1.5 }] },
    { items: [{ ...item, tab: "3" }] },
    { items: [{ ...item, potion: "x" }] },
    { boat: "x" },
    // The Ships page lists them.
    { boat: { ...boat, facilities: undefined } },
    { boat: { ...boat, name: {} } },
    { boat: { ...boat, hp: "90" } },
  ])
    assert.throws(() => readContainer(change), JSON.stringify(change));
  for (const text of ["null", "[]", "{", ""])
    assert.throws(() => parseExport(text), text);
});
