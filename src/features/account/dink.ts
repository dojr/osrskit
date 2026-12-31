// What the Dink plugin sends, as in its docs/json-examples.md, and the settings
// that it can import.

import type { ShotKind } from "../screenshots/shot-kinds.ts";

/** How many characters of an account can have a webhook. */
export const maxWebhooks = 3;
/** How many pictures Dink can add to an account. */
export const maxSent = 300;

export type DinkEvent = {
  kind: ShotKind;
  title: string;
  number: number | null;
  value: number | null;
  tier: string | null;
};
export type DinkMessage = {
  /** Who was playing. */
  player: string;
  /** Dink's ID for them, which stays the same when their name changes. */
  account?: string;
  /** What it is a picture of. Empty for anything that is not kept. */
  events: DinkEvent[];
};

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) =>
  typeof value === "string" ? value.trim().slice(0, 120) : "";
const count = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : null;
/** "GRANDMASTER" as "Grandmaster". */
const tierName = (value: unknown) => {
  const name = text(value);
  return name ? name[0].toUpperCase() + name.slice(1).toLowerCase() : null;
};

/** The stack that is worth the most, as one picture is not listed for each. */
function bestDrop(items: unknown) {
  let best: { title: string; number: number; value: number } | undefined;
  for (const item of Array.isArray(items) ? items : []) {
    if (!isObject(item) || !text(item.name)) continue;
    const number = count(item.quantity) ?? 1;
    const value = count(number * (count(item.priceEach) ?? 0)) ?? 0;
    if (!best || value > best.value)
      best = { title: text(item.name), number, value };
  }
  return best;
}

function levels({ levelledSkills, combatLevel }: Json) {
  const skills = Object.entries(
    isObject(levelledSkills) ? levelledSkills : {},
  ).map(([skill, level]) => ({ title: text(skill), number: count(level) }));
  // On its own, as it mostly goes up together with a skill.
  if (!skills.length && isObject(combatLevel) && combatLevel.increased === true)
    skills.push({ title: "Combat", number: count(combatLevel.value) });
  return skills.filter(({ number }) => number !== null);
}

type Found = Partial<Omit<DinkEvent, "kind">> & { title: string };
type Read = [ShotKind, Found[]];
const readers: Record<string, (extra: Json) => Read> = {
  LEVEL: (extra) => ["level", levels(extra)],
  COLLECTION: ({ itemName, price }) => [
    "collection",
    [{ title: text(itemName), value: count(price) }],
  ],
  PET: ({ petName }) => ["pet", [{ title: text(petName) || "Pet" }]],
  QUEST: ({ questName }) => ["quest", [{ title: text(questName) }]],
  CLUE: ({ clueType, numberCompleted }) => [
    "clue",
    [{ title: text(clueType), number: count(numberCompleted) }],
  ],
  KILL_COUNT: ({ boss, count: kills }) => [
    "boss",
    [{ title: text(boss), number: count(kills) }],
  ],
  LOOT: ({ items }) => {
    const best = bestDrop(items);
    return ["drop", best ? [best] : []];
  },
  DEATH: ({ valueLost }) => [
    "death",
    [{ title: "Death", value: count(valueLost) }],
  ],
  COMBAT_ACHIEVEMENT: ({ task, tier }) => [
    "combat-task",
    [{ title: text(task), tier: tierName(tier) }],
  ],
  ACHIEVEMENT_DIARY: ({ area, difficulty }) => [
    "diary",
    [{ title: text(area), tier: tierName(difficulty) }],
  ],
};

/** Reads what Dink sent, or nothing if it is something else. */
export function readDink(payload: string): DinkMessage | undefined {
  let message: unknown;
  try {
    message = JSON.parse(payload);
  } catch {
    return;
  }
  if (!isObject(message)) return;
  const { type, playerName, dinkAccountHash, seasonalWorld, extra } = message;
  // The game has spaces in names that do not break.
  const player = text(playerName).replaceAll("\u00a0", " ");
  if (!player || typeof type !== "string") return;
  // Special worlds have their own characters here, and it does not say which.
  const read =
    seasonalWorld !== true && Object.hasOwn(readers, type)
      ? readers[type]
      : undefined;
  const nothing: Read = ["other", []];
  const [kind, found] = read?.(isObject(extra) ? extra : {}) ?? nothing;
  return {
    player,
    account: text(dinkAccountHash) || undefined,
    events: found
      .filter(({ title }) => title)
      .map((event) => ({
        kind,
        number: null,
        value: null,
        tier: null,
        ...event,
      })),
  };
}

/** The time on a clock there, as RuneLite writes it in its file names. */
export const timeIn = (zone: string, time: number) =>
  // Sweden writes it like that already.
  new Date(time).toLocaleString("sv-SE", { timeZone: zone }).replace(" ", "T");

export function isZone(zone: string) {
  try {
    return !!new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    return false;
  }
}

/**
 * Settings for `::dinkimport`, which turn on what is worth a picture. The names
 * are the keys in Dink's DinkPluginConfig. It adds the link to those it has.
 */
export const dinkSettings = (url: string) =>
  JSON.stringify({
    discordWebhook: url,
    chatPrivacy: "HIDE_ALL",
    levelEnabled: true,
    levelMinValue: 99,
    levelNotifyVirtual: false,
    collectionLogEnabled: true,
    petEnabled: true,
    questEnabled: true,
    combatTaskEnabled: true,
    combatTaskMinTier: "MASTER",
    diaryEnabled: true,
    diaryMinDifficulty: "ELITE",
    lootEnabled: true,
    minLootValue: 1_000_000,
    deathEnabled: true,
    deathMinValue: 1_000_000,
  });
