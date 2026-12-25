import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isBackup,
  readBackup,
  writeBackup,
  type Backup,
} from "./loot-backup.ts";

const backup: Backup = {
  characters: { "-417": "Iron Al" },
  items: { "536": "Dragon bones" },
  sources: [
    {
      character: "-417",
      type: "NPC",
      name: "Frost dragon",
      kills: ["0000000000;0;536:1", "1798000000;12;536:1,995:20"],
      tracker: [
        { kills: 5, first: 1, last: 2, items: [[536, 5]] },
        { kills: 2, first: 3, last: 4, items: [] },
      ],
    },
    {
      character: "99-Pvp Arena",
      type: "EVENT",
      name: "Casket",
      kills: [],
      tracker: [{ kills: 1, first: 1, last: 1, items: [[995, 20]] }],
    },
  ],
};

test("reads back what it wrote", () => {
  assert.deepEqual(readBackup(writeBackup(backup)), { ...backup, skipped: 0 });
});

test("tells a backup from other JSON files", async () => {
  const check = (text: string) => isBackup(new Blob([text]));
  assert.equal(await check(writeBackup(backup)), true);
  const pretty = JSON.stringify(JSON.parse(writeBackup(backup)), null, 2);
  assert.equal(await check(pretty), true);
  assert.equal(await check('{"version":1,"character":"Iron Al"}'), false);
  assert.equal(await check(""), false);
});

test("refuses other files and newer versions", () => {
  assert.equal(readBackup("{"), undefined);
  assert.equal(readBackup("null"), undefined);
  assert.equal(readBackup('{"version":1,"containers":[]}'), undefined);
  const newer = { ...JSON.parse(writeBackup(backup)), version: 2 };
  assert.equal(readBackup(JSON.stringify(newer)), undefined);
});

test("skips records that are damaged, and sorts kills", () => {
  const [source] = backup.sources;
  const damaged = {
    ...JSON.parse(writeBackup(backup)),
    characters: { "1": "Bob", "2": 5 },
    sources: [
      {
        ...source,
        kills: [...source.kills].reverse().concat("1798;1;536", "\n"),
        tracker: [...source.tracker, { kills: "5" }],
      },
      { ...source, type: "BOSS" },
      { ...source, name: "" },
      null,
    ],
  };
  assert.deepEqual(readBackup(JSON.stringify(damaged)), {
    characters: { "1": "Bob" },
    items: backup.items,
    sources: [source],
    skipped: 6,
  });
});
