import { useState, type ReactNode } from "react";
import { RoundCheckBoxCheckedGreenOption as Done } from "@/components/ui/option-sprites";
import { ScrollArea } from "@/components/ui/scroll-area";
import { skillIcons } from "@/components/ui/skill-icons";
import { OptionSelect, PageSearch, PaneHeading } from "../../shared/shell";
import { alphabetical } from "../storage/log-sort";
import { fmt } from "../storage/storage";
import {
  combatLevel,
  diaryDone,
  diaryTierDone,
  diaryTiers,
  nextLevel,
  questStates,
  sortSkills,
  totalLevel,
  totalXp,
  type DiaryTierProgress,
  type Profile,
  type QuestState,
  type Skill,
} from "./character";
import { countTiers, outOf, ProgressBar } from "./character-overview";

// ---------- Skills ----------

function SkillEntry({ skill }: { skill: Skill }) {
  const { name, level, xp } = skill;
  const key = name.toLowerCase();
  const Icon = Object.hasOwn(skillIcons, key)
    ? skillIcons[key as keyof typeof skillIcons]
    : skillIcons.total;
  const next = nextLevel(skill);
  return (
    <li className={next ? undefined : "skill-done"} title={name}>
      <Icon />
      <span className="skill-name">{name}</span>
      <b className="osrs-text-bold">{level}</b>
      <ProgressBar value={next?.fraction ?? 1} />
      <span className="skill-xp">
        <span>{fmt(xp)} XP</span>
        {next && <span>{fmt(next.left)} left</span>}
      </span>
    </li>
  );
}

export function CharacterSkills({ skills }: Pick<Profile, "skills">) {
  if (!skills.length)
    return <div className="empty">No skills synced on RuneProfile yet.</div>;
  const combat = combatLevel(skills);
  return (
    <>
      <PaneHeading
        title="Skills"
        stats={[
          ["Total level", fmt(totalLevel(skills))],
          ["Total XP", fmt(totalXp(skills))],
          ...(combat ? [["Combat level", combat] as [string, ReactNode]] : []),
        ]}
      />
      <ScrollArea className="pane-scroll">
        <ul className="skill-grid">
          {sortSkills(skills).map((skill) => (
            <SkillEntry key={skill.name} skill={skill} />
          ))}
        </ul>
      </ScrollArea>
    </>
  );
}

// ---------- Quests ----------

const questFilters = [
  { value: "", label: "All quests" },
  { value: "finished", label: "Finished" },
  { value: "in_progress", label: "In progress" },
  { value: "not_started", label: "Not started" },
];

export function CharacterQuests({ quests }: Pick<Profile, "quests">) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState("");
  if (!quests.list.length)
    return <div className="empty">No quests synced on RuneProfile yet.</div>;
  const { points, totalPoints, list } = quests;
  const states = Object.keys(questStates) as QuestState[];
  const term = query.trim().toLowerCase();
  const sections = states
    .filter((state) => !shown || state === shown)
    .map((state) => ({
      state,
      found: list
        .filter(
          (quest) =>
            quest.state === state && quest.name.toLowerCase().includes(term),
        )
        .sort((a, b) => alphabetical.compare(a.name, b.name)),
    }))
    .filter(({ found }) => found.length);
  return (
    <>
      <PaneHeading
        title="Quests"
        stats={[
          [
            "Finished",
            outOf(
              list.filter(({ state }) => state === "finished").length,
              list.length,
            ),
          ],
          ...(totalPoints > 0
            ? [
                ["Quest points", outOf(points, totalPoints)] as [
                  string,
                  ReactNode,
                ],
              ]
            : []),
        ]}
        tools={
          <div className="pane-tools">
            <PageSearch
              label="Search quests"
              value={query}
              onChange={setQuery}
            />
            <div className="sort-row">
              <span>Show:</span>
              <OptionSelect
                label="Which quests to show"
                options={questFilters}
                value={shown}
                onChange={setShown}
              />
            </div>
          </div>
        }
      />
      {sections.length ? (
        <ScrollArea className="pane-scroll" key={term + "/" + shown}>
          {sections.map(({ state, found }) => (
            <section key={state}>
              <h2 className="log-title osrs-text-bold">
                {questStates[state]} <b>{fmt(found.length)}</b>
              </h2>
              <ul className="quest-list">
                {found.map(({ name }) => (
                  <li key={name} className={"quest-" + state}>
                    {name}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </ScrollArea>
      ) : (
        <div className="empty">No matching quests</div>
      )}
    </>
  );
}

// ---------- Achievement diaries ----------

const tierNames = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  elite: "Elite",
};

function TierCell({ tier }: { tier: DiaryTierProgress }) {
  if (diaryTierDone(tier)) {
    return (
      <td aria-label="Done">
        <Done />
      </td>
    );
  }
  if (tier.completed > 0 && tier.total > 0) {
    return (
      <td className="diary-partial">
        {tier.completed}/{tier.total}
      </td>
    );
  }
  return <td className="muted">-</td>;
}

export function CharacterDiaries({ diaries }: Pick<Profile, "diaries">) {
  if (!diaries.length)
    return (
      <div className="empty">
        No achievement diaries synced on RuneProfile yet.
      </div>
    );
  const sorted = [...diaries].sort((a, b) =>
    alphabetical.compare(a.name, b.name),
  );
  const finished = sorted.filter(diaryDone).length;
  const tasksDone = sorted.reduce(
    (sum, diary) =>
      sum + diaryTiers.reduce((s, tier) => s + diary[tier].completed, 0),
    0,
  );
  const tasksTotal = sorted.reduce(
    (sum, diary) =>
      sum + diaryTiers.reduce((s, tier) => s + diary[tier].total, 0),
    0,
  );
  return (
    <>
      <PaneHeading
        title="Achievement diaries"
        stats={[
          ["Tiers finished", outOf(countTiers(sorted), sorted.length * 4)],
          ["Areas finished", outOf(finished, sorted.length)],
          ...(tasksTotal > 0
            ? [["Tasks", outOf(tasksDone, tasksTotal)] as [string, ReactNode]]
            : []),
        ]}
      />
      <ScrollArea className="pane-scroll">
        <table className="character-table diary-table">
          <thead>
            <tr>
              <th scope="col">Area</th>
              {diaryTiers.map((tier) => (
                <th key={tier} scope="col">
                  {tierNames[tier]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((diary) => (
              <tr
                key={diary.name}
                className={diaryDone(diary) ? "diary-done" : undefined}
              >
                <th scope="row">{diary.name}</th>
                {diaryTiers.map((tier) => (
                  <TierCell key={tier} tier={diary[tier]} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </>
  );
}
