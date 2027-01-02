import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PaneHeading } from "../../shared/shell";
import { RelativeAge } from "../../shared/relative-time";
import { fmt } from "../storage/storage";
import {
  accountTypes,
  combatLevel,
  diaryDone,
  diaryTierDone,
  diaryTiers,
  logProgress,
  maxLevel,
  totalLevel,
  totalXp,
  type Diary,
  type Profile,
} from "./character";

export const characterTabs = {
  overview: "Overview",
  skills: "Skills",
  quests: "Quests",
  diaries: "Diaries",
};
export type CharacterTab = keyof typeof characterTabs;

export const outOf = (done: number, all: number) => fmt(done) + "/" + fmt(all);

/** A thin green bar, for what is said in numbers beside it. */
export const ProgressBar = ({
  value,
  max = 1,
}: {
  value: number;
  max?: number;
}) => (
  <div className="character-bar" aria-hidden>
    <Progress
      value={value}
      max={max}
      color="green"
      style={{ height: "calc(8 * var(--osrs-px))" }}
    />
  </div>
);

export const countTiers = (diaries: Diary[]) =>
  diaries.reduce(
    (total, diary) =>
      total + diaryTiers.filter((tier) => diaryTierDone(diary[tier])).length,
    0,
  );

/** Something about the character in short, with a link to the rest. */
function Tile({
  title,
  character,
  tab,
  to,
  progress,
  children,
}: {
  title: string;
  character?: string;
  tab?: CharacterTab;
  to?: "/collection-log";
  progress?: { done: number; all: number };
  children?: ReactNode;
}) {
  const content = (
    <>
      <h2 className="osrs-text-bold">{title}</h2>
      {progress && <b>{outOf(progress.done, progress.all)}</b>}
      {children}
      {progress && <ProgressBar value={progress.done} max={progress.all} />}
    </>
  );
  if (tab) {
    return (
      <Link
        className="character-tile"
        to="/character"
        search={{ character, tab }}
      >
        {content}
      </Link>
    );
  }
  if (to) {
    return (
      <Link className="character-tile" to={to} search={{ character }}>
        {content}
      </Link>
    );
  }
  return <div className="character-tile">{content}</div>;
}

export function CharacterOverview({
  profile,
  requested,
}: {
  profile: Profile;
  requested?: string;
}) {
  const {
    username,
    updatedAt,
    account,
    clan,
    groupName,
    skills,
    quests,
    diaries,
    combatAchievements,
    log,
  } = profile;
  const combat = skills.length ? combatLevel(skills) : undefined;
  const finished = quests.list.filter(({ state }) => state === "finished");
  const logged = log && logProgress(log);
  const caDone =
    combatAchievements?.tiers.reduce(
      (sum, { completed }) => sum + completed,
      0,
    ) ?? 0;
  const caTotal =
    combatAchievements?.tiers.reduce((sum, { total }) => sum + total, 0) ?? 0;
  const missing = <span>Not synced</span>;

  const stats: [string, ReactNode][] = [
    ["Account type", account ? accountTypes[account] : "Unknown"],
  ];
  if (clan) stats.push(["Clan", clan]);
  if (groupName) stats.push(["Group", groupName]);
  if (updatedAt) stats.push(["Synced", <RelativeAge updated={updatedAt} />]);

  return (
    <>
      <PaneHeading title={username} stats={stats} />
      <ScrollArea className="pane-scroll">
        <div className="character-tiles">
          <Tile
            title="Combat level"
            character={requested}
            tab="skills"
            progress={combat ? { done: combat, all: 126 } : undefined}
          >
            {!combat && missing}
          </Tile>
          <Tile
            title="Total level"
            character={requested}
            tab="skills"
            progress={
              skills.length
                ? {
                    done: totalLevel(skills),
                    all: skills.length * maxLevel,
                  }
                : undefined
            }
          >
            {skills.length ? <span>{fmt(totalXp(skills))} XP</span> : missing}
          </Tile>
          <Tile
            title="Quests"
            character={requested}
            tab="quests"
            progress={
              quests.list.length
                ? { done: finished.length, all: quests.list.length }
                : undefined
            }
          >
            {quests.totalPoints > 0 && (
              <span>
                Quest points: {outOf(quests.points, quests.totalPoints)}
              </span>
            )}
            {!quests.list.length && missing}
          </Tile>
          <Tile
            title="Achievement diaries"
            character={requested}
            tab="diaries"
            progress={
              diaries.length
                ? {
                    done: countTiers(diaries),
                    all: diaries.length * diaryTiers.length,
                  }
                : undefined
            }
          >
            {diaries.length ? (
              <span>
                Areas finished:{" "}
                {outOf(diaries.filter(diaryDone).length, diaries.length)}
              </span>
            ) : (
              missing
            )}
          </Tile>
          <Tile
            title="Combat achievements"
            progress={caTotal > 0 ? { done: caDone, all: caTotal } : undefined}
          >
            {combatAchievements ? (
              <>
                {combatAchievements.tierReached && (
                  <span>Tier: {combatAchievements.tierReached}</span>
                )}
                {combatAchievements.points !== undefined && (
                  <span>Points: {fmt(combatAchievements.points)}</span>
                )}
              </>
            ) : (
              missing
            )}
          </Tile>
          <Tile
            title="Collection Log"
            character={requested}
            to="/collection-log"
            progress={logged && { done: logged.obtained, all: logged.total }}
          >
            {!logged && <span>Open the log in game to sync it.</span>}
          </Tile>
        </div>
      </ScrollArea>
    </>
  );
}
