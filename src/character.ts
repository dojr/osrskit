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

const fields = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const rows = (value: unknown) =>
  Array.isArray(value) ? value.map(fields) : [];
const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;
const count = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : undefined;
const oneOf = <T extends string>(value: unknown, known: Record<T, unknown>) =>
  typeof value === "string" && Object.hasOwn(known, value)
    ? (value as T)
    : undefined;

/** Turns RuneProfile's UTC timestamp (such as "2026-11-29 14:07:44.876202") into ISO UTC. */
export function readRuneProfileTime(value: unknown) {
  const raw = text(value);
  if (!raw) return undefined;
  const match = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)/.exec(raw);
  if (!match) return Number.isNaN(Date.parse(raw)) ? undefined : raw;
  const iso = `${match[1]}T${match[2]}Z`;
  return Number.isNaN(Date.parse(iso)) ? undefined : iso;
}

function readSkills(value: unknown): Skill[] {
  return rows(value).flatMap((skill) => {
    const name = text(skill.name);
    const level = count(skill.level);
    const xp = count(skill.xp);
    return name && level && xp !== undefined ? [{ name, level, xp }] : [];
  });
}

function readQuests(value: unknown): Profile["quests"] {
  const list = rows(value).flatMap((quest): Quest[] => {
    const name = text(quest.name);
    const state = oneOf(quest.state, questStates);
    if (!name || !state) return [];
    const points = count(quest.points) ?? 0;
    const type =
      quest.type === "free" || quest.type === "members" || quest.type === "mini"
        ? quest.type
        : undefined;
    return [{ name, state, points, type }];
  });
  let points = 0;
  let totalPoints = 0;
  for (const quest of list) {
    totalPoints += quest.points;
    if (quest.state === "finished") points += quest.points;
  }
  return { points, totalPoints, list };
}

function readDiaries(value: unknown): Diary[] {
  return rows(value).flatMap((diary): Diary[] => {
    const name = text(diary.area);
    if (!name) return [];
    const progress: Record<DiaryTier, DiaryTierProgress> = {
      easy: { completed: 0, total: 0 },
      medium: { completed: 0, total: 0 },
      hard: { completed: 0, total: 0 },
      elite: { completed: 0, total: 0 },
    };
    let found = false;
    for (const tier of rows(diary.tiers)) {
      const key = text(tier.tier)?.toLowerCase();
      if (!key || !Object.hasOwn(progress, key)) continue;
      const completed = count(tier.completed);
      const total = count(tier.total);
      if (completed === undefined || total === undefined) continue;
      progress[key as DiaryTier] = { completed, total };
      found = true;
    }
    return found ? [{ name, ...progress }] : [];
  });
}

function readCombatAchievements(
  tiersValue: unknown,
  pointsValue: unknown,
  tierReachedValue: unknown,
): CombatAchievements | undefined {
  const tiers = rows(tiersValue).flatMap((tier): CombatAchievementTier[] => {
    const name = text(tier.name);
    const completed = count(tier.completed);
    const total = count(tier.total);
    return name && completed !== undefined && total !== undefined
      ? [{ name, completed, total }]
      : [];
  });
  if (!tiers.length) return undefined;
  return {
    tiers,
    points: count(pointsValue),
    tierReached: text(tierReachedValue),
  };
}

function readLogItem(value: Record<string, unknown>): LogItem[] {
  const id = count(value.id);
  const name = text(value.name);
  const quantity = count(value.quantity);
  return id && name && quantity !== undefined ? [{ id, name, quantity }] : [];
}

function readCollectionLog(
  value: unknown,
  updatedAt?: string,
): CollectionLog | undefined {
  const log = fields(value);
  const obtained = count(log.obtained);
  const total = count(log.total);
  const rawTabs = rows(log.tabs);
  const synced =
    (obtained ?? 0) > 0 ||
    rawTabs.some((tab) =>
      rows(tab.pages).some(
        (page) =>
          rows(page.items).some((item) => (count(item.quantity) ?? 0) > 0) ||
          rows(page.counters).some(
            (counter) => count(counter.value) !== undefined,
          ),
      ),
    );
  const tabs = rawTabs.flatMap((tab) => {
    const name = text(tab.name);
    const entries = rows(tab.pages).flatMap((page): LogEntry[] => {
      const pageName = text(page.name);
      if (!pageName) return [];
      const items = rows(page.items).flatMap(readLogItem);
      const counts = rows(page.counters).flatMap((counter) => {
        const label = text(counter.label);
        const total = count(counter.value);
        return label && total !== undefined
          ? [{ name: label, count: total }]
          : [];
      });
      return [
        {
          name: pageName,
          observed: synced && items.length > 0,
          updatedAt,
          counts,
          items,
        },
      ];
    });
    return name && entries.length ? [{ name, entries }] : [];
  });
  return tabs.length ? { updatedAt, obtained, total, tabs } : undefined;
}

/** Reads what RuneProfile's `/v1/accounts/{name}/full` endpoint answers. */
export function readRuneProfile(answer: unknown): Profile {
  const data = fields(answer);
  const username = text(data.username);
  if (!username) throw Error("RuneProfile answered something else");
  const updatedAt = readRuneProfileTime(data.updatedAt);
  const account = oneOf(fields(data.accountType).key, accountTypes);
  return {
    username,
    updatedAt,
    account,
    clan: text(data.clan),
    groupName: text(data.groupName),
    skills: readSkills(data.skills),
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
