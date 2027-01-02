import assert from "node:assert/strict";
import { test } from "node:test";
import { readRuneProfile } from "../character/character.ts";
import { accountFacts } from "./account-facts.ts";

test("keeps what is finished", () => {
  const tier = (name: string, completed: number, total: number) => ({
    tier: name,
    completed,
    total,
  });
  const profile = readRuneProfile({
    username: "Zezima",
    accountType: { key: "ultimate_ironman" },
    updatedAt: "2026-01-02 03:04:05.678901",
    skills: [
      { name: "Attack", level: 70, xp: 737_627 },
      { name: "Sailing", level: 1, xp: 0 },
    ],
    quests: [
      { name: "Cook's Assistant", state: "finished", points: 1 },
      { name: "Dragon Slayer I", state: "in_progress", points: 2 },
      { name: "Monkey Madness I", state: "not_started", points: 3 },
    ],
    achievementDiaries: [
      {
        area: "Karamja",
        tiers: [tier("Easy", 10, 10), tier("Medium", 18, 19)],
      },
    ],
  });
  assert.deepEqual(accountFacts(profile), {
    ultimate: true,
    updatedAt: "2026-01-02T03:04:05Z",
    levels: { Attack: 70, Sailing: 1 },
    xp: { Attack: 737_627, Sailing: 0 },
    quests: ["Cook's Assistant"],
    diaries: { Karamja: ["easy"] },
  });
});
