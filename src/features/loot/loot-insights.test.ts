import assert from "node:assert/strict";
import { test } from "node:test";
import {
  averagePerHour,
  best,
  countDays,
  countSources,
  findTrips,
  lengthText,
  median,
  monthsOf,
  paceOf,
  perHour,
  readKills,
  shades,
  yearOf,
  type DatedKill,
  type YearLoot,
} from "./loot-insights.ts";

const at = (text: string) => Date.parse(text + "Z") / 1000;
const encode = (time: number, items: string) =>
  String(time).padStart(10, "0") + ";0;" + items;
const worth = (id: number) =>
  ({ 1: { price: 10, alch: 100 }, 2: { price: 50, alch: 1 } })[id] ?? {};
const kill = (time: number, price = 0, source = 0): DatedKill => ({
  time,
  source,
  price,
  alch: 0,
});

test("reads values, and the best drop and kill of each year", () => {
  const { dated, years } = readKills(
    [
      encode(0, "2:9"),
      encode(at("2025-12-31T23:59:59"), "1:2,2:1"),
      encode(at("2026-01-01T00:00:00"), "1:6,3:1000"),
    ],
    4,
    worth,
  );
  // The first has no date, so it is in no year.
  assert.deepEqual(
    dated.map(({ source, price, alch }) => [source, price, alch]),
    [
      [4, 70, 201],
      [4, 60, 600],
    ],
  );
  assert.deepEqual([...years.keys()], [0, 2025, 2026]);
  assert.deepEqual(
    [...years.get(2025)!.items],
    [
      [1, 2],
      [2, 1],
    ],
  );
  const sources = [{ years: new Map<number, YearLoot>() }, { years }];
  const drop = (by: "price" | "alch") => (loot: YearLoot) => loot.drop[by];
  const single = (by: "price" | "alch") => (loot: YearLoot) => loot.kill[by];
  assert.equal(best(sources, drop("price"))?.found.value, 450);
  assert.equal(best(sources, drop("price"))?.source, 1);
  assert.equal(best(sources, drop("price"), 2025)?.found.id, 2);
  assert.equal(best(sources, single("price"), 2025)?.found.value, 70);
  assert.equal(best(sources, single("alch"), 2026)?.found.value, 600);
  assert.equal(best(sources, drop("price"), 2024), undefined);
});

test("finds the median", () => {
  assert.equal(median([]), undefined);
  assert.equal(median([9, 1, 2]), 2);
  assert.equal(median([10, 1, 2, 3]), 2.5);
});

/** This many kills, evenly spaced. */
const row = (start: number, gap: number, kills: number) =>
  Array.from({ length: kills }, (_, i) => start + i * gap);

test("allows longer breaks between slow kills", () => {
  assert.deepEqual(paceOf(row(1000, 60, 20)), { typical: 60, limit: 600 });
  assert.deepEqual(paceOf(row(1000, 1800, 20)), { typical: 1800, limit: 3600 });
  // Breaks between trips do not count as time for a kill.
  assert.equal(
    paceOf([...row(1000, 60, 20), ...row(900_000, 60, 20)]).typical,
    60,
  );
  // Too few to know.
  assert.deepEqual(paceOf(row(1000, 1800, 3)), {
    typical: undefined,
    limit: 600,
  });
});

test("shares the time between monsters that die at once", () => {
  const times = row(1000, 30, 10).flatMap((time) => [time, time, time]);
  assert.equal(paceOf(times).typical, 10);
});

test("splits kills into trips, and leaves short ones out of GP per hour", () => {
  const times = [...row(1000, 60, 31), ...row(900_000, 60, 3)];
  const pace = paceOf(times);
  const trips = findTrips(
    times.map((time) => kill(time, 1000)),
    [pace],
    "price",
  );
  assert.deepEqual(
    trips.map(({ start, kills, value, length }) => [
      start,
      kills,
      value,
      length,
    ]),
    [
      // The first kill's own time is added, as only its end is known.
      [1000, 31, 31_000, 31 * 60],
      [900_000, 3, 3000, 180],
    ],
  );
  assert.equal(perHour(trips[0]), 60_000);
  assert.equal(perHour(trips[1]), undefined);
  assert.deepEqual(averagePerHour(trips), { gp: 60_000, length: 1860 });
  assert.equal(averagePerHour(trips.slice(1)), undefined);
});

test("joins sources in a trip, by how long the next kill can take", () => {
  const paces = [{ limit: 600 }, { typical: 1800, limit: 3600 }];
  const kills = [kill(0, 1, 0), kill(3000, 1, 1), kill(6000, 1, 0)];
  const trips = findTrips(kills, paces, "price");
  assert.deepEqual(
    trips.map(({ kills, sources }) => [kills, [...sources]]),
    [
      [
        2,
        [
          [0, 1],
          [1, 1],
        ],
      ],
      [1, [[0, 1]]],
    ],
  );
});

test("counts days with their most valuable source", () => {
  const monday = at("2026-12-21T00:00:00");
  const kills = [
    kill(monday, 5, 0),
    kill(monday + 1, 5, 0),
    kill(monday + 86_399, 30, 1),
    kill(monday + 86_400, 0, 0),
  ];
  assert.deepEqual(
    [...countDays(kills, "price").values()],
    [
      { kills: 3, value: 40, top: 1 },
      { kills: 1, value: 0, top: 0 },
    ],
  );
  assert.deepEqual(
    [...countDays(kills, "alch").values()].map(({ top }) => top),
    [0, 0],
  );
  assert.deepEqual(countSources(kills, "price").get(0), {
    kills: 3,
    value: 10,
  });
  assert.equal(countDays([], "price").size, 0);
});

test("shades days by how they compare to the others", () => {
  const shade = shades([1, 2, 3, 4, 100]);
  assert.deepEqual([1, 2, 3, 4, 100].map(shade), [1, 1, 2, 3, 4]);
  assert.equal(shades([7, 7, 7])(7), 1);
});

test("lays out months in weeks from Monday", () => {
  const months = monthsOf(2024);
  assert.equal(months[1].days.length, 29);
  // January 1st 2024 was a Monday, and September 1st a Sunday.
  assert.equal(months[0].offset, 0);
  assert.equal(months[8].offset, 6);
  assert.equal(yearOf(months[0].days[0]), 2024);
  assert.equal(yearOf(months[11].days.at(-1)!), 2024);
});

test("writes lengths", () => {
  assert.equal(lengthText(3.3333), "3.3s");
  assert.equal(lengthText(59.6), "1m");
  assert.equal(lengthText(100), "1m 40s");
  assert.equal(lengthText(7490), "2h 5m");
  assert.equal(lengthText(3599.7), "1h");
  assert.equal(lengthText(1_000_000), "278h");
});
