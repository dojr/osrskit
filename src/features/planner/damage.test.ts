import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  attacks,
  gear,
  prayerBonus,
  type Attack,
  type Fighter,
  type Loadout,
} from "./damage.ts";
import { grinds } from "./grinds.ts";
import { itemBook } from "../../shared/item-facts.ts";
import { boosts, type Style } from "./supplies.ts";
import { killsAnHour, secondsToKill } from "./tormented-demons.ts";

const items = itemBook(
  JSON.parse(
    readFileSync(
      new URL("../../shared/item-facts.json", import.meta.url),
      "utf8",
    ),
  ),
);
const demon = "Tormented Demon";
const fighter = (more: Partial<Fighter> = {}): Fighter => ({
  levels: Object.fromEntries(
    [
      "Attack",
      "Strength",
      "Defence",
      "Hitpoints",
      "Ranged",
      "Magic",
      "Prayer",
    ].map((skill) => [skill, 99]),
  ),
  boosts: [],
  prayers: {},
  onTask: false,
  markOfDarkness: false,
  ...more,
});
const loadout = (worn: string[], style: Style, spell?: string): Loadout => ({
  worn: worn.map((name) => items.find(name)!.id),
  style,
  spell,
});
const best = (
  who: Fighter,
  what: Loadout,
  phase = "Shielded (Defenceless)",
  slowSpell = false,
): Attack => attacks(who, what, demon, { phase, slowSpell })[0];
const demonbane = "Dark Demonbane";

test("gives the hits that the wiki's own tests expect", () => {
  const cast = loadout(["Staff of fire"], "magic", demonbane);
  assert.equal(best(fighter(), cast).max, 30);
  assert.equal(best(fighter({ markOfDarkness: true }), cast).max, 37);
});

test("follows the formula for melee, with a prayer, a potion and a shield", () => {
  const whip = loadout(["Abyssal whip"], "melee");
  const strength = gear(whip.worn[0])!.bonuses.str;
  // Its hardest option adds 1 to every level.
  const hit = (level: number) =>
    Math.floor(((level + 8 + 1) * (strength + 64) + 320) / 640);
  const plain = best(fighter(), whip);
  assert.equal(plain.max, hit(99));
  assert.equal(plain.accuracy, 1);
  assert.equal(plain.speed, 4);
  // Super combat adds 5 and 15%, and Piety 23% of that.
  assert.equal(
    best(
      fighter({
        boosts: ["Super combat potion(4)"],
        prayers: { melee: "Piety" },
      }),
      whip,
    ).max,
    hit(Math.floor((99 + 19) * 1.23)),
  );
  // The shield takes 20% off, but not from abyssal weapons.
  assert.equal(best(fighter(), whip, "Shielded").max, plain.max);
  const spear = loadout(["Blue Moon spear"], "melee");
  assert.equal(
    best(fighter(), spear, "Shielded").max,
    Math.floor(hitWith(spear) * 0.8),
  );
  function hitWith({ worn }: Loadout) {
    const bonus = gear(worn[0])!.bonuses.str;
    return Math.floor((110 * (bonus + 64) + 320) / 640);
  }
});

test("adds what a slow weapon does while the shield is down", () => {
  const axe = ["Dharok's greataxe"];
  const added = (what: Loadout, slowSpell = false) => {
    const crush = (phase: string) =>
      attacks(fighter(), what, demon, { phase, slowSpell })
        .filter(({ type }) => type !== "slash" && type !== "stab")
        .sort((a, b) => b.average - a.average)[0].max;
    const shielded = crush("Unshielded");
    return shielded - Math.max(...maxes(what));
  };
  const maxes = (what: Loadout) =>
    attacks(fighter(), what, demon, { phase: "Unshielded" })
      .filter(({ type }) => type === "slash" || type === "magic")
      .map(({ max, type }) => (type === "magic" ? max - 9 : max));
  assert.equal(added(loadout(axe, "melee")), 33);
  assert.equal(added(loadout(axe, "magic", demonbane)), 9);
  assert.equal(added(loadout(axe, "magic", demonbane), true), 33);
});

test("has chances that add up, for every kind of attack", () => {
  for (const what of [
    loadout(["Arclight", "Dragon defender"], "melee"),
    loadout(["Scorching bow", "Amethyst arrow"], "ranged"),
    loadout(["Heavy ballista", "Dragon javelin"], "ranged"),
    loadout(["Accursed sceptre"], "magic"),
  ])
    for (const phase of ["Shielded", "Shielded (Defenceless)", "Unshielded"])
      for (const { chances, average, max } of attacks(fighter(), what, demon, {
        phase,
      })) {
        const sum = (of: (chance: number, damage: number) => number) =>
          chances.reduce((total, chance, i) => total + of(chance, i), 0);
        assert.ok(Math.abs(sum((chance) => chance) - 1) < 1e-9);
        assert.ok(Math.abs(sum((chance, i) => chance * i) - average) < 1e-6);
        assert.ok(chances.length <= max + 1);
      }
});

test("knows the gear, boosts and monsters that the planner names", () => {
  for (const { activity, setups } of Object.values(grinds))
    for (const { gear: names } of setups)
      for (const name of names)
        assert.ok(gear(items.find(name)!.id), `${activity.name}: ${name}`);
  const cast = loadout(["Blue Moon spear"], "magic", demonbane);
  for (const name of Object.values(boosts).flat())
    assert.ok(best(fighter({ boosts: [name] }), cast), name);
  // A worn down piece counts as the same one.
  assert.equal(
    gear(29031)?.name.toLowerCase(),
    "Eclipse Moon chestplate".toLowerCase(),
  );
  assert.equal(prayerBonus(loadout(["Occult necklace"], "magic").worn), 2);
  assert.throws(() => best(fighter({ boosts: ["Shark"] }), cast), /Shark/);
  assert.throws(() => best(fighter({ prayers: { magic: "Luck" } }), cast));
  assert.throws(() => attacks(fighter(), cast, "Hans"), /Hans/);
  assert.deepEqual(
    attacks(fighter(), loadout(["Abyssal whip"], "ranged"), demon),
    [],
  );
});

const body = ["Bandos chestplate", "Bandos tassets", "Barrows gloves"];
const melee = [...body, "Dragon boots", "Amulet of fury", "Fire cape"];
const ranged = ["Black d'hide body", "Black d'hide chaps", "Barrows gloves"];
const emberlight = loadout(
  [...melee, "Slayer helmet (i)", "Emberlight", "Dragon defender"],
  "melee",
);
const bow = loadout(
  [
    ...ranged,
    "Slayer helmet (i)",
    "Necklace of anguish",
    "Ava's assembler",
  ].concat(["Scorching bow", "Amethyst arrow"]),
  "ranged",
);
const twoHander = loadout(
  [...melee, "Slayer helmet (i)", "Dragon 2h sword"],
  "melee",
);
const decent = fighter({
  boosts: ["Super combat potion(4)", "Ranging potion(4)"],
  prayers: { melee: "Piety", ranged: "Rigour" },
  onTask: true,
});

test("comes out near the wiki's 55 kills an hour with decent gear", () => {
  const rate = killsAnHour(decent, [emberlight, bow, twoHander])!;
  assert.ok(rate > 50 && rate < 60, String(rate));
});

test("is faster with better options, and the same every time", () => {
  const two = secondsToKill(decent, [emberlight, bow])!;
  assert.equal(secondsToKill(decent, [emberlight, bow]), two);
  assert.ok(secondsToKill(decent, [emberlight, bow, twoHander])! < two);
  assert.ok(
    secondsToKill({ ...decent, onTask: false }, [emberlight, bow])! > two,
  );
  assert.ok(secondsToKill({ ...decent, boosts: [] }, [emberlight, bow])! > two);
});

test("needs two styles to get around its prayers", () => {
  assert.equal(secondsToKill(decent, [emberlight, twoHander]), undefined);
  assert.equal(killsAnHour(decent, [bow]), undefined);
});
