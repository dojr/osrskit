import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { useShallow } from "zustand/react/shallow";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WindowClose } from "@/components/ui/window";
import type { Day } from "../features/history/history";
import { dayLabel } from "../features/history/history-chart";
import {
  addHistory,
  dismissStatus,
  downloadHistory,
  forgetHistory,
  openHistory,
  useHistory,
} from "../features/history/history-state";
import { DaysView } from "../features/history/history-view";
import { HistoryWelcome } from "../features/history/history-welcome";
import { ItemMenu } from "../features/storage/favourites";
import { nameShown } from "../features/storage/file-status";
import { dismissProblem, useLinkedFile } from "../features/storage/linked-file";
import { alphabetical } from "../features/storage/log-sort";
import { nameKey } from "../features/storage/players";
import { fmt } from "../features/storage/storage";
import { NameForm } from "../shared/name-form";
import { optionalNonEmptyParam } from "../shared/schemas";
import {
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
} from "../shared/shell";
import "../features/storage/storage-log.css";
import "../features/loot/loot.css";
import "../features/history/history.css";

const historySearchSchema = z.object({
  character: optionalNonEmptyParam,
  /** The days to compare, such as "2026-12-24". */
  from: optionalNonEmptyParam,
  to: optionalNonEmptyParam,
});

export const Route = createFileRoute("/history")({
  validateSearch: historySearchSchema,
  head: () => ({ meta: [{ title: "History | OSRSKit" }] }),
  // Before the page is shown when coming from another one. When the site is
  // opened here, the server cannot know, so the page reads it itself.
  loader: async () => {
    if (import.meta.env.SSR) return;
    // Apart from the rest, so that other pages load without it.
    const { ensureHistory } = await import("../features/history/history-state");
    await ensureHistory();
  },
  component: HistoryPage,
});

const Message = ({ text, close }: { text: string; close?: () => void }) => (
  <div className="loot-notice loot-status" role="status">
    <span>{text}</span>
    {close && <WindowClose aria-label="Close message" onClick={close} />}
  </div>
);

function HistoryPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { days: all, status } = useHistory(
    useShallow((s) => ({ days: s.days, status: s.status })),
  );
  const {
    status: opened,
    players,
    player,
    problem,
  } = useLinkedFile(
    useShallow((s) => ({
      status: s.status,
      players: s.players,
      player: s.player,
      problem: s.problem,
    })),
  );
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // Once the last visit's exports are open, as they are recorded too.
  const ready = opened !== "starting";
  useEffect(() => {
    if (ready) void openHistory();
  }, [ready]);

  const characters = useMemo(() => {
    const characters = new Map<string, Day[]>();
    for (const day of all ?? []) {
      const key = nameKey(day.character);
      if (!characters.has(key)) characters.set(key, []);
      characters.get(key)!.push(day);
    }
    return [...characters.values()];
  }, [all]);
  const recorded = characters.length > 0;
  // Browsers may delete what sites save when space runs out, unless asked not to.
  useEffect(() => {
    if (recorded) void navigator.storage?.persist?.().catch(() => {});
  }, [recorded]);

  const shown = players.find(({ id }) => id === player);
  const find = (name?: string) =>
    name === undefined
      ? undefined
      : characters.find(
          ([{ character }]) => nameKey(character) === nameKey(name),
        );
  const latest = (days: Day[]) => days[days.length - 1];
  const days =
    find(search.character) ??
    find(shown?.name) ??
    characters.toSorted((a, b) => latest(b).time - latest(a).time).at(0);

  const pickBackup = () => input.current?.click();
  const extras = (
    <>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="History backup"
        accept=".json,application/json"
        onChange={({ target }) => {
          const files = [...(target.files ?? [])];
          // So the same file can be picked again.
          target.value = "";
          if (files.length) void addHistory(files);
        }}
      />
      {status && (
        <Message
          text={status.text}
          close={status.busy ? undefined : dismissStatus}
        />
      )}
      {/* Such as an export that was dropped here and cannot be read. */}
      {problem && <Message text={problem} close={dismissProblem} />}
      {shown && !shown.name && (
        <NameForm
          key={shown.id}
          className="loot-notice"
          label="Your open export doesn't say whose it is. Name it to start its history."
          save={nameShown}
        />
      )}
    </>
  );

  // Hidden until it is known which of the two sizes is next.
  if (!all || (!days && !ready))
    return (
      <Shell title="History" closable className="page-waiting">
        {null}
      </Shell>
    );
  if (!days)
    return (
      <Shell title="History" closable className="page-fitted">
        {extras}
        <HistoryWelcome busy={status?.busy} pickBackup={pickBackup}>
          {!shown ? (
            <>
              <p>It starts the day you open your storage export here.</p>
              <div className="loot-buttons">
                <Link to="/storage-log" className={buttonVariants()}>
                  Open your storage
                </Link>
              </div>
            </>
          ) : (
            shown.name && (
              <p>
                {shown.online
                  ? "This character is only here from your account. Its history is kept on the device you export to."
                  : "It starts the next time you open the site with your export."}
              </p>
            )
          )}
        </HistoryWelcome>
      </Shell>
    );

  const { character, day, value, coins } = latest(days);
  return (
    <Shell
      title={"History - " + character}
      closable
      bar={
        <>
          {characters.length > 1 && (
            <OptionSelect
              className="character-select"
              label="Character"
              options={characters
                .map((days) => latest(days).character)
                .sort(alphabetical.compare)
                .map((name) => ({ value: name, label: name }))}
              value={character}
              onChange={(character) => {
                setQuery("");
                void navigate({ search: { character } });
              }}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              className={buttonVariants({ size: "sm" })}
              disabled={status?.busy}
            >
              Backup
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void downloadHistory()}>
                Download backup
              </DropdownMenuItem>
              <DropdownMenuItem onClick={pickBackup}>
                Add backup
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  if (
                    confirm(
                      `Delete all ${fmt(days.length)} recorded days of ${character} from this browser? They can't be recorded again. Download a backup first to keep them.`,
                    )
                  )
                    void forgetHistory(character).then(() =>
                      navigate({ search: {} }),
                    );
                }}
              >
                Delete history
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
      footer={
        <>
          <span>Saved in this browser only</span>
          <span>Clearing your storage folder doesn't delete it</span>
        </>
      }
    >
      {extras}
      <Panes label="History">
        <PaneHeading
          title={character}
          stats={[
            [
              "GE value",
              value === undefined ? "No prices" : fmt(value) + " GP",
            ],
            ["Coins", fmt(coins)],
            [
              "Recorded",
              days.length === 1
                ? dayLabel(day)
                : `${fmt(days.length)} days since ${dayLabel(days[0].day)}`,
            ],
          ]}
          tools={
            <div className="pane-tools">
              <PageSearch
                label="Search your history for an item"
                value={query}
                onChange={setQuery}
              />
              <p className="history-hint">
                Find when you last had an item, and where.
              </p>
            </div>
          }
        />
        <ItemMenu character={character}>
          <DaysView
            key={nameKey(character)}
            days={days}
            query={query}
            from={search.from}
            to={search.to}
            choose={(days) =>
              void navigate({
                search: (current) => ({ ...current, ...days }),
              })
            }
          />
        </ItemMenu>
      </Panes>
    </Shell>
  );
}
