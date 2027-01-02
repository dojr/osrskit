/**
 * Works out what an attack does, with the OSRS Wiki's DPS calculator. This only
 * translates: what is worn and drunk goes in by the names and IDs the rest of
 * the planner uses, and the chance of every hit comes out.
 */
import type { Skill } from "@osrskit/game-data/item-facts";
import type { Style } from "./supplies.ts";
import {
  availableEquipment,
  calculateAttackSpeed,
  calculateEquipmentBonusesFromGear,
  createMonsterInputs,
  getCanonicalItemId,
  getCombatStylesForCategory,
  getMonsters,
  PlayerVsNPCCalc,
  PotionMap,
  Prayer,
  spellByName,
  type CombatStyle,
  type Piece,
  type Player,
  type Skills,
} from "./wiki-calculator.js";

export type Fighter = {
  levels: Partial<Record<Skill, number>>;
  /** What raises levels, by the name of the item. They count in full. */
  boosts: string[];
  /** The prayer for damage with each style, such as Piety. */
  prayers: Partial<Record<Style, string>>;
  /** Whether it is done on a Slayer task, which a slayer helmet needs. */
  onTask: boolean;
  /** Whether Mark of Darkness is kept up. */
  markOfDarkness: boolean;
};

export type Loadout = {
  /** What is worn, by item ID. */
  worn: number[];
  style: Style;
  /** For magic, unless the weapon has a spell of its own. */
  spell?: string;
};

export type Attack = {
  style: Style;
  /** The option to pick in the game, such as "Lunge" or "Spell". */
  option: string;
  /** What it hits with: stab, slash, crush, ranged or magic. */
  type: string;
  /** Game ticks of 0.6 seconds until the next attack. */
  speed: number;
  accuracy: number;
  max: number;
  average: number;
  /** The chance of every amount of damage, from 0 up. */
  chances: number[];
};

const styleOf = (type: CombatStyle["type"]): Style | undefined =>
  type === "magic" || type === "ranged" ? type : type ? "melee" : undefined;

/** The numbers of a piece of gear, or nothing if the calculator lacks it. */
export const gear = (id: number): Piece | undefined =>
  pieces().get(id) ?? pieces().get(getCanonicalItemId(id));
let byId: Map<number, Piece> | undefined;
const pieces = () =>
  (byId ??= new Map(availableEquipment.map((piece) => [piece.id, piece])));

/** Prayer bonus of what is worn, which makes prayer last longer. */
export const prayerBonus = (worn: number[]) =>
  worn.reduce((sum, id) => sum + (gear(id)?.bonuses.prayer ?? 0), 0);

/** Whether it is a spell that does damage. */
export const knowsSpell = (name: string) => !!spellByName(name);

const plain = (name: string) =>
  name
    .toLowerCase()
    .replace(/\(\d\)$/, "")
    .replace(/^divine | potion$/g, "");
function boostsFrom(names: string[], skills: Skills) {
  const boosts: Skills = { ...skills };
  for (const skill of Object.keys(boosts) as (keyof Skills)[])
    boosts[skill] = 0;
  for (const name of names) {
    const potion = Object.values(PotionMap).find(
      (potion) => plain(potion.name) === plain(name),
    );
    if (!potion) throw Error(`The calculator does not know ${name}`);
    for (const [skill, more] of Object.entries(potion.calculateFn(skills)))
      boosts[skill as keyof Skills] = Math.max(
        boosts[skill as keyof Skills],
        more,
      );
  }
  return boosts;
}

const targets = new Map<string, ReturnType<typeof getMonsters>[number]>();
export function target(name: string) {
  if (!targets.size)
    for (const monster of getMonsters())
      if (!targets.has(monster.name)) targets.set(monster.name, monster);
  const found = targets.get(name);
  if (!found) throw Error(`The calculator does not have ${name}`);
  return found;
}

/**
 * Every way to attack with a loadout, the most damage over time first. Empty if
 * its weapon cannot be used for the style.
 *
 * `slowSpell` counts a spell as an attack with the weapon's own speed, for
 * monsters that take more damage from slow weapons.
 */
export function attacks(
  fighter: Fighter,
  { worn, style, spell }: Loadout,
  monsterName: string,
  { phase, slowSpell }: { phase?: string; slowSpell?: boolean } = {},
): Attack[] {
  const base = target(monsterName);
  const monster = {
    ...base,
    inputs: {
      ...createMonsterInputs(base.id),
      monsterCurrentHp: base.skills.hp,
      ...(phase && { phase }),
    },
  };
  const equipment: Player["equipment"] = Object.fromEntries(
    ["head", "cape", "neck", "ammo", "weapon", "body"]
      .concat(["shield", "legs", "hands", "feet", "ring"])
      .map((slot) => [slot, null]),
  );
  for (const id of worn) {
    const piece = gear(id);
    if (!piece) throw Error(`The calculator does not have item ${id}`);
    equipment[piece.slot] = piece;
  }
  const { weapon } = equipment;
  const level = (skill: Skill) => fighter.levels[skill] ?? 1;
  const skills: Skills = {
    atk: level("Attack"),
    def: level("Defence"),
    hp: Math.max(10, level("Hitpoints")),
    magic: level("Magic"),
    prayer: level("Prayer"),
    ranged: level("Ranged"),
    str: level("Strength"),
    mining: level("Mining"),
    herblore: level("Herblore"),
    farming: level("Farming"),
  };
  const prayer = fighter.prayers[style];
  const prayerId = prayer && Prayer[prayer.toUpperCase().replaceAll(" ", "_")];
  if (prayer && prayerId === undefined)
    throw Error(`The calculator does not know ${prayer}`);
  const cast = spell ? spellByName(spell) : null;
  if (spell && !cast) throw Error(`The calculator does not know ${spell}`);

  const options = getCombatStylesForCategory(weapon?.category ?? "Unarmed")
    .filter(({ type }) => styleOf(type) === style)
    // A spell does the same however it is cast.
    .filter(({ stance }) => !cast || stance === "Manual Cast");
  return options
    .map((option) => {
      const player: Player = {
        style: option,
        skills,
        boosts: boostsFrom(fighter.boosts, skills),
        equipment,
        prayers: prayerId === undefined || prayerId === "" ? [] : [prayerId],
        spell: style === "magic" ? cast : null,
        buffs: {
          potions: [],
          onSlayerTask: fighter.onTask,
          inWilderness: false,
          kandarinDiary: false,
          chargeSpell: false,
          markOfDarknessSpell: fighter.markOfDarkness,
          forinthrySurge: false,
          soulreaperStacks: 0,
          baAttackerLevel: 0,
          chinchompaDistance: 4,
          usingSunfireRunes: false,
        },
      };
      Object.assign(player, calculateEquipmentBonusesFromGear(player, base));
      const speed = calculateAttackSpeed(player, base);
      player.attackSpeed =
        slowSpell && cast ? Math.max(speed, weapon?.speed ?? 0) : speed;
      const result = new PlayerVsNPCCalc(player, monster);
      const chances: number[] = [];
      for (const { name, value } of result.getDistribution().asHistogram())
        chances[Number(name)] = value;
      return {
        style,
        option: option.name,
        type: option.type!,
        speed,
        accuracy: result.getHitChance(),
        max: result.getMax(),
        average: result.getExpectedDamage(),
        chances: Array.from(chances, (chance) => chance ?? 0),
      };
    })
    .filter(({ max }) => max > 0)
    .sort((a, b) => b.average / b.speed - a.average / a.speed);
}
