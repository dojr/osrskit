import type { Skill } from "@osrskit/game-data/item-facts";
import {
  diaryTierDone,
  diaryTiers,
  levelForXp,
  type DiaryTier,
  type Profile,
} from "../character/character.ts";

/** What a character has done, as far as the planner asks about it. */
export type AccountFacts = {
  ultimate: boolean;
  /** When RuneProfile last heard from the player's plugin. */
  updatedAt?: string;
  levels: Partial<Record<Skill, number>>;
  xp: Partial<Record<Skill, number>>;
  /** Names of the quests and miniquests that are finished. */
  quests: string[];
  /** Tiers that are finished, by the name of the diary. */
  diaries: Record<string, DiaryTier[]>;
};

export const accountFacts = ({
  account,
  updatedAt,
  skills,
  quests,
  diaries,
}: Profile): AccountFacts => ({
  ultimate: account === "ultimate_ironman",
  updatedAt,
  levels: Object.fromEntries(skills.map(({ name, level }) => [name, level])),
  xp: Object.fromEntries(skills.map(({ name, xp }) => [name, xp])),
  quests: quests.list
    .filter(({ state }) => state === "finished")
    .map(({ name }) => name),
  diaries: Object.fromEntries(
    diaries.map((diary) => [
      diary.name,
      diaryTiers.filter((tier) => diaryTierDone(diary[tier])),
    ]),
  ),
});

/** The character once they have this much more, with the levels it gives. */
export function withExperience(
  account: AccountFacts,
  gained: { skill: Skill; amount: number }[],
): AccountFacts {
  const xp = { ...account.xp };
  const levels = { ...account.levels };
  for (const { skill, amount } of gained) {
    const before = xp[skill];
    // Without what they have now, nobody knows which level it gives.
    if (before === undefined) continue;
    const after = before + amount;
    xp[skill] = after;
    levels[skill] = Math.max(levels[skill] ?? 1, levelForXp(after));
  }
  return { ...account, levels, xp };
}

/** What something takes that not every character has. */
export type Needs = {
  levels?: Partial<Record<Skill, number>>;
  quests?: string[];
  diaries?: [area: string, tier: DiaryTier][];
};

/** What a character lacks for something, to go after "needs". */
export const unmet = (
  { levels = {}, quests = [], diaries = [] }: Needs,
  account: AccountFacts,
): { code: "level" | "quest" | "diary"; what: string }[] => [
  ...Object.entries(levels).flatMap(([skill, level]) => {
    const has = account.levels[skill as Skill] ?? 1;
    return has < level
      ? [
          {
            code: "level" as const,
            what: `${level} ${skill}, and it is ${has}`,
          },
        ]
      : [];
  }),
  ...quests
    .filter((quest) => !account.quests.includes(quest))
    .map((quest) => ({
      code: "quest" as const,
      what: `${quest} to be finished`,
    })),
  ...diaries
    .filter(([area, tier]) => !account.diaries[area]?.includes(tier))
    .map(([area, tier]) => ({
      code: "diary" as const,
      what: `the ${tier} ${area} diary`,
    })),
];
