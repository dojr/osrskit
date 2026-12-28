import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { dbLimitNotice, useDbLimited } from "../shared/db-limit";
import { optionalNonEmptyParam } from "../shared/schemas";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAccount, type Account } from "../features/account/account";
import {
  onPhone,
  showPlayer,
  useLinkedFile,
} from "../features/storage/linked-file";
import { alphabetical } from "../features/storage/log-sort";
import { findPlayer } from "../features/storage/players";
import {
  byMonth,
  inTab,
  matchesSearch,
  monthOf,
  screenshotTabs,
  type Screenshot,
  type ScreenshotTab,
} from "../features/screenshots/screenshot-list";
import { ScreenshotTimeline } from "../features/screenshots/screenshot-timeline";
import {
  dateLabel,
  monthLabel,
} from "../features/screenshots/screenshot-viewer";
import {
  ScreenshotsFailed,
  ScreenshotsWaiting,
  ScreenshotsWelcome,
  usePictures,
} from "../features/screenshots/screenshot-welcome";
import { deleteScreenshot } from "../features/screenshots/screenshots";
import {
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shared/shell";
import { fmt } from "../features/storage/storage";
import type { Merged, TimelineCharacter } from "../features/timeline/timeline";
import {
  FolderNotice,
  latestName,
  Sources,
  useCharacters,
  usePicked,
} from "../features/timeline/timeline-sources";
import { useTimeline } from "../features/timeline/timeline-state";
import { UploadDialog } from "../features/screenshots/upload-button";
import "../features/screenshots/screenshots.css";

const screenshotTabKeys = Object.keys(screenshotTabs) as [
  ScreenshotTab,
  ...ScreenshotTab[],
];
const screenshotsSearchSchema = z.object({
  character: optionalNonEmptyParam,
  tab: z.enum(screenshotTabKeys).optional().catch(undefined),
  /** Such as "2026-12". */
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .catch(undefined),
  /** The ID of the picture that is open. */
  view: optionalNonEmptyParam,
});
type ScreenshotsSearch = z.infer<typeof screenshotsSearchSchema>;

export const Route = createFileRoute("/screenshots")({
  validateSearch: screenshotsSearchSchema,
  head: () => ({ meta: [{ title: "Screenshots | OSRSKit" }] }),
  component: ScreenshotsPage,
});

function ScreenshotsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const {
    account,
    failed: unreached,
    dbLimited: accountDbLimited,
  } = useAccount();
  const {
    characters,
    merged,
    failed,
    dbLimited: charsDbLimited,
    reload,
  } = useCharacters();
  const dbLimited = accountDbLimited || charsDbLimited;
  const character = usePicked(characters, search.character);
  if (account === undefined)
    return (
      <Shell title="Screenshots" closable className="page-waiting">
        {null}
      </Shell>
    );
  if (!characters) return <ScreenshotsWaiting />;
  if (!character)
    return failed ? (
      <ScreenshotsFailed retry={reload} dbLimited={dbLimited} />
    ) : (
      <ScreenshotsWelcome
        account={account}
        unreached={unreached}
        dbLimited={dbLimited}
      />
    );
  return (
    <Gallery
      account={account}
      problem={
        dbLimited ? undefined : unreached && !account ? (
          <span>
            Couldn't reach your account. Reload the page to try again.
          </span>
        ) : (
          failed && (
            <>
              <span>Couldn't load the screenshots in your account.</span>
              <Button size="sm" onClick={reload}>
                Try again
              </Button>
            </>
          )
        )
      }
      character={character}
      characters={characters}
      merged={merged}
      reload={reload}
      added={(character) => {
        reload();
        void navigate({ search: { character } });
      }}
    />
  );
}

function Gallery({
  account,
  problem,
  character,
  characters,
  merged,
  reload,
  added,
}: {
  account: Account | null;
  /** Why those in the account are missing. */
  problem: ReactNode;
  character: TimelineCharacter;
  characters: TimelineCharacter[];
  merged: Merged;
  /** Looks up again who has screenshots. */
  reload: () => void;
  /** Called when some were added, with whose they are. */
  added: (character: string) => void;
}) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const players = useLinkedFile((s) => s.players);
  const [query, setQuery] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [imageProblem, setImageProblem] = useState(false);
  const onImageFailure = useCallback(() => setImageProblem(true), []);
  const name = latestName(character);
  const {
    pictures: all,
    status,
    dbLimited: rowsDbLimited,
    retry,
  } = usePictures(character);
  const dbLimited = useDbLimited() || rowsDbLimited;
  // What was asked for may still be on its way.
  const loading = status === "loading";

  const tabs = useMemo(
    () =>
      (Object.keys(screenshotTabs) as ScreenshotTab[]).filter(
        (tab) =>
          (loading && tab === search.tab) ||
          all.some((picture) => inTab(picture, tab)),
      ),
    [all, loading, search.tab],
  );
  const tab = search.tab && tabs.includes(search.tab) ? search.tab : undefined;
  const term = query.trim();
  const listed = useMemo(
    () => (tab ? all.filter((picture) => inTab(picture, tab)) : all),
    [all, tab],
  );
  const months = useMemo(() => {
    const months = byMonth(listed);
    if (
      loading &&
      search.month &&
      !months.some(([month]) => month === search.month)
    )
      months.push([search.month, []]);
    return months;
  }, [listed, loading, search.month]);
  const month = months.some(([key]) => key === search.month)
    ? search.month
    : undefined;
  const pictures = useMemo(
    () =>
      listed.filter(
        (picture) =>
          (!month || monthOf(picture) === month) &&
          (!term || matchesSearch(picture, term)),
      ),
    [listed, month, term],
  );
  // Back closes the picture, however many were looked at.
  const open = useCallback(
    (view: string) =>
      void navigate({ search: (current) => ({ ...current, view }) }),
    [navigate],
  );
  const show = (view?: string) =>
    void navigate({
      search: (current) => ({ ...current, view }),
      replace: true,
    });
  const remove = async ({ hash }: Screenshot) => {
    if (!hash) return;
    await deleteScreenshot(hash);
    // They are not listed anymore.
    if (status === "complete" && all.filter(({ hash }) => hash).length === 1)
      reload();
  };
  const readable = useTimeline((s) => s.pictures);
  const onlyInFolder = useMemo(() => all.some(({ hash }) => !hash), [all]);
  const notice = (className: string) => (
    <FolderNotice
      className={className}
      character={character}
      missing={onlyInFolder ? "the pictures in it" : "your latest screenshots"}
      choose={() => {
        show();
        setChoosing(true);
      }}
    />
  );

  // Carried between views.
  const kept: ScreenshotsSearch = {
    character: search.character,
    tab,
    month,
  };
  const options = [
    { value: "", label: "All months", count: listed.length },
    ...months.map(([key, { length }]) => ({
      value: key,
      label: monthLabel(key),
      count: length,
    })),
  ].map((option) => ({ ...option, note: fmt(option.count) }));
  const selected = month ?? "";
  // The latest is first.
  const days = pictures.length
    ? [pictures.at(-1)!, pictures[0]].map(({ taken }) => dateLabel(taken))
    : [];

  return (
    <Shell
      title={"Screenshots - " + name}
      closable
      bar={
        <>
          {characters.length > 1 && (
            <OptionSelect
              className="character-select"
              label="Character"
              options={characters
                .map((character) => ({
                  value: character.id,
                  label: latestName(character),
                }))
                .sort((a, b) => alphabetical.compare(a.label, b.label))}
              value={character.id}
              onChange={(id) => {
                const name = latestName(
                  characters.find((character) => character.id === id)!,
                );
                setQuery("");
                // The other pages follow, if they are open there.
                const open = findPlayer(players, name);
                if (open) void showPlayer(open.id);
                void navigate({ search: { tab, character: name } });
              }}
            />
          )}
          {(!onPhone() ||
            characters.length > 1 ||
            character.sources.length > 1) && (
            <Sources
              character={character}
              characters={characters}
              merged={merged}
              open={choosing}
              setOpen={setChoosing}
              keep={(character) =>
                void navigate({
                  search: (current) => ({ ...current, character }),
                  replace: true,
                })
              }
            />
          )}
        </>
      }
      footer={
        <>
          <span>
            {account ? "Only you can see these" : "These stay on your computer"}
          </span>
          <span>
            Times are from the clock of the computer they were taken on
          </span>
        </>
      }
    >
      {!all.length && status !== "complete" ? (
        <div className="empty">
          {loading ? (
            "Loading…"
          ) : dbLimited ? (
            <p className="open-problem" role="alert">
              {dbLimitNotice}
            </p>
          ) : (
            <>
              <p>Couldn't load these screenshots.</p>
              <Button onClick={retry}>Try again</Button>
            </>
          )}
        </div>
      ) : (
        <>
          <nav
            className="osrs-tabs-list tab-row"
            aria-label="Screenshot categories"
          >
            {[undefined, ...tabs].map((key) => (
              <Link
                key={key ?? "all"}
                className={tabClass}
                to="/screenshots"
                search={{ ...kept, tab: key }}
                aria-current={tab === key ? "page" : undefined}
                data-active={tab === key || undefined}
              >
                {key ? screenshotTabs[key].label : "All"}
              </Link>
            ))}
          </nav>
          <Panes
            label="Months"
            list={
              <div className="osrs-list" key={tab ?? "all"}>
                {options.map(({ value, label, note }) => (
                  <Link
                    key={value}
                    className="osrs-list-item balance-row"
                    to="/screenshots"
                    search={{ ...kept, month: value || undefined }}
                    aria-current={value === selected ? "page" : undefined}
                    data-selected={value === selected || undefined}
                  >
                    {label} <span className="muted">{note}</span>
                  </Link>
                ))}
              </div>
            }
            picker={
              <OptionSelect
                className="pane-picker"
                label="Month"
                options={options}
                value={selected}
                onChange={(month) =>
                  void navigate({
                    search: { ...kept, month: month || undefined },
                  })
                }
              />
            }
          >
            <PaneHeading
              title={
                (tab ? screenshotTabs[tab].label : "All screenshots") +
                (month ? " - " + monthLabel(month) : "")
              }
              stats={[
                [
                  "Screenshots",
                  pictures.length || !loading
                    ? fmt(pictures.length) + (loading ? ", loading more…" : "")
                    : "loading…",
                ],
                ...(days.length
                  ? [
                      ["Taken", [...new Set(days)].join(" to ")] as [
                        string,
                        string,
                      ],
                    ]
                  : []),
              ]}
              tools={
                <div className="pane-tools">
                  <PageSearch
                    label="Search screenshots"
                    value={query}
                    onChange={setQuery}
                  />
                  {account && !onPhone() && (
                    <UploadDialog
                      size="sm"
                      account={account}
                      shown={name}
                      added={added}
                    >
                      Add screenshots
                    </UploadDialog>
                  )}
                </div>
              }
            />
            {dbLimited ? (
              <div className="shots-notice" role="alert">
                <span className="open-problem">{dbLimitNotice}</span>
              </div>
            ) : (
              <>
                {problem && (
                  <div className="shots-notice" role="alert">
                    {problem}
                  </div>
                )}
                {status === "failed" && (
                  <div className="shots-notice" role="alert">
                    <span>Couldn't load the older ones.</span>
                    <Button size="sm" onClick={retry}>
                      Try again
                    </Button>
                  </div>
                )}
                {imageProblem && (
                  <div className="shots-notice" role="alert">
                    <span className="open-problem">
                      Couldn't load your screenshots right now.
                    </span>
                  </div>
                )}
              </>
            )}
            {/* Choosing it every time is too much to ask for only new ones. */}
            {(onlyInFolder || readable === "ask") && notice("shots-notice")}
            {pictures.length ? (
              <ScreenshotTimeline
                key={JSON.stringify([character.id, tab, month])}
                pictures={pictures}
                // They would drown out everything else.
                foldDeaths={!tab && !term}
                view={search.view}
                open={open}
                show={show}
                remove={remove}
                loggedIn={!!account}
                notice={notice("viewer-missing")}
                onImageFailure={onImageFailure}
              />
            ) : (
              <div className="empty">
                {loading ? "Loading…" : "No matching screenshots"}
              </div>
            )}
          </Panes>
        </>
      )}
    </Shell>
  );
}
