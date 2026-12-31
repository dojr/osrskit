import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isHistory,
  pack,
  readHistory,
  unpack,
  writeHistory,
  type PackedDay,
} from "./history-backup.ts";
import { replaces, sumDay, type Place } from "./history.ts";

const places: Place[] = [
  ["bank", "Bank", [[995, "Coins", 20, 1]]],
  ["minigames", "Slayer", [[0, "Slayer reward points", 5]]],
  ["world", "Shed", []],
];
const packed = async (
  day: string,
  time: number,
  priced?: number,
): Promise<PackedDay> => ({
  day: sumDay({ character: "Iron Al", day, time, priced, places }),
  packed: await pack(places),
});
const days = await Promise.all([
  packed("2026-12-23", 1, 1),
  packed("2026-12-24", 2),
]);

test("reads back what it wrote", async () => {
  const backup = await readHistory(writeHistory(days));
  assert.equal(backup?.skipped, 0);
  // A day without prices has no such fields.
  assert.deepEqual(
    JSON.parse(JSON.stringify(backup.days.map(({ day }) => day))),
    JSON.parse(JSON.stringify(days.map(({ day }) => day))),
  );
  assert.deepEqual(await unpack(backup.days[0].packed), places);
});

test("tells a backup from other JSON files", async () => {
  const check = (text: string) => isHistory(new Blob([text]));
  assert.equal(await check(writeHistory(days)), true);
  assert.equal(await check('{"format":"osrskit-loot","version":1}'), false);
  assert.equal(await check('{"version":1,"character":"Iron Al"}'), false);
});

test("refuses other files and newer versions", async () => {
  assert.equal(await readHistory("{"), undefined);
  assert.equal(await readHistory("null"), undefined);
  assert.equal(await readHistory('{"version":1,"containers":[]}'), undefined);
  const newer = { ...JSON.parse(writeHistory(days)), version: 2 };
  assert.equal(await readHistory(JSON.stringify(newer)), undefined);
});

test("skips days that are damaged", async () => {
  const backup = JSON.parse(writeHistory(days));
  const [good] = backup.days;
  const broken = btoa("not compressed");
  backup.days.push(
    null,
    { ...good, day: "yesterday" },
    { ...good, character: "" },
    { ...good, places: broken },
    { ...good, places: undefined },
  );
  const read = await readHistory(JSON.stringify(backup));
  assert.equal(read?.days.length, 2);
  assert.equal(read.skipped, 5);
});

test("backups give the same history in any order", async () => {
  // What each day keeps, as `saveDays` does.
  const merge = (backups: PackedDay[][]) => {
    const saved = new Map<string, PackedDay["day"]>();
    for (const { day } of backups.flat()) {
      const before = saved.get(day.day);
      if (!before || replaces(day, before)) saved.set(day.day, day);
    }
    return Object.fromEntries(
      [...saved].sort(([a], [b]) => a.localeCompare(b)),
    );
  };
  const other = await Promise.all([
    packed("2026-12-24", 2, 8),
    packed("2026-12-23", 9),
    packed("2026-12-20", 1),
  ]);
  const merged = merge([days, other]);
  assert.deepEqual(merge([other, days]), merged);
  assert.deepEqual(merge([days, other, other, days]), merged);
  assert.deepEqual(
    Object.values(merged).map(({ day, time, priced }) => [day, time, priced]),
    [
      ["2026-12-20", 1, undefined],
      ["2026-12-23", 9, undefined],
      ["2026-12-24", 2, 8],
    ],
  );
});
