import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { loginUrl, showAccount, useAccount, type Account } from "../features/account/account";
import { ChooseShots } from "../features/screenshots/choose-shots";
import { ConfirmButton } from "../shared/confirm-button";
import { onPhone, showPlayer, useLinkedFile } from "../features/storage/linked-file";
import { LocalPicture, openPicture, type OpenPicture } from "../features/screenshots/local-picture";
import { alphabetical } from "../features/storage/log-sort";
import { findPlayer } from "../features/storage/players";
import {
  byMonth,
  inTab,
  isDeath,
  isPicture,
  matchesSearch,
  monthOf,
  screenshotTabs,
  toScreenshots,
  withFolder,
  type Screenshot,
  type ScreenshotTab,
} from "../features/screenshots/screenshot-list";
import {
  deleteScreenshot,
  loadScreenshots,
  pictureUrl,
  savedShot,
  thumbnailUrl,
  useScreenshotRows,
} from "../features/screenshots/screenshots";
import {
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shared/shell";
import { fmt } from "../features/storage/storage";
import { findSame, type Merged, type TimelineCharacter } from "../features/timeline/timeline";
import {
  FolderNotice,
  latestName,
  Sources,
  useCharacters,
  usePicked,
} from "../features/timeline/timeline-sources";
import { openShots, useTimeline } from "../features/timeline/timeline-state";
import { UploadDialog } from "../features/screenshots/upload-dialog";
import "../features/screenshots/screenshots.css";

type ScreenshotsSearch = {
  character?: string;
  tab?: ScreenshotTab;
  /** Such as "2026-12". */
  month?: string;
  /** The ID of the picture that is open. */
  view?: string;
};
const text = (value: unknown) =>
  typeof value === "string" && value ? value : undefined;
export const Route = createFileRoute("/screenshots")({
  validateSearch: (search: Record<string, unknown>): ScreenshotsSearch => ({
    character: text(search.character),
    tab:
      typeof search.tab === "string" &&
      Object.hasOwn(screenshotTabs, search.tab)
        ? (search.tab as ScreenshotTab)
        : undefined,
    month:
      typeof search.month === "string" &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month)
        ? search.month
        : undefined,
    view: text(search.view),
  }),
  head: () => ({ meta: [{ title: "Screenshots | OSRSKit" }] }),
  component: ScreenshotsPage,
});

// The time is on the player's own clock, so it is shown as it is.
const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  });
  return (taken: string) => format.format(new Date(taken + "Z"));
};
const dateLabel = formatter({ dateStyle: "medium" });
const fullLabel = formatter({ dateStyle: "long", timeStyle: "short" });
const shortLabel = formatter({
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
});
const longMonth = formatter({ month: "long", year: "numeric" });
const monthLabel = (month: string) => longMonth(month + "-01T00:00:00");

/** Everything it was taken for, such as "Attack, Strength". */
const joined = ({ events }: Screenshot, part: "title" | "detail") =>
  events
    .map((event) => event[part])
    .filter(Boolean)
    .join(", ");

const Tiles = memo(function Tiles({
  pictures,
  open,
}: {
  pictures: Screenshot[];
  open: (id: string) => void;
}) {
  return (
    <div className="shots">
      {pictures.map((picture) => (
        <button
          key={picture.id}
          id={"shot-" + picture.id}
          className="shot"
          title={joined(picture, "title")}
          onClick={() => open(picture.id)}
        >
          {picture.hash === undefined ? (
            <LocalPicture shot={picture.shot} />
          ) : (
            <img
              src={thumbnailUrl(picture.hash)}
              alt=""
              loading="lazy"
              decoding="async"
            />
          )}
          <b>{joined(picture, "title")}</b>
          <span>{joined(picture, "detail")}</span>
          <time dateTime={picture.taken}>{shortLabel(picture.taken)}</time>
        </button>
      ))}
    </div>
  );
});

/** Has a picture there right away, once it is opened. */
function readAhead(picture: Screenshot) {
  if (picture.hash !== undefined) new Image().src = pictureUrl(picture.hash);
  // The viewer says so if it cannot be read.
  else openPicture(picture.shot).catch(() => {});
}

/** Reads a picture from the folder, or finds that it cannot. */
function useOpenPicture(picture?: Screenshot) {
  const shot = picture?.hash === undefined ? picture?.shot : undefined;
  const [last, setLast] = useState<{ id: string; found?: OpenPicture }>();
  useEffect(() => {
    if (!shot) return;
    let current = true;
    openPicture(shot).then(
      (found) => current && setLast({ id: shot.id, found }),
      () => current && setLast({ id: shot.id }),
    );
    return () => {
      current = false;
    };
  }, [shot]);
  return shot && last?.id === shot.id ? last : undefined;
}

/** A picture as large as fits, with everything it was taken for. */
function Viewer({
  picture,
  previous,
  next,
  show,
  remove,
  notice,
  loggedIn,
}: {
  picture?: Screenshot;
  previous?: Screenshot;
  next?: Screenshot;
  show: (id?: string) => void;
  remove: (picture: Screenshot) => Promise<void>;
  /** Shown for one in the folder while that cannot be read. */
  notice: ReactNode;
  loggedIn: boolean;
}) {
  // Stays while the window closes.
  const [last, setLast] = useState(picture);
  if (picture && picture !== last) setLast(picture);
  const [busy, setBusy] = useState(false);
  /** The one that could not be deleted. */
  const [failed, setFailed] = useState<Screenshot>();
  // So that the ones beside it are there right away.
  useEffect(() => {
    for (const beside of [next, previous]) if (beside) readAhead(beside);
  }, [next, previous]);
  const shown = picture ?? last;
  const local = useOpenPicture(shown);
  const { pictures } = useTimeline();
  if (!shown) return null;
  const { src, width, height } =
    shown.hash === undefined
      ? (local?.found ?? {})
      : { ...shown, src: pictureUrl(shown.hash) };
  const step = (to: Screenshot | undefined, label: string, icon: ReactNode) => (
    <Button
      size="sm"
      variant="tile"
      aria-label={label}
      disabled={!to}
      // Keeps the focus on it at either end, so that the arrow keys still work.
      focusableWhenDisabled
      onClick={() => to && show(to.id)}
    >
      {icon}
    </Button>
  );
  return (
    <Dialog open={!!picture} onOpenChange={(open) => !open && show()}>
      <DialogContent
        title={joined(shown, "title")}
        className="viewer"
        finalFocus={() => document.getElementById("shot-" + shown.id)}
        onKeyDown={(event) => {
          const to =
            event.key === "ArrowLeft"
              ? previous
              : event.key === "ArrowRight"
                ? next
                : undefined;
          if (to) show(to.id);
        }}
      >
        <div className="viewer-stage">
          {src && width && height ? (
            <img
              key={shown.id}
              src={src}
              alt={"Screenshot of " + joined(shown, "title")}
              width={width}
              height={height}
              style={{
                // In place until all of it is here.
                backgroundImage:
                  shown.hash && `url(${thumbnailUrl(shown.hash)})`,
                aspectRatio: `${width} / ${height}`,
                width: `min(100cqw, ${width}px, 100cqh * ${width / height})`,
              }}
            />
          ) : pictures === "ask" || pictures === "no" ? (
            notice
          ) : (
            local &&
            pictures === "yes" && (
              <p role="alert">
                Couldn't open this picture. It may have been moved or deleted.
              </p>
            )
          )}
        </div>
        <div className="viewer-bar">
          <div className="viewer-steps">
            {step(previous, "Newer screenshot", <ChevronLeft />)}
            {step(next, "Older screenshot", <ChevronRight />)}
          </div>
          <div className="viewer-about">
            {joined(shown, "detail") && <b>{joined(shown, "detail")}</b>}
            <time dateTime={shown.taken}>{fullLabel(shown.taken)}</time>
            {loggedIn && shown.hash === undefined && (
              <span className="muted">Only in your folder</span>
            )}
            {failed === shown && (
              <span className="open-problem" role="alert">
                Couldn't delete it. Try again.
              </span>
            )}
          </div>
          <div className="viewer-actions">
            {src && (
              <a
                className={buttonVariants({ size: "sm", variant: "tile" })}
                href={src}
                target="_blank"
              >
                Full size
              </a>
            )}
            {shown.hash !== undefined && (
              <ConfirmButton
                key={shown.id}
                confirm="Sure?"
                label="this screenshot from your account"
                disabled={busy}
                onConfirm={async () => {
                  setBusy(true);
                  setFailed(undefined);
                  await remove(shown).catch(() => setFailed(shown));
                  setBusy(false);
                }}
              >
                Delete
              </ConfirmButton>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** How many more are added at a time, near the end of those that are shown. */
const tilesShown = 120;

/** Pictures by month, with the deaths of each folded unless they are the point. */
function Timeline({
  pictures,
  foldDeaths,
  view,
  open: openPicture,
  show,
  remove,
  notice,
  loggedIn,
}: {
  pictures: Screenshot[];
  foldDeaths: boolean;
  view?: string;
  open: (id: string) => void;
  /** Goes on to another from the one that is open, or closes it. */
  show: (id?: string) => void;
  remove: (picture: Screenshot) => Promise<void>;
  notice: ReactNode;
  loggedIn: boolean;
}) {
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const [limit, setLimit] = useState(tilesShown);
  const months = useMemo(
    () =>
      byMonth(pictures).map(([month, all]) => ({
        month,
        total: all.length,
        shown: foldDeaths ? all.filter((picture) => !isDeath(picture)) : all,
        deaths: foldDeaths ? all.filter(isDeath) : [],
      })),
    [pictures, foldDeaths],
  );
  const { sections, full } = useMemo(() => {
    const sections = [];
    let room = limit;
    for (const { month, total, shown, deaths } of months) {
      if (room <= 0) break;
      const open = unfolded.includes(month);
      const tiles = shown.slice(0, room);
      // The heading counts too, for months that only have deaths.
      room -= shown.length + 1;
      const more = open ? deaths.slice(0, Math.max(room, 0)) : [];
      sections.push({
        month,
        total,
        tiles,
        more,
        open,
        // Not before everything above it is there.
        folded: room > 0 ? deaths.length : 0,
      });
      if (open) room -= deaths.length;
    }
    return { sections, full: room > 0 };
  }, [months, unfolded, limit]);

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = end.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) =>
        isIntersecting && setLimit((limit) => limit + tilesShown),
      {
        root: element.closest("[data-slot=scroll-area-viewport]"),
        rootMargin: "1200px 0px",
      },
    );
    observer.observe(element);
    return () => observer.disconnect();
    // Looks again after each time, as the end may still be near.
  }, [limit, full]);

  const visible = useMemo(
    () =>
      months.flatMap(({ month, shown, deaths }) =>
        unfolded.includes(month) ? [...shown, ...deaths] : shown,
      ),
    [months, unfolded],
  );
  const at = visible.findIndex((picture) => isPicture(picture, view));
  const opened =
    visible[at] ?? pictures.find((picture) => isPicture(picture, view));
  const previous = at > 0 ? visible[at - 1] : undefined;
  const next = at >= 0 ? visible[at + 1] : undefined;

  return (
    <>
      <ScrollArea className="pane-scroll">
        {sections.map(({ month, total, tiles, more, folded, open }) => (
          <section key={month}>
            <h2 className="log-title osrs-text-bold">
              {monthLabel(month)} <b>{fmt(total)}</b>
            </h2>
            {tiles.length > 0 && <Tiles pictures={tiles} open={openPicture} />}
            {folded > 0 && (
              <button
                className="shot-deaths"
                aria-expanded={open}
                onClick={() =>
                  setUnfolded(
                    open
                      ? unfolded.filter((other) => other !== month)
                      : [...unfolded, month],
                  )
                }
              >
                {open ? "Hide" : "Show"} {fmt(folded)}{" "}
                {folded === 1 ? "death" : "deaths"}
                {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
              </button>
            )}
            {more.length > 0 && <Tiles pictures={more} open={openPicture} />}
          </section>
        ))}
        {!full && <div ref={end} />}
      </ScrollArea>
      <Viewer
        picture={opened}
        previous={previous}
        next={next}
        show={show}
        remove={async (picture) => {
          await remove(picture);
          show((next ?? previous)?.id);
        }}
        notice={notice}
        loggedIn={loggedIn}
      />
    </>
  );
}

/** A window with only a message, for when there is nothing to browse. */
const Message = ({ children }: { children: ReactNode }) => (
  <Shell title="Screenshots" closable className="page-fitted">
    <div className="empty shots-empty">{children}</div>
  </Shell>
);

const Waiting = () => (
  <Shell title="Screenshots" closable>
    <div className="empty">Loading…</div>
  </Shell>
);

const Failed = ({ retry }: { retry: () => void }) => (
  <Message>
    <p>Couldn't load your screenshots.</p>
    <Button onClick={retry}>Try again</Button>
  </Message>
);

/** What the page is, for whoever has nothing to show on it. */
function Welcome({
  account,
  unreached,
}: {
  account?: Account | null;
  unreached: boolean;
}) {
  const others = account ? (
    <>
      There are no screenshots in your account. You can add some from the folder
      once it is open, and the Dink plugin can add new ones as you play.
    </>
  ) : unreached ? (
    <>Couldn't reach your account. Reload the page to try again.</>
  ) : (
    <>Log in to see the screenshots in your account.</>
  );
  const action = account ? (
    <Button variant="tile" onClick={() => showAccount(true)}>
      Set up Dink
    </Button>
  ) : (
    !unreached && (
      // An ordinary link, as it leaves the site.
      <a href={loginUrl()} className={buttonVariants({ variant: "tile" })}>
        Log in with Discord
      </a>
    )
  );
  return (
    <Message>
      {onPhone() ? (
        <p>
          Open this page on the computer you play on, as that is where RuneLite
          keeps your screenshots.
        </p>
      ) : (
        <ChooseShots found={openShots}>
          <p>
            Choose RuneLite's screenshots folder to browse everything in it.
            Nothing is uploaded, as your browser shows them from your own
            computer.
          </p>
        </ChooseShots>
      )}
      <hr />
      <p>{others}</p>
      {action}
    </Message>
  );
}

function ScreenshotsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { account, failed: unreached } = useAccount();
  const { characters, merged, failed, reload } = useCharacters();
  const character = usePicked(characters, search.character);
  if (account === undefined)
    return (
      <Shell title="Screenshots" closable className="page-waiting">
        {null}
      </Shell>
    );
  if (!characters) return <Waiting />;
  if (!character)
    return failed ? (
      <Failed retry={reload} />
    ) : (
      <Welcome account={account} unreached={unreached} />
    );
  return (
    <Gallery
      account={account}
      problem={
        unreached && !account ? (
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

/** Everything of a character, the latest first, as far as it is loaded. */
function usePictures({ sources }: TimelineCharacter) {
  const { shots } = useTimeline();
  const accounts = useMemo(
    () => sources.flatMap(({ account }) => account ?? []),
    [sources],
  );
  const { rows, status } = useScreenshotRows(accounts);
  const theirs = useMemo(() => {
    const names = new Set(sources.map(({ name }) => name));
    return shots.filter(({ folder }) => names.has(folder));
  }, [shots, sources]);
  const pictures = useMemo(() => {
    const saved = toScreenshots(rows.flatMap(({ rows }) => rows));
    const same = findSame(
      theirs,
      rows.flatMap(({ character, rows }) =>
        rows.map((row) => savedShot(character, row)),
      ),
    );
    return withFolder(saved, theirs, (shot) => same.get(shot)?.hash);
  }, [rows, theirs]);
  return {
    pictures,
    status,
    retry: () => accounts.forEach((id) => void loadScreenshots(id)),
  };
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
  const { players } = useLinkedFile();
  const [query, setQuery] = useState("");
  const [choosing, setChoosing] = useState(false);
  const name = latestName(character);
  const { pictures: all, status, retry } = usePictures(character);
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
  const { pictures: readable } = useTimeline();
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
            {problem && (
              <div className="shots-notice" role="alert">
                {problem}
              </div>
            )}
            {/* Choosing it every time is too much to ask for only new ones. */}
            {(onlyInFolder || readable === "ask") && notice("shots-notice")}
            {status === "failed" && (
              <div className="shots-notice" role="alert">
                <span>Couldn't load the older ones.</span>
                <Button size="sm" onClick={retry}>
                  Try again
                </Button>
              </div>
            )}
            {pictures.length ? (
              <Timeline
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
