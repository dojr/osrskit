import assert from "node:assert/strict";
import { test } from "node:test";
import { grinds, killsFor } from "./grinds.ts";
import { items } from "@osrskit/game-data/items";

test("only names things that exist, with numbers that can be right", () => {
  for (const [name, grind] of Object.entries(grinds)) {
    assert.equal(grind.activity.name, name);
    const named = [
      ...grind.travel.flatMap(({ brings }) => brings),
      ...grind.spells.flatMap(({ runes }) => Object.keys(runes)),
      ...grind.setups.flatMap(({ gear }) => gear),
    ];
    for (const item of named) assert.ok(items.find(item), item);
    for (const { gear } of grind.setups)
      for (const item of gear) assert.ok(items.find(item)!.slot, item);
    for (const level of [
      ...Object.values(grind.recommended),
      ...grind.spells.map(({ level }) => level),
    ])
      assert.ok(level >= 1 && level <= 99);
    for (const source of grind.sources)
      assert.match(source, /^https:\/\/oldschool\.runescape\.wiki\/w\//);
  }
});

test("knows what a hunt drops and how fast it goes", () => {
  for (const grind of Object.values(grinds)) {
    if (grind.counts !== "kills") continue;
    for (const { item, chance, makes } of grind.wants) {
      for (const name of [item, ...makes]) assert.ok(items.find(name), name);
      assert.ok(chance > 0 && chance <= 1);
    }
    const { always, partly } = grind.prayerShare;
    assert.ok(partly >= 0 && partly <= always && always <= 1);
    const { amount, extended } = grind.task ?? {};
    if (amount && extended)
      assert.ok(amount[0] <= amount[1] && amount[1] <= extended[1]);
  }
});

test("knows how fast training goes, from low to high", () => {
  for (const grind of Object.values(grinds)) {
    if (grind.counts !== "xp") continue;
    const { rates, slots } = grind;
    assert.ok(rates.length);
    for (const [index, [level, xpAnHour]] of rates.entries()) {
      assert.ok(level >= 1 && level <= 99 && xpAnHour > 0);
      if (index) assert.ok(level > rates[index - 1][0]);
    }
    assert.ok(slots > 0 && slots < 28);
  }
});

test("keeps advice short enough to read it all", () => {
  for (const { advice } of Object.values(grinds)) {
    for (const line of advice) assert.ok(line.length <= 330, line);
    assert.ok(advice.length <= 15);
  }
});

test("works out how many kills it can take", () => {
  assert.equal(killsFor(1 / 2, 0.75), 2);
  assert.equal(killsFor(1 / 500, 0.9), 1151);
});
