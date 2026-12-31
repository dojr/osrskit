import assert from "node:assert/strict";
import { test } from "node:test";
import {
  openTimeline,
  readTimeline,
  writeTimeline,
} from "./shared-timeline.ts";
import type { ShotKind } from "../screenshots/shot-kinds.ts";
import { buildTimeline, type TimelineShot } from "./timeline.ts";

const a = "a".repeat(64);
const b = "b".repeat(64);
const copy = "copy-of-a_123456";
const shot = (
  kind: ShotKind,
  title: string,
  taken: string,
  more: Partial<TimelineShot> = {},
): TimelineShot => ({
  ...{ id: kind + title + taken, folder: "Old Name" },
  ...{ kind, title, taken, number: null, value: null, ...more },
});
const shots = [
  shot("level", "Fishing", "2026-10-01T10:00:00", { number: 99, hash: a }),
  shot("collection", "Fang", "2026-10-02T10:00:00", { hash: b }),
  shot("collection", "Rock", "2026-10-02T11:00:00"),
  shot("death", "Death", "2026-11-03T10:00:00"),
];
const price = (name: string) => (name === "Fang" ? 5_000_000 : undefined);

test("shows others the same map, only with the pictures that were chosen", () => {
  const timeline = buildTimeline(shots, price)!;
  const text = writeTimeline(timeline.shots, price, new Map([[a, copy]]));
  assert.ok(!text.includes("Old Name"));
  assert.ok(!text.includes(a) && !text.includes(b));
  const read = async () => new Blob();
  const opened = openTimeline(text, [copy], read);
  const again = buildTimeline(opened.shots, opened.price)!;
  const titles = ({ parts }: typeof timeline) =>
    parts.map((part) =>
      "gap" in part
        ? part.gap
        : [part.month.pictured, part.month.items, part.month.days].map((list) =>
            JSON.stringify(list, (key, value) =>
              key === "shot" ? undefined : value,
            ),
          ),
    );
  assert.deepEqual(titles(again), titles(timeline));
  assert.deepEqual(
    again.shots.map(({ read }) => !!read),
    [true, false, false, false],
  );
  // One that was deleted since is not asked for.
  assert.ok(openTimeline(text, [], read).shots.every(({ read }) => !read));
});

test("takes nothing else for a timeline", () => {
  const row = ["2026-10-01T10:00:00", "level", "Fishing", 99, null, null];
  const write = (shots: unknown, prices: unknown = {}) =>
    JSON.stringify({ shots, prices });
  assert.ok(readTimeline(write([row])));
  assert.ok(readTimeline(write([[...row, copy]])));
  for (const text of [
    "null",
    "[]",
    write([]),
    write([[...row, "https://example.com"]]),
    write([["2026-99-01T10:00:00", ...row.slice(1)]]),
    write([[row[0], "level", "x".repeat(500), 1, null, null]]),
    write([[...row, copy, copy]]),
    write([row], null),
    write([row], { Fang: "a lot" }),
  ])
    assert.throws(() => readTimeline(text), text.slice(0, 80));
});
