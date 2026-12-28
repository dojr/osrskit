/** The parts of the wiki's calculator that src/damage.ts uses. */
export type Bonuses = {
  bonuses: Record<"str" | "ranged_str" | "magic_str" | "prayer", number>;
  offensive: Record<string, number>;
  defensive: Record<string, number>;
};
export type Piece = Bonuses & {
  id: number;
  name: string;
  version: string;
  slot: string;
  speed: number;
  category: string;
  isTwoHanded: boolean;
};
export type CombatStyle = {
  name: string;
  type: "stab" | "slash" | "crush" | "magic" | "ranged" | null;
  stance: string | null;
};
export type Spell = { name: string; max_hit: number; spellbook: string };
export type Skills = Record<
  | "atk"
  | "def"
  | "hp"
  | "magic"
  | "prayer"
  | "ranged"
  | "str"
  | "mining"
  | "herblore"
  | "farming",
  number
>;
export type Player = Partial<Bonuses> & {
  style: CombatStyle;
  skills: Skills;
  boosts: Skills;
  equipment: Record<string, Piece | null>;
  attackSpeed?: number;
  prayers: number[];
  buffs: Record<string, unknown>;
  spell: Spell | null;
};
export type Monster = { id: number; name: string; skills: { hp: number } };
type MonsterInputs = { monsterCurrentHp: number; phase?: string };

export class PlayerVsNPCCalc {
  constructor(player: Player, monster: Monster & { inputs: MonsterInputs });
  getHitChance(): number;
  getMax(): number;
  getExpectedDamage(): number;
  getDistribution(): { asHistogram(): { name: string; value: number }[] };
}
export const availableEquipment: Piece[];
export const getCanonicalItemId: (id: number) => number;
export const calculateAttackSpeed: (
  player: Player,
  monster: Pick<Monster, "id">,
) => number;
export const calculateEquipmentBonusesFromGear: (
  player: Player,
  monster: Pick<Monster, "id">,
) => Bonuses;
export const getMonsters: () => Monster[];
export const createMonsterInputs: (id: number) => MonsterInputs;
export const spellByName: (name: string) => Spell | null;
export const getCombatStylesForCategory: (category: string) => CombatStyle[];
export const PotionMap: Record<
  string,
  { name: string; calculateFn: (skills: Skills) => Partial<Skills> }
>;
export const Prayer: Record<string, number>;
