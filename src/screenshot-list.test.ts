import assert from "node:assert/strict";
import { test } from "node:test";
import {
  byMonth,
  inTab,
  isDeath,
  matchesSearch,
  toScreenshots,
  type ScreenshotRow,
} from "./screenshot-list.ts";

const row = (
  taken: string,
  kind: string,
  title: string,
  hash: string,
  number: number | null = null,
  value: number | null = null,
  tier: string | null = null,
): ScreenshotRow => [taken, kind, title, hash, number, value, 1920, 1080, tier];
const only = (...values: Parameters<typeof row>) =>
  toScreenshots([row(...values)])[0].events[0];

test("a picture taken for several things is listed once", () => {
  const pictures = toScreenshots([
    row("2026-12-02T11:46:28", "level", "Strength", "a", 70),
    row("2026-12-02T11:46:28", "level", "Attack", "a", 70),
    row("2026-12-01T10:00:00", "death", "Death", "b"),
  ]);
  assert.deepEqual(
    pictures.map(({ hash, events }) => [
      hash,
      events.map(({ title }) => title),
    ]),
    [
      ["a", ["Strength", "Attack"]],
      ["b", ["Death"]],
    ],
  );
});

test("says what each was taken for", () => {
  const time = "2026-12-02T11:46:28";
  const said = (...values: Parameters<typeof row>) => {
    const { title, detail } = only(...values);
    return title + " | " + detail;
  };
  assert.equal(said(time, "level", "Fishing", "a", 98), "Fishing | Level 98");
  assert.equal(
    said(time, "boss", "Barrows", "a", 1370),
    "Barrows | Kill count: 1,370",
  );
  assert.equal(
    said(time, "clue", "Hard", "a", 130),
    "Hard clue | Completed: 130",
  );
  assert.equal(
    said(time, "drop", "Runite ore", "a", 12, 117096),
    "Runite ore x 12 | 117,096 GP",
  );
  assert.equal(
    said(time, "drop", "Monkey tail", "a", 1, 654191),
    "Monkey tail | 654,191 GP",
  );
  assert.equal(said(time, "manual", "", "a"), "Screenshot | ");
  // One that RuneLite may add later.
  assert.equal(said(time, "sailing", "Voyage", "a"), "Voyage | ");
});

test("each is in the category of all it was taken for", () => {
  const [both] = toScreenshots([
    row("2026-12-02T11:46:28", "collection", "Ranger boots", "a"),
    row("2026-12-02T11:46:28", "clue", "Medium", "a", 90),
  ]);
  assert.ok(inTab(both, "collection") && inTab(both, "clues"));
  assert.ok(!inTab(both, "other"));
  const [unknown] = toScreenshots([row("2026-12-02", "sailing", "", "a")]);
  assert.ok(inTab(unknown, "other"));
});

test("only a death on its own can be folded", () => {
  const [mixed, death] = toScreenshots([
    row("2026-12-02T11:46:28", "death", "Death", "a"),
    row("2026-12-02T11:46:28", "combat-task", "Demise", "a"),
    row("2026-12-01T11:46:28", "death", "Death", "b"),
  ]);
  assert.ok(!isDeath(mixed));
  assert.ok(isDeath(death));
});

test("finds every word, in any order", () => {
  const [picture] = toScreenshots([
    row("2026-12-02T11:46:28", "clue", "Hard", "a", 130),
  ]);
  assert.ok(matchesSearch(picture, "130 HARD"));
  assert.ok(!matchesSearch(picture, "hard 131"));
});

test("splits by month and keeps the order", () => {
  const months = byMonth(
    toScreenshots([
      row("2026-12-02T11:46:28", "death", "Death", "a"),
      row("2026-12-01T00:00:00", "death", "Death", "b"),
      row("2026-11-30T23:59:59", "death", "Death", "c"),
    ]),
  );
  assert.deepEqual(
    months.map(([month, all]) => [month, all.map(({ hash }) => hash)]),
    [
      ["2026-12", ["a", "b"]],
      ["2026-11", ["c"]],
    ],
  );
});
