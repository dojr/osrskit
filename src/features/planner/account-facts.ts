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
