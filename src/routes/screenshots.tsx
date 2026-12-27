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
import { loginUrl, showAccount, useAccount, type Account } from "../account";
import { ConfirmButton } from "../confirm-button";
import { onPhone, showPlayer, useLinkedFile } from "../linked-file";
import { alphabetical } from "../log-sort";
import { findPlayer } from "../players";
import {
  byMonth,
  inTab,
  isDeath,
  matchesSearch,
  monthOf,
  screenshotTabs,
  type Screenshot,
  type ScreenshotTab,
} from "../screenshot-list";
import {
  deleteScreenshot,
  knownCharacters,
  loadCharacters,
  loadScreenshots,
  pictureUrl,
  thumbnailUrl,
  useScreenshots,
  type ScreenshotCharacter,
} from "../screenshots";
import {
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shell";
import { fmt } from "../storage";
import { UploadDialog } from "../upload-dialog";
import "../screenshots.css";

type ScreenshotsSearch = {
  character?: string;
  tab?: ScreenshotTab;
  /** Such as "2026-12". */
  month?: string;
  /** The picture that is open, by its hash. */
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

/** Everyone in the account who has screenshots, once someone is logged in. */
function useCharacters(loggedIn: boolean) {
  const [characters, setCharacters] = useState(knownCharacters);
  const [failed, setFailed] = useState(false);
  const missing = loggedIn && !characters && !failed;
  useEffect(() => {
    if (!missing) return;
    let current = true;
    loadCharacters().then(
      (found) => current && setCharacters(found),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [missing]);
  return {
    characters,
    failed,
    /** Asks again, such as when they changed. */
    reload() {
      setCharacters(undefined);
      setFailed(false);
    },
  };
}

const Tiles = memo(function Tiles({
  pictures,
  open,
}: {
  pictures: Screenshot[];
  open: (hash: string) => void;
}) {
  return (
    <div className="shots">
      {pictures.map((picture) => (
        <button
          key={picture.hash}
          id={"shot-" + picture.hash}
          className="shot"
          title={joined(picture, "title")}
          onClick={() => open(picture.hash)}
        >
          <img
            src={thumbnailUrl(picture.hash)}
            alt=""
            loading="lazy"
            decoding="async"
          />
          <b>{joined(picture, "title")}</b>
          <span>{joined(picture, "detail")}</span>
          <time dateTime={picture.taken}>{shortLabel(picture.taken)}</time>
        </button>
      ))}
    </div>
  );
});

/** A picture as large as fits, with everything it was taken for. */
function Viewer({
  picture,
  previous,
  next,
  show,
  remove,
}: {
  picture?: Screenshot;
  previous?: Screenshot;
  next?: Screenshot;
  show: (hash?: string) => void;
  remove: (picture: Screenshot) => Promise<void>;
}) {
  // Stays while the window closes.
  const [last, setLast] = useState(picture);
  if (picture && picture !== last) setLast(picture);
  const [busy, setBusy] = useState(false);
  /** The one that could not be deleted. */
  const [failed, setFailed] = useState<Screenshot>();
  // So that the ones beside it are there right away.
  useEffect(() => {
    for (const beside of [next, previous])
      if (beside) new Image().src = pictureUrl(beside.hash);
  }, [next, previous]);
  const shown = picture ?? last;
  if (!shown) return null;
  const step = (to: Screenshot | undefined, label: string, icon: ReactNode) => (
    <Button
      size="sm"
      variant="tile"
      aria-label={label}
      disabled={!to}
      // Keeps the focus on it at either end, so that the arrow keys still work.
      focusableWhenDisabled
      onClick={() => to && show(to.hash)}
    >
      {icon}
    </Button>
  );
  return (
    <Dialog open={!!picture} onOpenChange={(open) => !open && show()}>
      <DialogContent
        title={joined(shown, "title")}
        className="viewer"
        finalFocus={() => document.getElementById("shot-" + shown.hash)}
        onKeyDown={(event) => {
          const to =
            event.key === "ArrowLeft"
              ? previous
              : event.key === "ArrowRight"
                ? next
                : undefined;
          if (to) show(to.hash);
        }}
      >
        <div className="viewer-stage">
          <img
            key={shown.hash}
            src={pictureUrl(shown.hash)}
            alt={"Screenshot of " + joined(shown, "title")}
            width={shown.width}
            height={shown.height}
            style={{
              // In place until all of it is here.
              backgroundImage: `url(${thumbnailUrl(shown.hash)})`,
              aspectRatio: `${shown.width} / ${shown.height}`,
              width: `min(100cqw, ${shown.width}px, 100cqh * ${shown.width / shown.height})`,
            }}
          />
        </div>
        <div className="viewer-bar">
          <div className="viewer-steps">
            {step(previous, "Newer screenshot", <ChevronLeft />)}
            {step(next, "Older screenshot", <ChevronRight />)}
          </div>
          <div className="viewer-about">
            {joined(shown, "detail") && <b>{joined(shown, "detail")}</b>}
            <time dateTime={shown.taken}>{fullLabel(shown.taken)}</time>
            {failed === shown && (
              <span className="open-problem" role="alert">
                Couldn't delete it. Try again.
              </span>
            )}
          </div>
          <div className="viewer-actions">
            <a
              className={buttonVariants({ size: "sm", variant: "tile" })}
              href={pictureUrl(shown.hash)}
              target="_blank"
            >
              Full size
            </a>
            <ConfirmButton
              key={shown.hash}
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
}: {
  pictures: Screenshot[];
  foldDeaths: boolean;
  view?: string;
  open: (hash: string) => void;
  /** Goes on to another from the one that is open, or closes it. */
  show: (hash?: string) => void;
  remove: (picture: Screenshot) => Promise<void>;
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
  const at = visible.findIndex(({ hash }) => hash === view);
  const opened = visible[at] ?? pictures.find(({ hash }) => hash === view);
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
          show((next ?? previous)?.hash);
        }}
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

function ScreenshotsPage() {
  const navigate = Route.useNavigate();
  const { account, failed } = useAccount();
  const { characters, failed: missing, reload } = useCharacters(!!account);
  if (account === undefined)
    return (
      <Shell title="Screenshots" closable className="page-waiting">
        {null}
      </Shell>
    );
  if (!account)
    return (
      <Message>
        {failed ? (
          <p>Couldn't reach your account. Reload the page to try again.</p>
        ) : (
          <>
            <p>Log in to see the screenshots in your account.</p>
            {/* An ordinary link, as it leaves the site. */}
            <a href={loginUrl()} className={buttonVariants()}>
              Log in with Discord
            </a>
          </>
        )}
      </Message>
    );
  /** Shows whoever some were added to. */
  const added = (character: string) => {
    reload();
    void navigate({ search: { character } });
  };
  if (missing) return <Failed retry={reload} />;
  if (!characters) return <Waiting />;
  if (!characters.length)
    return (
      <Message>
        <p>There are no screenshots in your account.</p>
        <p>
          You can add those that RuneLite has taken, and the Dink plugin can add
          new ones as you play.
        </p>
        <div className="share-actions">
          <UploadDialog account={account} added={added}>
            Add screenshots
          </UploadDialog>
          <Button variant="tile" onClick={() => showAccount(true)}>
            Set up Dink
          </Button>
        </div>
      </Message>
    );
  return (
    <Gallery
      account={account}
      characters={characters}
      reload={reload}
      added={added}
    />
  );
}

function Gallery({
  account,
  characters,
  reload,
  added,
}: {
  account: Account;
  characters: ScreenshotCharacter[];
  /** Looks up again who has screenshots. */
  reload: () => void;
  /** Called when some were added, with whose they are. */
  added: (character: string) => void;
}) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { players, player } = useLinkedFile();
  const [query, setQuery] = useState("");
  // Whoever is picked on the other pages, unless this one was asked for someone.
  const shownName = players.find(({ id }) => id === player)?.name;
  const character =
    (search.character && findPlayer(characters, search.character)) ||
    (shownName && findPlayer(characters, shownName)) ||
    characters[0];
  const { pictures: all, status } = useScreenshots(character.id);
  // What was asked for may still be on its way.
  const loading = status === "loading";
  const retry = () => void loadScreenshots(character.id);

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
    await deleteScreenshot(hash);
    // They are not listed anymore.
    if (all.length === 1 && status === "complete") reload();
  };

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
      title={"Screenshots - " + character.name}
      closable
      bar={
        characters.length > 1 && (
          <OptionSelect
            className="character-select"
            label="Character"
            options={characters
              .map(({ name }) => ({ value: name, label: name }))
              .sort((a, b) => alphabetical.compare(a.label, b.label))}
            value={character.name}
            onChange={(name) => {
              setQuery("");
              // The other pages follow, if they are open there.
              const open = findPlayer(players, name);
              if (open) void showPlayer(open.id);
              void navigate({ search: { tab, character: name } });
            }}
          />
        )
      }
      footer={
        <>
          <span>Only you can see these</span>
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
                  {!onPhone() && (
                    <UploadDialog
                      size="sm"
                      account={account}
                      shown={character.name}
                      added={added}
                    >
                      Add screenshots
                    </UploadDialog>
                  )}
                </div>
              }
            />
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
