import { z } from "zod";

/** A character's RuneProfile data: levels, quests, diaries, combat achievements and collection log. */
export type Profile = {
  username: string;
  /** UTC ISO timestamp when RuneProfile last heard from the player's plugin. */
  updatedAt?: string;
  account?: AccountType;
  clan?: string;
  groupName?: string;
  skills: Skill[];
  quests: { points: number; totalPoints: number; list: Quest[] };
  diaries: Diary[];
  combatAchievements?: CombatAchievements;
  log?: CollectionLog;
};

export const accountTypes = {
  normal: "Regular",
  ironman: "Ironman",
  ultimate_ironman: "Ultimate Ironman",
  hardcore_ironman: "Hardcore Ironman",
  group_ironman: "Group Ironman",
  hardcore_group_ironman: "Hardcore Group Ironman",
  unranked_group_ironman: "Unranked Group Ironman",
};
export type AccountType = keyof typeof accountTypes;

export type Skill = { name: string; level: number; xp: number };

export const questStates = {
  in_progress: "In progress",
  not_started: "Not started",
  finished: "Finished",
};
export type QuestState = keyof typeof questStates;
export type QuestType = "free" | "members" | "mini";
export type Quest = {
  name: string;
  state: QuestState;
  points: number;
  type?: QuestType;
};

export const diaryTiers = ["easy", "medium", "hard", "elite"] as const;
export type DiaryTier = (typeof diaryTiers)[number];
export type DiaryTierProgress = { completed: number; total: number };
export type Diary = { name: string } & Record<DiaryTier, DiaryTierProgress>;

export const diaryTierDone = ({ completed, total }: DiaryTierProgress) =>
  total > 0 && completed >= total;

export const diaryDone = (diary: Diary) =>
  diaryTiers.every((tier) => diaryTierDone(diary[tier]));

export type CombatAchievementTier = {
  name: string;
  completed: number;
  total: number;
};
export type CombatAchievements = {
  tiers: CombatAchievementTier[];
  points?: number;
  tierReached?: string;
};

export type LogItem = { id: number; name: string; quantity: number };
export type LogEntry = {
  name: string;
  /** False until any item or kill count has been recorded for the log. */
  observed: boolean;
  updatedAt?: string;
  counts: { name: string; count: number }[];
  /** In the order of the page. Quantity 0 is not obtained. */
  items: LogItem[];
};
export type CollectionLog = {
  updatedAt?: string;
  /** The game's own counts of different items. */
  obtained?: number;
  total?: number;
  tabs: { name: string; entries: LogEntry[] }[];
};

/**
 * Splits a storage export's character name from a special game mode suffix,
 * such as "Zezima (Deadman)".
 */
export function splitCharacterMode(name: string): {
  name: string;
  mode?: string;
} {
  const match = /^(.+) \(([^)]+)\)$/.exec(name.trim());
  return match ? { name: match[1], mode: match[2] } : { name: name.trim() };
}

// ---------- Reading RuneProfile responses ----------

const nonEmptyText = z.string().trim().min(1);
const nonNegativeInt = z.int().min(0);
const positiveInt = z.int().positive();
const accountTypeSchema = z.enum(
  Object.keys(accountTypes) as [AccountType, ...AccountType[]],
);
const questStateSchema = z.enum(
  Object.keys(questStates) as [QuestState, ...QuestState[]],
);
const questTypeSchema = z.enum(["free", "members", "mini"]);

const rawSkillSchema = z.object({
  name: nonEmptyText,
  level: positiveInt,
  xp: nonNegativeInt,
});
const rawQuestSchema = z.object({
  name: nonEmptyText,
  state: questStateSchema,
  points: nonNegativeInt.catch(0),
  type: questTypeSchema.optional().catch(undefined),
});
const rawDiaryTierSchema = z.object({
  tier: nonEmptyText.transform((s) => s.toLowerCase()).pipe(z.enum(diaryTiers)),
  completed: nonNegativeInt,
  total: nonNegativeInt,
});
const rawDiarySchema = z.object({
  area: nonEmptyText,
  tiers: z.array(z.unknown()).catch([]),
});
const rawCombatTierSchema = z.object({
  name: nonEmptyText,
  completed: nonNegativeInt,
  total: nonNegativeInt,
});
const rawLogItemSchema = z.object({
  id: positiveInt,
  name: nonEmptyText,
  quantity: nonNegativeInt,
});
const rawLogCounterSchema = z.object({
  label: nonEmptyText,
  value: nonNegativeInt,
});
const rawLogPageSchema = z.object({
  name: nonEmptyText,
  items: z.array(z.unknown()).catch([]),
  counters: z.array(z.unknown()).catch([]),
});
const rawLogTabSchema = z.object({
  name: nonEmptyText,
  pages: z.array(z.unknown()).catch([]),
});
const rawCollectionLogSchema = z.object({
  obtained: nonNegativeInt.optional().catch(undefined),
  total: nonNegativeInt.optional().catch(undefined),
  tabs: z.array(z.unknown()).catch([]),
});
const rawProfileSchema = z.object({
  username: nonEmptyText,
  updatedAt: z.unknown().optional(),
  accountType: z.object({ key: accountTypeSchema }).optional().catch(undefined),
  clan: nonEmptyText.optional().catch(undefined),
  groupName: nonEmptyText.optional().catch(undefined),
  skills: z.array(z.unknown()).catch([]),
  quests: z.array(z.unknown()).catch([]),
  achievementDiaries: z.array(z.unknown()).catch([]),
  combatAchievements: z.array(z.unknown()).catch([]),
  combatAchievementPoints: nonNegativeInt.optional().catch(undefined),
  combatAchievementTierReached: nonEmptyText.optional().catch(undefined),
  collectionLog: z.unknown().optional(),
});

function parseList<T>(schema: z.ZodType<T>, items: unknown[]): T[] {
  const result: T[] = [];
  for (const item of items) {
    const parsed = schema.safeParse(item);
    if (parsed.success) result.push(parsed.data);
  }
  return result;
}

/** Turns RuneProfile's UTC timestamp (such as "2026-11-29 14:07:44.876202") into ISO UTC. */
export function readRuneProfileTime(value: unknown) {
  const parsed = nonEmptyText.safeParse(value);
  if (!parsed.success) return undefined;
  const raw = parsed.data;
  const match = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)/.exec(raw);
  if (!match) return Number.isNaN(Date.parse(raw)) ? undefined : raw;
  const iso = `${match[1]}T${match[2]}Z`;
  return Number.isNaN(Date.parse(iso)) ? undefined : iso;
}

function readQuests(items: unknown[]): Profile["quests"] {
  const list = parseList(rawQuestSchema, items);
  let points = 0;
  let totalPoints = 0;
  for (const quest of list) {
    totalPoints += quest.points;
    if (quest.state === "finished") points += quest.points;
  }
  return { points, totalPoints, list };
}

function readDiaries(items: unknown[]): Diary[] {
  return parseList(rawDiarySchema, items).flatMap((diary): Diary[] => {
    const progress: Record<DiaryTier, DiaryTierProgress> = {
      easy: { completed: 0, total: 0 },
      medium: { completed: 0, total: 0 },
      hard: { completed: 0, total: 0 },
      elite: { completed: 0, total: 0 },
    };
    const tiers = parseList(rawDiaryTierSchema, diary.tiers);
    if (!tiers.length) return [];
    for (const { tier, completed, total } of tiers)
      progress[tier] = { completed, total };
    return [{ name: diary.area, ...progress }];
  });
}

function readCombatAchievements(
  tiersValue: unknown[],
  points?: number,
  tierReached?: string,
): CombatAchievements | undefined {
  const tiers = parseList(rawCombatTierSchema, tiersValue);
  if (!tiers.length) return undefined;
  return { tiers, points, tierReached };
}

function readCollectionLog(
  value: unknown,
  updatedAt?: string,
): CollectionLog | undefined {
  const parsed = rawCollectionLogSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { obtained, total, tabs: rawTabs } = parsed.data;
  const parsedTabs = parseList(rawLogTabSchema, rawTabs).map((tab) => ({
    name: tab.name,
    pages: parseList(rawLogPageSchema, tab.pages).map((page) => ({
      name: page.name,
      items: parseList(rawLogItemSchema, page.items),
      counts: parseList(rawLogCounterSchema, page.counters).map(
        ({ label, value }) => ({ name: label, count: value }),
      ),
    })),
  }));
  const synced =
    (obtained ?? 0) > 0 ||
    parsedTabs.some((tab) =>
      tab.pages.some(
        (page) =>
          page.items.some((item) => item.quantity > 0) ||
          page.counts.length > 0,
      ),
    );
  const tabs = parsedTabs.flatMap((tab) => {
    const entries: LogEntry[] = tab.pages.map((page) => ({
      name: page.name,
      observed: synced && page.items.length > 0,
      updatedAt,
      counts: page.counts,
      items: page.items,
    }));
    return entries.length ? [{ name: tab.name, entries }] : [];
  });
  return tabs.length ? { updatedAt, obtained, total, tabs } : undefined;
}

/** Reads what RuneProfile's `/v1/accounts/{name}/full` endpoint answers. */
export function readRuneProfile(answer: unknown): Profile {
  const parsed = rawProfileSchema.safeParse(answer);
  if (!parsed.success) throw Error("RuneProfile answered something else");
  const data = parsed.data;
  const updatedAt = readRuneProfileTime(data.updatedAt);
  return {
    username: data.username,
    updatedAt,
    account: data.accountType?.key,
    clan: data.clan,
    groupName: data.groupName,
    skills: parseList(rawSkillSchema, data.skills),
    quests: readQuests(data.quests),
    diaries: readDiaries(data.achievementDiaries),
    combatAchievements: readCombatAchievements(
      data.combatAchievements,
      data.combatAchievementPoints,
      data.combatAchievementTierReached,
    ),
    log: readCollectionLog(data.collectionLog, updatedAt),
  };
}

// ---------- Skills ----------

/** The order of the game's skills tab, reading across each row of three. */
export const skillOrder = [
  ...["Attack", "Hitpoints", "Mining"],
  ...["Strength", "Agility", "Smithing"],
  ...["Defence", "Herblore", "Fishing"],
  ...["Ranged", "Thieving", "Cooking"],
  ...["Prayer", "Crafting", "Firemaking"],
  ...["Magic", "Fletching", "Woodcutting"],
  ...["Runecraft", "Slayer", "Farming"],
  ...["Construction", "Hunter", "Sailing"],
] as const;

const orderOf = new Map<string, number>(
  skillOrder.map((name, index) => [name, index]),
);

export const sortSkills = (skills: Skill[]) =>
  [...skills].sort(
    (a, b) =>
      (orderOf.get(a.name) ?? 99) - (orderOf.get(b.name) ?? 99) ||
      a.name.localeCompare(b.name),
  );

export const maxLevel = 99;

/** Experience needed for a level, from the game's standard table. */
const xpTable = [0];
for (let level = 1, points = 0; level < maxLevel; level++) {
  points += Math.floor(level + 300 * 2 ** (level / 7));
  xpTable.push(Math.floor(points / 4));
}

export const xpForLevel = (level: number) =>
  xpTable[Math.max(1, Math.min(maxLevel, level)) - 1];

export const levelForXp = (xp: number) =>
  xpTable.findLastIndex((needed) => xp >= needed) + 1;

/** Progress toward the next level, or nothing once at 99. */
export function nextLevel({ level, xp }: Pick<Skill, "level" | "xp">) {
  if (level >= maxLevel) return;
  const start = xpForLevel(level);
  const goal = xpForLevel(level + 1);
  const gained = Math.max(0, Math.min(goal - start, xp - start));
  return {
    left: Math.max(0, goal - xp),
    fraction: gained / (goal - start),
  };
}

export const totalLevel = (skills: Skill[]) =>
  skills.reduce((total, { level }) => total + level, 0);

export const totalXp = (skills: Skill[]) =>
  skills.reduce((total, { xp }) => total + xp, 0);

/** Combat level from the seven combat skills, or nothing if any is missing. */
export function combatLevel(skills: Skill[]) {
  const levels = new Map(skills.map(({ name, level }) => [name, level]));
  const of = (name: string) => levels.get(name) ?? NaN;
  const base = of("Defence") + of("Hitpoints") + Math.floor(of("Prayer") / 2);
  const best = Math.max(
    of("Attack") + of("Strength"),
    Math.floor(of("Ranged") * 1.5),
    Math.floor(of("Magic") * 1.5),
  );
  // In whole numbers until the end, as 0.325 has no exact binary value.
  return Math.floor((base * 10 + best * 13) / 40) || undefined;
}

// ---------- Collection log ----------

export const obtainedOf = ({ items }: LogEntry) =>
  items.filter(({ quantity }) => quantity > 0).length;

/**
 * How many different items are in the log. Only the game knows until every page
 * was read, as some items are on several.
 */
export function logProgress({ obtained, total, tabs }: CollectionLog) {
  if (obtained !== undefined && total !== undefined) return { obtained, total };
  const entries = tabs.flatMap(({ entries }) => entries);
  if (!entries.length || entries.some(({ observed }) => !observed)) return;
  const items = entries.flatMap(({ items }) => items);
  return {
    obtained: new Set(
      items.filter(({ quantity }) => quantity > 0).map(({ id }) => id),
    ).size,
    total: new Set(items.map(({ id }) => id)).size,
  };
}

export type LogPage = LogEntry & { tab: string };

/** Every page with the name of its tab, as pages are searched all at once. */
export const logPages = ({ tabs }: CollectionLog): LogPage[] =>
  tabs.flatMap(({ name: tab, entries }) =>
    entries.map((entry) => ({ ...entry, tab })),
  );

export const isComplete = (entry: LogEntry) =>
  entry.observed && obtainedOf(entry) === entry.items.length;

/**
 * The pages that match a search, with the items that do. A page that matches by
 * its own name has all of its items. `missing` leaves out what was obtained.
 * `term` is in lower case.
 */
export function searchLog(pages: LogPage[], term: string, missing: boolean) {
  const matches = (name: string) => name.toLowerCase().includes(term);
  return pages.flatMap((page) => {
    if (missing && isComplete(page)) return [];
    const named = matches(page.name);
    const items = page.items.filter(
      ({ id, name, quantity }) =>
        (named || matches(name) || String(id) === term) &&
        !(missing && quantity),
    );
    return items.length || (named && !page.observed) ? [{ page, items }] : [];
  });
}
