import assert from "node:assert/strict";
import { test } from "node:test";
import { balances, deathsCoffer, faceValue } from "./log-sort.ts";

test("combine currency by location and skip restricted, duplicate and unrelated items", () => {
  const jar = { category: "coins", storage: "House Tip Jar" };
  const box = { category: "world", storage: "Grand Exchange Collection Box" };
  const death = { category: "death", storage: "Hespori" };
  const token = {
    ...jar,
    item_id: "13204",
    quantity: 2,
    item_name: "Platinum token",
    noted: "",
    updated: "",
  };
  const coins = {
    ...token,
    ...box,
    item_id: "995",
    item_name: "Coins",
    quantity: 75,
  };
  assert.deepEqual(
    balances([token, coins]).map((row) => row.gp),
    [2000, 75],
  );
  assert.deepEqual(
    balances([
      token,
      coins,
      { ...coins, ...jar },
      { ...token, ...death },
      { ...coins, copy: true },
      { ...coins, ...jar, storage: deathsCoffer },
      { ...coins, storage: "Bank" },
      { ...coins, item_id: "4151" },
    ]),
    [
      { ...jar, gp: 2075 },
      { ...box, gp: 75 },
      { ...death, gp: 2000 },
    ],
  );
  assert.equal(faceValue("4151"), undefined);
});
