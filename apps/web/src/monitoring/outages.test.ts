import assert from "node:assert/strict";
import { test } from "node:test";
import { limitReached, Outages } from "./outages.ts";

const minute = 60_000;

/** Several copies of the site, and the clock they go by. */
function site() {
  const state = { now: Date.UTC(2026, 11, 28, 12) };
  const marks = new Map<string, number>();
  const copy = () =>
    new Outages(
      async (key, seconds) => {
        const told = (marks.get(key) ?? 0) > state.now;
        marks.set(key, state.now + seconds * 1000);
        return told;
      },
      () => state.now,
    );
  return { state, copy };
}

test("which limit was reached is told by the cause and not by the query", () => {
  const failed = (message: string) =>
    Error('Failed query: update "storage" set daily row write', {
      cause: Error(message),
    });
  assert.equal(
    limitReached(failed("D1_ERROR: exceeded daily row read limit")),
    "d1-reads",
  );
  assert.equal(
    limitReached(failed("D1_ERROR: exceeded daily row write limit")),
    "d1-writes",
  );
  assert.equal(
    limitReached(failed("D1_ERROR: exceeded maximum DB size")),
    "d1-storage",
  );
});

test("a daily limit is reported once a day, by one copy", async () => {
  const { state, copy } = site();
  const [one, two] = [copy(), copy()];
  assert.equal(await one.failed("d1-reads"), true);
  assert.equal(await one.failed("d1-reads"), false);
  assert.equal(await two.failed("d1-reads"), false);
  assert.equal(await two.failed("d1-writes"), true, "another limit");

  state.now = Date.UTC(2026, 11, 28, 23, 59);
  assert.equal(await one.failed("d1-reads"), false);
  assert.equal(await copy().failed("d1-reads"), false, "a new copy");
  state.now = Date.UTC(2026, 11, 29, 0, 1);
  assert.equal(await one.failed("d1-reads"), false, "still the day before");
  state.now = Date.UTC(2026, 11, 29, 0, 5);
  assert.equal(await two.failed("d1-reads"), true, "the next day");
  assert.equal(await one.failed("d1-reads"), false);
});

test("something else is reported once until it is fine for an hour", async () => {
  const { state, copy } = site();
  const one = copy();
  assert.equal(await one.failed("discord-503"), true);
  // However often it works in between.
  for (let i = 0; i < 300; i++) {
    state.now += minute;
    assert.equal(await one.failed("discord-503"), false);
  }
  assert.equal(await copy().failed("discord-503"), false, "a new copy");
  assert.equal(await copy().failed("discord-401"), true, "another problem");

  state.now += 61 * minute;
  // Nobody who knew of the last one has to be there for this.
  assert.equal(await copy().failed("discord-503"), true);
});

test("failures at the same time are one report", async () => {
  const { copy } = site();
  const one = copy();
  const news = await Promise.all([
    one.failed("d1-storage"),
    one.failed("d1-storage"),
    one.failed("d1-storage"),
  ]);
  assert.deepEqual(news, [true, false, false]);
});

test("it is still reported once when copies cannot tell each other", async () => {
  const state = { now: 0 };
  const alone = new Outages(
    () => Promise.reject(Error("no cache")),
    () => state.now,
  );
  assert.equal(await alone.failed("d1-storage"), true);
  state.now += 30 * minute;
  assert.equal(await alone.failed("d1-storage"), false);
});
