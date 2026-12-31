import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compareXp,
  isPlayerName,
  pickSkills,
  readFound99s,
  readHiscores,
  readMaxed,
  skillsAt,
  skillsAt99,
} from "./hiscores.ts";

test("reads the skills someone is ranked in", () => {
  assert.deepEqual(
    readHiscores({
      name: "Zezima",
      skills: [
        { id: 0, name: "Overall", rank: 1, level: 100, xp: 5000 },
        { id: 11, name: "Fishing", rank: 5, level: 20, xp: 4500 },
        { id: 12, name: "Mining", rank: -1, level: 1, xp: -1 },
      ],
      activities: [],
    }),
    { name: "Zezima", xp: { Fishing: 4500 } },
  );
  assert.throws(() => readHiscores("<html>"));
  assert.throws(() => readHiscores(null));
});

test("picks two skills that XP can be gained in", () => {
  const xp = { Attack: 5, Fishing: 100, Mining: 200_000_000, Prayer: 50 };
  assert.deepEqual(pickSkills(xp), ["Fishing", "Prayer"]);
  assert.equal(pickSkills({ Attack: 5, Fishing: 100 }), undefined);
  const all = { Agility: 1, Cooking: 1, Woodcutting: 1 };
  assert.deepEqual(
    pickSkills(all, () => 0.99),
    ["Cooking", "Woodcutting"],
  );
});

test("only a little XP in just those skills proves it", () => {
  const skills = ["Fishing", "Prayer"];
  const before = { Attack: 10, Fishing: 100, Prayer: 50 };
  const compare = (after: Record<string, number>) =>
    compareXp(skills, before, { ...before, ...after });
  assert.deepEqual(compare({}), { result: "missing", skills });
  assert.deepEqual(compare({ Fishing: 120 }), {
    result: "missing",
    skills: ["Prayer"],
  });
  assert.deepEqual(compare({ Fishing: 120, Prayer: 55 }), {
    result: "proved",
  });
  assert.deepEqual(compare({ Fishing: 120, Prayer: 55, Attack: 11 }), {
    result: "others",
    skills: ["Attack"],
  });
  // Newly ranked.
  assert.deepEqual(compare({ Fishing: 120, Prayer: 55, Magic: 9000 }), {
    result: "others",
    skills: ["Magic"],
  });
  assert.deepEqual(compare({ Fishing: 9000, Prayer: 55 }), {
    result: "too-much",
    skills: ["Fishing"],
  });
});

test("only names of the main game can be proved", () => {
  for (const name of ["Zezima", "Iron Man", "a_b-c", "123456789012"])
    assert.ok(isPlayerName(name), name);
  for (const name of ["", "Zezima (Deadman)", "1234567890123", " a", "a/b"])
    assert.ok(!isPlayerName(name), name);
});

test("knows who is maxed", () => {
  const all = Object.fromEntries(
    skillsAt("2026-01-01").map((skill) => [skill, 13_034_431]),
  );
  const isMaxed = (xp: Record<string, number>, date: string) =>
    skillsAt(date).every((skill) => skillsAt99(xp).includes(skill));
  assert.equal(skillsAt99(all).length, 24);
  assert.ok(isMaxed(all, "2026-01-01"));
  assert.ok(!isMaxed({ ...all, Cooking: 13_034_430 }, "2026-01-01"));
  const { Sailing: _, ...before } = all;
  assert.ok(isMaxed(before, "2025-11-18"));
  assert.ok(!isMaxed(before, "2025-11-19"));
});

test("reads when someone maxed", () => {
  const at = (type: string, createdAt: string) => ({ type, createdAt });
  assert.deepEqual(
    readMaxed({
      activities: [
        at("maxed", "2025-11-30 20:32:36.796169"),
        at("maxed", "2025-09-21 15:08:47"),
        at("level_up", "2025-09-20 15:08:47"),
        at("maxed", "soon"),
      ],
    }),
    ["2025-11-30T20:32:36Z", "2025-09-21T15:08:47Z"],
  );
  assert.deepEqual(readMaxed({ activities: [] }), []);
  assert.throws(() => readMaxed({ error: "Not found" }));
});

test("reads around when someone got their 99s", () => {
  const at = (name: string, accuracy: number | null, createdAt: string) => ({
    ...{ name, accuracy, createdAt },
    threshold: 13_034_431,
  });
  const day = 86_400_000;
  const to = "2026-06-07T16:00:00.000Z";
  assert.deepEqual(
    readFound99s([
      at("99 Runecrafting", 6 * day, to),
      // Before it knew them, too long a time, and other things.
      at("99 Firemaking", null, "1970-01-01T00:00:00.000Z"),
      at("99 Cooking", 60 * day, to),
      { ...at("50m Magic", day, to), threshold: 50_000_000 },
      { ...at("Maxed Overall", day, to), threshold: 312_826_344 },
      at("99 Nothing", day, to),
    ]),
    [{ skill: "Runecraft", from: "2026-06-01T16:00:00.000Z", to }],
  );
  assert.throws(() => readFound99s({ message: "Player not found." }));
});
