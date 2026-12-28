import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compareXp,
  isPlayerName,
  pickSkills,
  readHiscores,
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
