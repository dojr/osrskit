import assert from "node:assert/strict";
import { test } from "node:test";
import { limitReached, Outages } from "./outages.ts";

/** What several copies of the site share. */
function sharedMarkers() {
  const keys = new Set<string>();
  return {
    keys,
    claim: async (key: string) => !keys.has(key) && !!keys.add(key),
    release: async (key: string) => keys.delete(key),
  };
}

/** A D1 that fails while it is told to. */
function fakeDatabase() {
  const state = { broken: false };
  const answer = async () => {
    if (state.broken) throw Error("D1_ERROR: limit");
    return { results: [] };
  };
  const statement = (query: string) => ({
    query,
    bind: () => statement(query),
    run: answer,
    all: answer,
    raw: answer,
  });
  const database = {
    prepare: statement,
    batch: async (statements: unknown[]) =>
      Promise.all(statements.map(() => answer())),
  } as unknown as D1Database;
  return { state, database };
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

test("an outage is reported once, by one copy, until it is over", async () => {
  const shared = sharedMarkers();
  const [one, two] = [new Outages(shared), new Outages(shared)];
  assert.equal(await one.begin("d1-reads"), true);
  assert.equal(await one.begin("d1-reads"), false);
  assert.equal(await two.begin("d1-reads"), false);
  assert.equal(await two.begin("d1-writes"), true, "another outage");

  await two.end("d1-reads");
  assert.equal(await two.begin("d1-reads"), true, "failing again");
});

test("an outage is still reported when copies cannot share it", async () => {
  const outages = new Outages({
    claim: () => Promise.reject(Error("no cache")),
    release: async () => {},
  });
  assert.equal(await outages.begin("d1-reads"), true);
  assert.equal(await outages.begin("d1-reads"), false);
});

test("a query that works ends only the outage of its own kind", async () => {
  const { state, database } = fakeDatabase();
  const outages = new Outages(sharedMarkers());
  const over: string[] = [];
  const watch = () => outages.watch(database, (key) => over.push(key));
  assert.equal(watch(), database, "left alone while nothing is wrong");

  await outages.begin("d1-writes");
  await outages.begin("d1-storage");
  const watched = watch();
  await watched.prepare("select 1").bind(1).raw();
  assert.deepEqual(over, []);

  state.broken = true;
  await assert.rejects(watched.prepare("insert into a").bind().run());
  await assert.rejects(watched.batch([watched.prepare("update a")]));
  assert.deepEqual(over, []);

  state.broken = false;
  await watched.batch([watched.prepare("delete from a").bind(1)]);
  assert.deepEqual(over, ["d1-writes"], "deleting works when it is full");
  await watched.prepare("insert into a").bind(1).run();
  assert.deepEqual(over, ["d1-writes", "d1-writes", "d1-storage"]);
});
