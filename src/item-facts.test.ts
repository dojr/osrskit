import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { itemBook } from "./item-facts.ts";

const items = itemBook(
  JSON.parse(readFileSync(new URL("item-facts.json", import.meta.url), "utf8")),
);

test("knows what can be traded, stacked and worn", () => {
  assert.deepEqual(items.get(4151), {
    id: 4151,
    name: "Abyssal whip",
    noted: false,
    tradeable: true,
    stackable: false,
    slot: "weapon",
    twoHanded: false,
    needs: [{ skill: "Attack", level: 70 }],
  });
  assert.equal(items.get(6570)?.tradeable, false);
  assert.equal(items.get(995)?.stackable, true);
  const axe = items.find("Dharok's greataxe")!;
  assert.equal(axe.twoHanded, true);
  assert.deepEqual(axe.needs, [
    { skill: "Attack", level: 70 },
    { skill: "Strength", level: 70 },
  ]);
});

test("finds the item of a note", () => {
  const note = items.get(4152)!;
  assert.deepEqual(
    [note.id, note.name, note.noted, note.stackable, note.tradeable],
    [4151, "Abyssal whip", true, true, true],
  );
});

test("does not make up items", () => {
  assert.equal(items.get(-1), undefined);
  assert.equal(items.find("Sword of a thousand tests"), undefined);
});
