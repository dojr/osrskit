import assert from "node:assert/strict";
import { test } from "node:test";
import { daysUntil, scheduleFor } from "./schedule.ts";
import type { Use } from "./uses.ts";

const today = "2026-12-31";
const go = (more: Partial<Parameters<typeof scheduleFor>[0]> = {}) =>
  scheduleFor({
    uses: [],
    prepHours: 0,
    otherHours: 48,
    atLeast: false,
    today,
    ...more,
  });
const seeds = (patch: string, count: number, growMinutes: number): Use => ({
  id: "plant",
  name: "Plant",
  uses: 1,
  missing: [],
  experience: [],
  locked: [],
  runs: { patch, count, patches: 10, growMinutes },
});

test("counts today as the first day", () => {
  assert.deepEqual(go(), {
    hoursADay: 2,
    days: 24,
    done: "2027-01-23",
    atLeast: false,
  });
  assert.equal(go({ otherHours: 1 }).done, today);
  assert.equal(go({ otherHours: 2 }).done, today);
  assert.equal(go({ otherHours: 2.1 }).done, "2027-01-01");
  assert.equal(go({ hoursADay: 0.3, otherHours: 0.9 }).days, 3);
  assert.equal(daysUntil("2027-03-01", "2027-02-28"), 1);
});

test("says how far off the deadline it is, and what would make it", () => {
  const deadline = (day: string, more = {}) =>
    go({ deadline: day, ...more }).deadline;
  assert.deepEqual(deadline("2027-01-30"), { spare: 7 });
  assert.deepEqual(deadline("2027-01-23"), { spare: 0 });
  // 16 days for 48 hours.
  assert.deepEqual(deadline("2027-01-15"), { spare: -8, hoursADay: 3 });
  // Two days of 24 hours, and then not even that.
  assert.deepEqual(deadline("2027-01-01"), { spare: -22, hoursADay: 24 });
  assert.deepEqual(deadline(today), { spare: -23 });
  assert.deepEqual(deadline("2026-12-01"), { spare: -53 });
});

test("waits for seeds to grow", () => {
  // Two runs fit in 2 hours: one at the start, and one after 80 minutes.
  const herbs = { uses: [seeds("herb patch", 20, 80)], prepHours: 2.5 };
  const slow = go(herbs);
  assert.equal(slow.growing, 10);
  assert.equal(slow.days, 34);
  // More of the same kind have to wait, and another kind does not.
  assert.equal(
    go({ ...herbs, uses: [...herbs.uses, seeds("herb patch", 4, 80)] }).days,
    36,
  );
  assert.equal(
    go({ ...herbs, uses: [...herbs.uses, seeds("tree patch", 4, 480)] }).days,
    34,
  );
  // What grows for days can't be planted every day.
  assert.equal(go({ uses: [seeds("tree patch", 3, 2880)] }).growing, 6);
  // It is not what holds up prep that takes longer than that.
  const long = go({ ...herbs, prepHours: 30 });
  assert.equal(long.growing, undefined);
  assert.equal(long.days, 39);
});
