/**
 * What a character has done: levels, quests and diaries. They come from the API
 * of RuneProfile, which has them for players who use its RuneLite plugin.
 * https://runeprofile.com
 */
import type { Skill } from "./item-facts.ts";

const api = "https://api.runeprofile.com/v1/accounts/";

export const tiers = ["Easy", "Medium", "Hard", "Elite"] as const;
export type Tier = (typeof tiers)[number];

export type AccountFacts = {
  ultimate: boolean;
  /** When RuneProfile last heard from the player's plugin. */
  updatedAt: string;
  levels: Partial<Record<Skill, number>>;
  /** Names of the quests and miniquests that are finished. */
  quests: string[];
  /** Tiers that are finished, by the name of the diary. */
  diaries: Record<string, Tier[]>;
};

type Skills = { data: { name: string; level: number }[] };
type Quests = { data: { name: string; state: string }[] };
type Diaries = {
  data: {
    area: string;
    tiers: { tier: string; completed: number; total: number }[];
  }[];
};
type Account = { accountType: { key: string }; updatedAt: string };

/** Turns RuneProfile's answers into what the planner asks about. */
export function readAccount(
  account: Account,
  skills: Skills,
  quests: Quests,
  diaries: Diaries,
): AccountFacts {
  return {
    ultimate: account.accountType.key === "ultimate_ironman",
    // It is in UTC, but does not say so.
    updatedAt: /Z|[+-]\d\d:?\d\d$/.test(account.updatedAt)
      ? account.updatedAt
      : account.updatedAt.replace(" ", "T") + "Z",
    levels: Object.fromEntries(
      skills.data.map(({ name, level }) => [name, level]),
    ),
    quests: quests.data
      .filter(({ state }) => state === "finished")
      .map(({ name }) => name),
    diaries: Object.fromEntries(
      diaries.data.map(({ area, tiers: list }) => [
        area,
        list
          .filter(({ completed, total }) => total > 0 && completed >= total)
          .map(({ tier }) => tier as Tier),
      ]),
    ),
  };
}

/** Looks up a character. Nothing if RuneProfile does not know them. */
export async function loadAccount(name: string, signal?: AbortSignal) {
  const base = api + encodeURIComponent(name);
  const get = async <Answer>(path: string) => {
    const response = await fetch(base + path, { signal });
    if (response.status === 404) return;
    if (!response.ok) throw Error("RuneProfile answered " + response.status);
    return (await response.json()) as Answer;
  };
  const [account, skills, quests, diaries] = await Promise.all([
    get<Account>(""),
    get<Skills>("/skills"),
    get<Quests>("/quests"),
    get<Diaries>("/achievement-diaries"),
  ]);
  if (!account || !skills || !quests || !diaries) return;
  return readAccount(account, skills, quests, diaries);
}
