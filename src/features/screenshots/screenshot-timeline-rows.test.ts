import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Screenshot } from "./screenshot-list.ts";
import {
  buildTimelineRows,
  estimateRowHeight,
  gridColumns,
  type TimelineMonth,
} from "./screenshot-timeline-rows.ts";

const shot = (id: string): Screenshot => ({
  id,
  taken: "2026-12-01T12:00:00",
  events: [{ kind: "drop", title: "Drop " + id, detail: "" }],
  hash: id,
  width: 800,
  height: 600,
});

describe("gridColumns", () => {
  it("matches CSS repeat(auto-fill, minmax(120px, 1fr)) with 6px padding and gap", () => {
    assert.equal(gridColumns(100, 1), 1);
    assert.equal(gridColumns(257, 1), 1);
    assert.equal(gridColumns(258, 1), 2);
    assert.equal(gridColumns(384, 1), 3);
    assert.equal(gridColumns(516, 2), 2);
  });
});

describe("buildTimelineRows", () => {
  const months: TimelineMonth[] = [
    {
      month: "2026-12",
      total: 5,
      shown: [shot("1"), shot("2"), shot("3")],
      deaths: [shot("d1"), shot("d2")],
    },
    {
      month: "2026-11",
      total: 1,
      shown: [],
      deaths: [shot("d3")],
    },
  ];

  it("chunks tiles by column count and keeps deaths folded by default", () => {
    const rows = buildTimelineRows(months, [], 2);
    assert.deepEqual(
      rows.map((r) =>
        r.kind === "tiles"
          ? `${r.kind}:${r.pictures.length}:first=${r.first}`
          : `${r.kind}:${r.month}`,
      ),
      [
        "heading:2026-12",
        "tiles:2:first=true",
        "tiles:1:first=false",
        "deaths:2026-12",
        "heading:2026-11",
        "deaths:2026-11",
      ],
    );
  });

  it("includes death tile rows when a month is unfolded", () => {
    const rows = buildTimelineRows(months, ["2026-12"], 2);
    assert.deepEqual(
      rows.map((r) => r.key),
      [
        "heading:2026-12",
        "tiles:2026-12:0",
        "tiles:2026-12:2",
        "deaths:2026-12",
        "deaths:2026-12:0",
        "heading:2026-11",
        "deaths:2026-11",
      ],
    );
  });
});

describe("estimateRowHeight", () => {
  it("scales row estimates with row kind and first-row padding", () => {
    const heading = estimateRowHeight(
      { kind: "heading", key: "h", month: "2026-12", total: 1 },
      600,
      4,
      1,
    );
    const first = estimateRowHeight(
      { kind: "tiles", key: "t0", pictures: [shot("1")], first: true },
      600,
      4,
      1,
    );
    const next = estimateRowHeight(
      { kind: "tiles", key: "t1", pictures: [shot("2")], first: false },
      600,
      4,
      1,
    );
    assert.ok(heading > 0 && heading < next);
    assert.equal(first - next, 6);
  });
});
