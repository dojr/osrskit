import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { RoundCheckBoxCheckedGreenOption as Done } from "@/components/ui/option-sprites";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { skillIcons } from "@/components/ui/skill-icons";
import {
  accountTypes,
  combatLevel,
  diaryDone,
  diaryTierDone,
  diaryTiers,
  logProgress,
  maxLevel,
  nextLevel,
  questStates,
  sortSkills,
  totalLevel,
  totalXp,
  type Diary,
  type DiaryTierProgress,
  type Profile,
  type QuestState,
  type Skill,
} from "../features/character/character";
import { alphabetical } from "../features/storage/log-sort";
import {
  ProfileBar,
  ProfileFooter,
  ProfileLookup,
  ProfileStatus,
} from "../features/character/profile-bar";
import { useProfileCharacter, useRuneProfile } from "../features/character/runeprofile";
import {
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shared/shell";
import { fmt } from "../features/storage/storage";
import { age, useNow } from "../shared/time";
import "../features/storage/storage-log.css";
import "../features/character/character.css";

const tabs = {
  overview: "Overview",
  skills: "Skills",
  quests: "Quests",
  diaries: "Diaries",
};
type Tab = keyof typeof tabs;

export const Route = createFileRoute("/character")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { character?: string; tab?: Tab } => ({
    character:
      typeof search.character === "string" && search.character
        ? search.character
        : undefined,
    tab:
      typeof search.tab === "string" && Object.hasOwn(tabs, search.tab)
        ? (search.tab as Tab)
        : undefined,
  }),
  head: () => ({ meta: [{ title: "Character | OSRSKit" }] }),
  component: CharacterPage,
});

const outOf = (done: number, all: number) => fmt(done) + "/" + fmt(all);

/** A thin green bar, for what is said in numbers beside it. */
const Bar = ({ value, max = 1 }: { value: number; max?: number }) => (
  <div className="character-bar" aria-hidden>
    <Progress
      value={value}
      max={max}
      color="green"
      style={{ height: "calc(8 * var(--osrs-px))" }}
    />
  </div>
);

// ---------- Overview ----------

/** Something about the character in short, with a link to its tab. */
function Tile({
  title,
  character,
  tab,
  progress,
  children,
}: {
  title: string;
  character?: string;
  tab?: Tab;
  progress?: { done: number; all: number };
  children?: ReactNode;
}) {
  const content = (
    <>
      <h2 className="osrs-text-bold">{title}</h2>
      {progress && <b>{outOf(progress.done, progress.all)}</b>}
      {children}
      {progress && <Bar value={progress.done} max={progress.all} />}
    </>
  );
  return tab ? (
    <Link
      className="character-tile"
      to="/character"
      search={{ character, tab }}
    >
      {content}
    </Link>
  ) : (
    <div className="character-tile">{content}</div>
  );
}

const countTiers = (diaries: Diary[]) =>
  diaries.reduce(
    (total, diary) =>
      total + diaryTiers.filter((tier) => diaryTierDone(diary[tier])).length,
    0,
  );

function Overview({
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
  const now = useNow();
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
  if (updatedAt) stats.push(["Synced", age(updatedAt, now)]);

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
            progress={logged && { done: logged.obtained, all: logged.total }}
          >
            {!logged && <span>Open the log in game to sync it.</span>}
          </Tile>
        </div>
      </ScrollArea>
    </>
  );
}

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
      <Bar value={next?.fraction ?? 1} />
      <span className="skill-xp">
        <span>{fmt(xp)} XP</span>
        {next && <span>{fmt(next.left)} left</span>}
      </span>
    </li>
  );
}

function Skills({ skills }: Pick<Profile, "skills">) {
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

function Quests({ quests }: Pick<Profile, "quests">) {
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

function Diaries({ diaries }: Pick<Profile, "diaries">) {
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

// ---------- Page ----------

function CharacterPage() {
  const { character: requested, tab = "overview" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { waiting, active, lookupName, openCharacters, syncStorage } =
    useProfileCharacter(requested);
  const { state, refresh } = useRuneProfile(lookupName);

  const pick = (name: string) => {
    syncStorage(name);
    void navigate({
      search: (last) => ({ ...last, character: name }),
    });
  };

  if (waiting) {
    return (
      <Shell title="Character" closable className="page-waiting">
        {null}
      </Shell>
    );
  }

  const profile = state.status === "ready" ? state.profile : undefined;
  const shownName = profile?.username ?? active?.name;

  return (
    <Shell
      title={"Character" + (shownName ? " - " + shownName : "")}
      closable
      bar={
        <ProfileBar
          current={shownName}
          openCharacters={openCharacters}
          onPick={pick}
          onRefresh={refresh}
          refreshing={state.status === "ready" && state.refreshing}
          canRefresh={Boolean(lookupName)}
        />
      }
      footer={
        profile && (
          <ProfileFooter
            username={profile.username}
            updatedAt={profile.updatedAt}
          />
        )
      }
    >
      {!active ? (
        <ProfileLookup
          title="Look up a character"
          description="See levels, quests, achievement diaries and combat achievements from RuneProfile."
          openCharacters={openCharacters}
          onPick={pick}
        />
      ) : state.status === "ready" ? (
        <>
          <nav className="osrs-tabs-list tab-line" aria-label="Character pages">
            {(Object.keys(tabs) as Tab[]).map((key) => (
              <Link
                key={key}
                className={tabClass}
                to="/character"
                search={{
                  character: requested,
                  tab: key === "overview" ? undefined : key,
                }}
                aria-current={key === tab ? "page" : undefined}
                data-active={key === tab || undefined}
              >
                {tabs[key]}
              </Link>
            ))}
          </nav>
          <Panes label={tabs[tab]}>
            {tab === "overview" && (
              <Overview profile={state.profile} requested={requested} />
            )}
            {tab === "skills" && <Skills skills={state.profile.skills} />}
            {tab === "quests" && <Quests quests={state.profile.quests} />}
            {tab === "diaries" && <Diaries diaries={state.profile.diaries} />}
          </Panes>
        </>
      ) : (
        <ProfileStatus
          active={active}
          state={state.status === "idle" ? { status: "loading" } : state}
          onPick={pick}
          onRetry={refresh}
        />
      )}
    </Shell>
  );
}
