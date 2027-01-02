import assert from "node:assert/strict";
import test from "node:test";
import { tax } from "./ge-tax.ts";

test("takes 2% rounded down, capped at 5M, and nothing on exempt items", () => {
  assert.equal(tax(4151, 49), 0);
  assert.equal(tax(4151, 50), 1);
  assert.equal(tax(4151, 1_000_000), 20_000);
  assert.equal(tax(4151, 500_000_000), 5_000_000);
  assert.equal(tax(13190, 15_000_000), 0); // Old school bond
  assert.equal(tax(8013, 1_000), 0); // Teleport to house
});
