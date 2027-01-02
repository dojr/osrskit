import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  chanceUpTo,
  driestStreak,
  expectedText,
  luckOf,
  luckScore,
  luckText,
  ratesOf,
  rateText,
  sourceLuck,
  whyUnfair,
  type DropRates,
  type Rate,
} from "./loot-luck.ts";

const near = (actual: number, expected: number) =>
  assert.ok(
    Math.abs(actual - expected) <= expected * 1e-9,
    actual + " is not " + expected,
  );

test("matches known binomial chances", () => {
  assert.equal(chanceUpTo(-1, 10, 0.5), 0);
  assert.equal(chanceUpTo(10, 10, 0.5), 1);
  near(chanceUpTo(2, 10, 0.5), 56 / 1024);
  // Worked out with 60 digits.
  near(chanceUpTo(0, 512, 1 / 512), 0.3675198912545356);
  near(chanceUpTo(0, 3000, 1 / 512), 0.002836726571046952);
  near(chanceUpTo(7, 1024, 1 / 512), 0.9989199964555661);
  near(chanceUpTo(12, 20_000, 1 / 1001), 0.039294743291288986);
});

test("stays exact where the first terms are too small to write", () => {
  near(chanceUpTo(39_500, 1_000_000, 1 / 25), 0.005334963787061438);
  near(chanceUpTo(40_000, 1_000_000, 1 / 25), 0.5013300803671716);
  assert.ok(chanceUpTo(0, 2_000_000, 1 / 512) < 1e-300);
});

const fang: Rate = {
  name: "Tanzanite fang",
  ids: [1, 2],
  oneIn: 1024,
  rolls: 2,
};
const visage: Rate = { name: "Visage", ids: [3], oneIn: 100 };

test("counts every roll of a kill", () => {
  const luck = luckOf(fang, 1024, 0);
  assert.equal(luck.expected, 2);
  near(luck.more, 1 - Math.pow(1023 / 1024, 2048));
  assert.equal(luck.fewer, 0);
  assert.equal(rateText(fang), "1/512");
  assert.equal(rateText({ ...visage, oneIn: 66.667 }), "1/66.7");
});

test("says how lucky that is, without claiming too much", () => {
  const text = (kills: number, got: number) =>
    luckText(luckOf(visage, kills, got)).text;
  assert.equal(text(10, 0), "Too early to tell");
  assert.equal(text(200, 0), "Drier than 86% of players");
  assert.equal(text(200, 2), "About average");
  assert.equal(text(200, 6), "Luckier than 98% of players");
  assert.equal(text(500, 0), "Drier than 99.3% of players");
  assert.equal(text(5000, 0), "Drier than over 99.9% of players");
  assert.equal(text(10, 1), "Luckier than 90% of players");
  const scores = [0, 2, 6].map((got) => luckScore(luckOf(visage, 200, got)));
  assert.deepEqual(
    scores,
    scores.toSorted((a, b) => a - b),
  );
  // In the order of what they say, though fewer players got none than 20.
  const [many, one] = [luckOf(visage, 2730, 21), luckOf(visage, 350, 1)];
  assert.ok(many.more > one.more && many.fewer > one.fewer);
  assert.ok(luckScore(many) < luckScore(one));
  assert.equal(expectedText(0.0312), "0.03");
  assert.equal(expectedText(1234.5), "1,235");
});

test("takes the kills and drops from the same plugin", () => {
  const totals = (kills: number, items: [number, number][]) => ({
    kills,
    first: 1,
    last: 2,
    items,
  });
  const source = {
    key: "",
    character: "",
    type: "NPC" as const,
    name: "Zulrah",
    log: { ...totals(100, [[1, 5]]), days: [] },
    tracker: [
      totals(300, [
        [1, 1],
        [2, 1],
      ]),
    ],
  };
  const [luck] = sourceLuck(source, [fang]);
  // Its two IDs are the same item.
  assert.equal(luck.got, 2);
  near(luck.expected, 600 / 1024);
  assert.equal(sourceLuck({ ...source, tracker: [] }, [fang])[0].got, 5);
  assert.deepEqual(
    sourceLuck({ ...source, log: undefined, tracker: [] }, []),
    [],
  );
});

test("finds the driest streak by what it should have given", () => {
  const kill = (time: number, id: number) =>
    String(time).padStart(10, "0") + ";0;9:1," + id + ":1";
  const kills = Array.from({ length: 300 }, (_, i) =>
    kill(i + 1, i === 50 ? 3 : 8),
  );
  // 249 kills without a 1/100 visage, against 300 without a 1/512 fang.
  assert.deepEqual(driestStreak(kills, [fang, visage]), {
    rate: visage,
    kills: 249,
    expected: 2.49,
    from: 52,
    to: 300,
  });
  assert.equal(driestStreak([kill(1, 3)], [visage]), undefined);
  assert.equal(driestStreak([], [visage]), undefined);
});

const rates: DropRates = JSON.parse(
  readFileSync(new URL("./drop-rates.json", import.meta.url), "utf8"),
);
test("has usable rates, and none for sources without fixed ones", () => {
  for (const [name, drops] of Object.entries(rates)) {
    assert.equal(name, name.toLowerCase());
    assert.equal(whyUnfair(name), undefined, name);
    for (const { oneIn, ids } of drops)
      assert.ok(oneIn > 1 && ids.length, name);
  }
  const zulrah = ratesOf(rates, { type: "NPC", name: "Zulrah" });
  assert.equal(rateText(zulrah![0]), "1/512");
  assert.equal(ratesOf(rates, { type: "PLAYER", name: "Zulrah" }), undefined);
  assert.equal(ratesOf(rates, { type: "NPC", name: "toString" }), undefined);
  assert.match(whyUnfair("Barrows")!, /brothers/);
  assert.match(whyUnfair("Clue Scroll (Hard)")!, /rewards/);
});
