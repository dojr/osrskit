import type { Skill } from "../../shared/item-facts.ts";
import {
  diaryTierDone,
  diaryTiers,
  type DiaryTier,
  type Profile,
} from "../character/character.ts";

/** What a character has done, as far as the planner asks about it. */
export type AccountFacts = {
  ultimate: boolean;
  /** When RuneProfile last heard from the player's plugin. */
  updatedAt?: string;
  levels: Partial<Record<Skill, number>>;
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
