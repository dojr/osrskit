import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import {
  lazy,
  Suspense,
  useDeferredValue,
  useMemo,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { items } from "@osrskit/game-data/items";
import { PaneHeading, tabClass } from "../../shared/shell";
import { localDay, useNow } from "../../shared/time";
import { showAccount } from "../account/account";
import { maxLevel, xpForLevel } from "../character/character";
import { useProfileCharacter, useRuneProfile } from "../character/runeprofile";
import type { Export } from "../storage/export-file";
import { accountFacts } from "./account-facts";
import type { ActivityAnswer } from "./answers";
import { GearTab, type OwnedItem } from "./gear-tab";
import { GoalTab } from "./goal-tab";
import { grindNames, grinds, isGrind } from "./grinds";
import { ItemsTab } from "./items-tab";
import { openPlanner, type Observed, type Setup } from "./planner";
import { worn as wornPlace } from "./storages";
import type { PlannerSearch } from "../../routes/planner";
import { useAnswers } from "./use-answers";
import { timeText } from "./use-details";

// It estimates prayer with the wiki's calculator, which knows all gear.
const RoutesTab = lazy(() =>
  import("./routes-tab").then((m) => ({ default: m.RoutesTab })),
);

const rateQuery = {
  queryKey: ["planner-rate"],
  // Without it the page goes by the wiki's kills an hour.
  queryFn: () => import("./rate").then((m) => m.estimateRate),
  staleTime: Infinity,
};

const tabs = [
  { tab: undefined, label: "1. Goal" },
  { tab: "gear", label: "2. Gear" },
  { tab: "items", label: "3. Items" },
  { tab: "routes", label: "4. Routes" },
] as const;

/** Everything that is owned, with where it is. Notes count as the item. */
function ownedItems({ storages }: Observed) {
  const owned = new Map<number, OwnedItem>();
  for (const storage of storages)
    for (const { id, name, quantity } of storage.items) {
      const item = id === undefined ? undefined : items.get(id);
      if (!item) continue;
      const same = owned.get(item.id) ?? {
        id: item.id,
        // Without "(noted)".
        name: item.noted ? item.name : name,
        quantity: 0,
        slot: item.slot,
        places: [],
      };
      same.quantity += quantity;
      if (!same.places.includes(storage.name)) same.places.push(storage.name);
      owned.set(item.id, same);
    }
  return owned;
}

export function PlannerPage({
  character,
  from,
  search,
  setSearch,
}: {
  character?: string;
  from: Export;
  search: PlannerSearch;
  setSearch: (changes: Partial<PlannerSearch>) => void;
}) {
  const goal =
    search.goal && isGrind(search.goal) ? search.goal : grindNames[0];
  const grind = grinds[goal];
  const { lookupName } = useProfileCharacter();
  const { state } = useRuneProfile(lookupName);
  const profile = state.status === "ready" ? state.profile : undefined;
  const account = useMemo(() => profile && accountFacts(profile), [profile]);
  const { answers, saved, loggedIn, change, problem, retry } =
    useAnswers(character);
  const today = localDay(useNow());
  // Working out a plan takes a moment, which must not hold up the buttons.
  const settled = useDeferredValue(answers);
  const observed = useMemo(() => openPlanner({ from }).observed(), [from]);
  const owned = useMemo(() => ownedItems(observed), [observed]);
  const wearing = useMemo(
    () =>
      observed.storages
        .filter(({ name }) => name === wornPlace)
        .flatMap(({ items }) => items.flatMap(({ id }) => id ?? [])),
    [observed],
  );
  const { kills, level = maxLevel } = search;
  const settledOwn = settled?.activities?.[goal];
  const setup = useMemo((): Setup => {
    const { worn, bring = [], potions, styles } = settledOwn ?? {};
    const stacks = (list: typeof bring) =>
      list.map(({ id, quantity }) => ({ item: id, quantity }));
    return {
      activity: goal,
      ...(grinds[goal].counts === "xp" ? { xp: xpForLevel(level) } : { kills }),
      worn: worn ?? wearing,
      inventory: stacks(bring),
      styles,
      potions: potions && stacks(potions),
    };
  }, [settledOwn, wearing, kills, level, goal]);
  const { data: estimateRate } = useQuery(rateQuery);
  // Apart from the other answers, as it takes a while and few of them matter.
  const rate = useMemo(
    () =>
      estimateRate?.({
        setup,
        observed,
        account,
        answers: { activities: { [goal]: settledOwn } },
      }),
    [estimateRate, setup, observed, account, settledOwn, goal],
  );
  const planner = useMemo(
    () =>
      openPlanner({
        from,
        account,
        answers: settled,
        rates: { [goal]: rate?.killsAnHour },
      }),
    [from, account, settled, rate, goal],
  );
  const deathbank = useMemo(() => planner.deathbankFor(goal), [planner, goal]);
  const { leave } = deathbank;
  const leaving = useMemo(
    () => (leave ? { ...setup, leave } : setup),
    [setup, leave],
  );
  const suggested = useMemo(() => planner.suggest(leaving), [planner, leaving]);

  if (retry)
    return (
      <Message title="Couldn't load your answers" alert>
        <p>{problem}</p>
        <Button size="sm" onClick={retry}>
          Try again
        </Button>
      </Message>
    );
  if (!answers || state.status === "loading")
    return (
      <div className="empty" role="status">
        Loading...
      </div>
    );
  if (account && !account.ultimate)
    return (
      <Message title="Only for Ultimate Ironmen so far">
        <p>
          The planner works out what fits without a bank. {profile?.username}{" "}
          isn't an Ultimate Ironman.
        </p>
      </Message>
    );

  const own = answers.activities?.[goal] ?? {};
  const setOwn = (changes: Partial<ActivityAnswer>) => {
    // Leaves out what was cleared, as nothing is not an answer.
    const next = Object.fromEntries(
      Object.entries({ ...own, ...changes }).filter(
        ([, value]) => value !== undefined,
      ),
    );
    change({
      about: "activity",
      name: goal,
      answer: Object.keys(next).length ? next : null,
    });
  };
  const { room, prep, questions, simulated } = suggested;
  const answered = questions.filter(({ id }) => answers.items?.[id]).length;
  const slots = (count: number) =>
    count < 0 ? `${-count} too few` : String(count);
  const problems = [
    ...new Set(
      [...simulated.problems, ...simulated.steps[0].problems].map(
        ({ message }) => message,
      ),
    ),
  ];
  const stats: [string, ReactNode][] = [
    [
      "Free slots",
      slots(room.now) +
        (room.usedUp !== room.now ? `, ${slots(room.usedUp)} after prep` : ""),
    ],
    // What is in a deathbank takes no slot, so nobody has to say.
    leave
      ? ["Left at Hespori", countOf(suggested.rest.left.length, "item")]
      : ["Items answered", `${answered}/${questions.length}`],
    ...(prep.hours > 0
      ? [
          [
            "Prep",
            (prep.unknown.length ? "over " : "about ") + timeText(prep.hours),
          ] as [string, ReactNode],
        ]
      : []),
    ...(simulated.hours !== undefined
      ? [
          [
            "Grind",
            hoursLeft(simulated.hours) +
              (prep.training === undefined || !simulated.hours
                ? ""
                : `, ${hoursLeft(prep.training)} after prep`),
          ] as [string, ReactNode],
        ]
      : []),
  ];
  return (
    <>
      <nav className="osrs-tabs-list tab-line" aria-label="Planner steps">
        {tabs.map(({ tab, label }) => (
          <Link
            key={label}
            className={tabClass}
            to="/planner"
            search={{ ...search, tab }}
            aria-current={tab === search.tab ? "page" : undefined}
            data-active={tab === search.tab || undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="planner" aria-busy={settled !== answers}>
        <PaneHeading
          title={
            grind.counts === "xp" ? `${goal} to ${level} ${grind.skill}` : goal
          }
          stats={stats}
        />
        {!saved && (
          <div className="alert pile planner-notice" role="status">
            <TriangleAlert aria-hidden />
            <span>
              {character
                ? `${loggedIn ? "Save" : "Log in and save"} ${character} to keep your answers after you close this tab.`
                : "This export doesn't say whose it is, so your answers are gone after you close this tab."}
            </span>
            {character && (
              <Button size="sm" onClick={() => showAccount(true)}>
                {loggedIn ? "Account" : "Log in"}
              </Button>
            )}
          </div>
        )}
        {problem && (
          <p className="open-problem planner-problems" role="alert">
            {problem}
          </p>
        )}
        {problems.length > 0 && (
          <ul className="planner-problems" aria-label="Problems">
            {problems.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
        {!search.tab ? (
          <GoalTab
            goal={goal}
            today={today}
            estimate={rate}
            deathbank={deathbank}
            own={own}
            setOwn={setOwn}
            answers={answers}
            change={change}
            kills={kills}
            level={level}
            setSearch={setSearch}
            account={account}
          />
        ) : search.tab === "gear" ? (
          <GearTab
            grind={grind}
            worn={own.worn ?? wearing}
            bring={own.bring ?? []}
            custom={!!own.worn}
            potions={own.potions ?? suggested.potions}
            customPotions={!!own.potions}
            styled={!!own.styles}
            food={simulated.steps[0].slots.free}
            owned={owned}
            setOwn={setOwn}
          />
        ) : search.tab === "routes" ? (
          <Suspense
            fallback={
              <div className="empty" role="status">
                Loading...
              </div>
            }
          >
            <RoutesTab
              planner={planner}
              setup={leaving}
              account={account}
              answers={settled ?? answers}
              today={today}
              search={search}
            />
          </Suspense>
        ) : (
          <ItemsTab
            suggested={suggested}
            observed={observed}
            leave={leave && "a deathbank"}
            answers={answers}
            change={change}
          />
        )}
      </div>
    </>
  );
}

const countOf = (count: number, what: string) =>
  `${count} ${what}${count === 1 ? "" : "s"}`;
const hoursLeft = (hours: number) =>
  hours ? "about " + timeText(hours) : "none";

function Message({
  title,
  alert,
  children,
}: {
  title: string;
  alert?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="empty open-file" role={alert ? "alert" : undefined}>
      <h1 className="osrs-text-bold">{title}</h1>
      {children}
    </div>
  );
}
