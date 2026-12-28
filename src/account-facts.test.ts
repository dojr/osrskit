import assert from "node:assert/strict";
import { test } from "node:test";
import { readAccount } from "./account-facts.ts";

test("keeps what is finished", () => {
  const tier = (name: string, completed: number, total: number) => ({
    tier: name,
    completed,
    total,
  });
  assert.deepEqual(
    readAccount(
      {
        accountType: { key: "ultimate_ironman" },
        updatedAt: "2026-01-02 03:04:05.678901",
      },
      {
        data: [
          { name: "Attack", level: 70 },
          { name: "Sailing", level: 1 },
        ],
      },
      {
        data: [
          { name: "Cook's Assistant", state: "finished" },
          { name: "Dragon Slayer I", state: "in_progress" },
          { name: "Monkey Madness I", state: "not_started" },
        ],
      },
      {
        data: [
          {
            area: "Karamja",
            tiers: [tier("Easy", 10, 10), tier("Medium", 18, 19)],
          },
        ],
      },
    ),
    {
      ultimate: true,
      updatedAt: "2026-01-02T03:04:05.678901Z",
      levels: { Attack: 70, Sailing: 1 },
      quests: ["Cook's Assistant"],
      diaries: { Karamja: ["Easy"] },
    },
  );
});
