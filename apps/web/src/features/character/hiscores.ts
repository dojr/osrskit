// What the game's own hiscores are asked for. They say which skills are at 99, and
// prove that a character is someone's: they gain a little XP in two skills that the
// site picks, and the hiscores then have to show just that.
import { z } from "zod";
import { playerNameSchema } from "../../shared/schemas.ts";

/** XP by skill, only for those that they are ranked in. */
export type SkillXp = Record<string, number>;

const hiscoresSchema = z.object({
  name: z.string(),
  skills: z.array(z.unknown()),
});
const hiscoresSkillSchema = z.object({
  name: z.string().refine((name) => name !== "Overall"),
  xp: z.number().min(0),
});

/** Reads the hiscores' answer for a player. */
export function readHiscores(answer: unknown) {
  const parsed = hiscoresSchema.safeParse(answer);
  if (!parsed.success) throw Error("The hiscores answered something else");
  const { name, skills } = parsed.data;
  const xp: SkillXp = {};
  for (const raw of skills) {
    const skill = hiscoresSkillSchema.safeParse(raw);
    if (skill.success) xp[skill.data.name] = skill.data.xp;
  }
  return { name, xp };
}

const skills = [
  ...["Attack", "Strength", "Defence", "Ranged", "Prayer", "Magic"],
  ...["Runecraft", "Hitpoints", "Crafting", "Mining", "Smithing", "Fishing"],
  ...["Cooking", "Firemaking", "Woodcutting", "Agility", "Herblore"],
  ...["Thieving", "Fletching", "Slayer", "Farming", "Construction", "Hunter"],
];
/** When Sailing came out. Until then, it took one 99 less. */
const sailing = "2025-11-19";
/** All the skills there were on a day. */
export const skillsAt = (date: string) =>
  date < sailing ? skills : [...skills, "Sailing"];
const xpFor99 = 13_034_431;
/** The skills that are at 99. */
export const skillsAt99 = (xp: SkillXp) =>
  Object.keys(xp).filter((skill) => xp[skill] >= xpFor99);

/** A 99, and the time that it was in. */
export type Found99 = { skill: string; from: string; to: string };
/** Any longer and it is not known well enough to be in a month. */
const longest = 31 * 86_400_000;
const womListSchema = z.array(z.unknown());
const womAchievementSchema = z.object({
  name: z.string(),
  threshold: z.literal(xpFor99),
  // Also rejects those that they had before it knew them.
  accuracy: z.number().min(0).max(longest),
  createdAt: z.string(),
});

/**
 * Reads the 99s from what Wise Old Man answers. It looks at someone's XP every now
 * and then, so all it knows is that one was between two of those times.
 */
export function readFound99s(answer: unknown): Found99[] {
  const parsed = womListSchema.safeParse(answer);
  if (!parsed.success) throw Error("Wise Old Man answered something else");
  return parsed.data.flatMap((raw) => {
    const achievement = womAchievementSchema.safeParse(raw);
    if (!achievement.success) return [];
    const { name, accuracy, createdAt } = achievement.data;
    const to = Date.parse(createdAt);
    if (!(to > 0)) return [];
    const skill = name.replace(/^99 /, "").replace("Runecrafting", "Runecraft");
    if (!skillsAt("9999").includes(skill)) return [];
    const iso = (time: number) => new Date(time).toISOString();
    return [{ skill, from: iso(to - accuracy), to: iso(to) }];
  });
}

const runeProfileActivitiesSchema = z.object({
  activities: z.array(z.unknown()),
});
const maxedActivitySchema = z.object({
  type: z.literal("maxed"),
  createdAt: z.string(),
});

/** Reads when someone maxed from what RuneProfile answers, which is in UTC. */
export function readMaxed(answer: unknown) {
  const parsed = runeProfileActivitiesSchema.safeParse(answer);
  if (!parsed.success) throw Error("RuneProfile answered something else");
  return parsed.data.activities.flatMap((raw) => {
    const activity = maxedActivitySchema.safeParse(raw);
    if (!activity.success) return [];
    // Such as "2026-12-27 16:33:30.796169".
    const [when] =
      /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d/.exec(activity.data.createdAt) ?? [];
    return when ? [when.replace(" ", "T") + "Z"] : [];
  });
}

/** Those that anyone can train for a moment without gaining XP in another. */
const easy = [
  ...["Agility", "Cooking", "Firemaking", "Fishing", "Fletching"],
  ...["Mining", "Prayer", "Thieving", "Woodcutting"],
];
/** Nobody can gain more than this in a skill. */
const mostXp = 200_000_000;

/** Two skills to gain XP in, or nothing if they are not ranked in enough. */
export function pickSkills(xp: SkillXp, random = Math.random) {
  const left = easy.filter((skill) => xp[skill] < mostXp);
  if (left.length < 2) return;
  const take = () => left.splice(Math.floor(random() * left.length), 1)[0];
  return [take(), take()].sort();
}

/**
 * More than doing something a few times gives. Someone who is just playing soon
 * has more, so their XP cannot pass for the proof of somebody else.
 */
const aLittle = 2_000;

export type Gained =
  | { result: "proved" }
  /** Nothing is wrong yet, but there is none in these. */
  | { result: "missing"; skills: string[] }
  /** These are not what was asked for. */
  | { result: "others"; skills: string[] }
  | { result: "too-much"; skills: string[] };
/** Whether they gained XP in these skills, only a little and in no others. */
export function compareXp(
  skills: string[],
  before: SkillXp,
  after: SkillXp,
): Gained {
  // Being ranked for the first time is a gain too.
  const gain = (skill: string) => (after[skill] ?? 0) - (before[skill] ?? 0);
  const others = Object.keys(after).filter(
    (skill) => !skills.includes(skill) && gain(skill) !== 0,
  );
  if (others.length) return { result: "others", skills: others };
  const much = skills.filter((skill) => gain(skill) > aLittle);
  if (much.length) return { result: "too-much", skills: much };
  const missing = skills.filter((skill) => gain(skill) <= 0);
  return missing.length
    ? { result: "missing", skills: missing }
    : { result: "proved" };
}

/** Names of the main game, as special worlds have hiscores of their own. */
export const isPlayerName = (name: string) =>
  playerNameSchema.safeParse(name).success;
