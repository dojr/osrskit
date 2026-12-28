import { Checkbox } from "@base-ui/react/checkbox";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { showAccount, useAccount } from "../account";
import { ChooseShots } from "../choose-shots";
import { ConfirmButton } from "../confirm-button";
import { onPhone, useLinkedFile } from "../linked-file";
import { nameKey } from "../players";
import { getLookups, loadIds } from "../prices";
import { folderCharacter, type PriceOf } from "../runelite-screenshots";
import {
  loadScreenshots,
  savedPicture,
  useScreenshotCharacters,
  useScreenshotRows,
} from "../screenshots";
import { OptionSelect, Shell, tabClass } from "../shell";
import { fmt } from "../storage";
import {
  buildTimeline,
  charactersOf,
  coins,
  guessMerged,
  sourcesOf,
  type Highlight,
  type Merged,
  type TimelineCharacter,
  type TimelineShot,
} from "../timeline";
import { IconIds } from "../timeline-item";
import { TreasureMap } from "../timeline-map";
import { SkillChart } from "../timeline-skills";
import {
  askAgain,
  forgetFolder,
  mergeSource,
  openShots,
  startTimeline,
  useTimeline,
} from "../timeline-state";
import "../screenshots.css";
import "../timeline.css";

type TimelineSearch = { character?: string; view?: "skills" };
export const Route = createFileRoute("/timeline")({
  validateSearch: (search: Record<string, unknown>): TimelineSearch => ({
    character:
      typeof search.character === "string" && search.character
        ? search.character
        : undefined,
    view: search.view === "skills" ? "skills" : undefined,
  }),
  head: () => ({ meta: [{ title: "Timeline | OSRSKit" }] }),
  component: TimelinePage,
});

const fullTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "UTC",
});
const mediumDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

const Page = ({ bar, children }: { bar?: ReactNode; children: ReactNode }) => (
  <Shell title="Timeline" windowless className="page-open" bar={bar}>
    {children}
  </Shell>
);

/** What the page is, for whoever has nothing to show on it. */
function Welcome({ loggedIn }: { loggedIn: boolean }) {
  const logIn = (
    <button onClick={() => showAccount(true)}>
      {onPhone() ? "Log in" : "log in"}
    </button>
  );
  return (
    <div className="timeline-welcome parchment">
      <h2>See how far you've come</h2>
      {onPhone() ? (
        <>
          <p>
            Open this page on the computer you play on, as that is where
            RuneLite keeps your screenshots.
          </p>
          {!loggedIn && <p>{logIn} to use the ones in your account.</p>}
        </>
      ) : (
        <ChooseShots
          found={openShots}
          note={
            <p>
              Nothing is uploaded. The names of your screenshots say what
              happened and when, and the pictures are shown from your own
              computer.
              {!loggedIn && (
                <> To use the ones in your account instead, {logIn}.</>
              )}
            </p>
          }
        >
          <p>
            RuneLite takes a screenshot of your levels, drops, quests and
            deaths. Choose its screenshots folder to turn them into a timeline.
          </p>
        </ChooseShots>
      )}
    </div>
  );
}

/** Which names are of the character that is shown, and choosing a folder. */
function Sources({
  character,
  characters,
  merged,
  open,
  setOpen,
}: {
  character: TimelineCharacter;
  characters: TimelineCharacter[];
  merged: Merged;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const all = characters
    .flatMap(({ sources }) => sources)
    .sort((a, b) => a.name.localeCompare(b.name));
  const hasFolder = all.some(({ count }) => count);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Sources</DialogTrigger>
      <DialogContent title="Sources" className="upload-dialog">
        <div className="timeline-sources">
          {all.length > 1 && (
            <fieldset>
              <legend>
                Tick everything that is of <b>{latestName(character)}</b>,
                including old names
              </legend>
              {all.map((source) => {
                const { name, count, account } = source;
                const theirs = character.sources.includes(source);
                return (
                  <label key={name}>
                    <Checkbox.Root
                      className="osrs-checkbox osrs-sprite"
                      checked={theirs}
                      // There is always one left.
                      disabled={theirs && character.sources.length === 1}
                      onCheckedChange={(checked) =>
                        mergeSource(
                          merged,
                          name,
                          checked ? character.id : undefined,
                        )
                      }
                    />
                    <span>
                      {name}{" "}
                      {hasFolder && (
                        <span className="muted">
                          {count > 0 && fmt(count)}
                          {account &&
                            (count > 0
                              ? ", also in your account"
                              : "in your account")}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}
          {!onPhone() && (
            <ChooseShots
              found={(shots, folder) => {
                openShots(shots, folder);
                setOpen(false);
              }}
            >
              <DialogDescription>
                {hasFolder
                  ? "Choose the folder again to add your latest screenshots, or another one to replace it."
                  : "Choose RuneLite's screenshots folder to add those that are not in your account. Nothing is uploaded."}
              </DialogDescription>
            </ChooseShots>
          )}
          {hasFolder && (
            <ConfirmButton
              confirm="Sure?"
              label="the folder's timeline from this browser"
              onConfirm={async () => forgetFolder()}
            >
              Remove folder
            </ConfirmButton>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A whole picture, as large as it fits. */
function Viewer({
  highlight,
  close,
}: {
  highlight?: Highlight;
  close: () => void;
}) {
  // Stays while the window closes.
  const [last, setLast] = useState(highlight);
  if (highlight && highlight !== last) setLast(highlight);
  const [picture, setPicture] = useState<{ url?: string; failed?: boolean }>(
    {},
  );
  useEffect(() => {
    if (!highlight) return;
    let url: string | undefined;
    let current = true;
    highlight.shot.read?.().then(
      (file) => {
        if (current) setPicture({ url: (url = URL.createObjectURL(file)) });
      },
      () => current && setPicture({ failed: true }),
    );
    return () => {
      current = false;
      setPicture({});
      if (url) URL.revokeObjectURL(url);
    };
  }, [highlight]);
  if (!last) return null;
  return (
    <Dialog open={!!highlight} onOpenChange={(open) => !open && close()}>
      <DialogContent title={last.title} className="viewer">
        <div className="viewer-stage timeline-whole">
          {picture.url && (
            <img src={picture.url} alt={"Screenshot of " + last.title} />
          )}
          {picture.failed && (
            <p className="open-problem" role="alert">
              That picture isn't there anymore.
            </p>
          )}
        </div>
        <div className="viewer-about timeline-about">
          {last.value ? (
            <b>
              {last.detail} ({coins(last.value)})
            </b>
          ) : (
            last.detail && <b>{last.detail}</b>
          )}
          <time dateTime={last.shot.taken}>
            {fullTime.format(new Date(last.shot.taken + "Z"))}
          </time>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const latestName = ({ sources }: TimelineCharacter) =>
  folderCharacter(sources[0].name);

/** Everyone in the folder and the account, and what is known of each. */
function useCharacters() {
  const { ready, shots, merged } = useTimeline();
  const { account } = useAccount();
  const found = useScreenshotCharacters(!!account);
  const saved = account ? found.characters : undefined;
  const { sources, all } = useMemo(() => {
    const sources = sourcesOf(shots, saved ?? []);
    const names = [
      ...(saved ?? []).map(({ name, past }) => [name, ...past]),
      ...(account?.characters ?? []).map(({ character, past }) => [
        character,
        ...past,
      ]),
    ];
    return {
      sources,
      all: {
        ...guessMerged(
          sources.map(({ name }) => name),
          names,
        ),
        ...merged,
      },
    };
  }, [shots, saved, account, merged]);
  return {
    /** Undefined until it is known. */
    characters: useMemo(
      () =>
        ready && account !== undefined && (!account || saved || found.failed)
          ? charactersOf(sources, all)
          : undefined,
      [ready, account, saved, found.failed, sources, all],
    ),
    merged: all,
    saved,
    failed: !!account && found.failed,
    reload: found.reload,
  };
}

/** Everything of a character, once it is all here. */
function useShots(character?: TimelineCharacter) {
  const { shots } = useTimeline();
  const sources = character?.sources;
  const accounts = useMemo(
    () => sources?.flatMap(({ account }) => account ?? []) ?? [],
    [sources],
  );
  const { rows, status } = useScreenshotRows(accounts);
  const all = useMemo((): TimelineShot[] => {
    const theirs = new Set(sources?.map(({ name }) => name));
    return [
      ...shots.filter(({ folder }) => theirs.has(folder)),
      ...rows.flatMap(({ character, rows }) =>
        rows.map(([taken, kind, title, hash, number, value, , , tier]) => ({
          id: [hash, kind, title].join("/"),
          folder: character,
          ...{ taken, kind, title, number, value, tier },
          read: (small?: boolean) => savedPicture(hash, small),
        })),
      ),
    ];
  }, [shots, sources, rows]);
  return {
    shots: status === "loading" ? undefined : all,
    failed: status === "failed",
    retry: () => accounts.forEach((id) => void loadScreenshots(id)),
  };
}

function TimelinePage() {
  const { pictures } = useTimeline();
  const { account, failed: unreached } = useAccount();
  const { characters, merged, saved, ...list } = useCharacters();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { players, player } = useLinkedFile();
  useEffect(() => void startTimeline(), []);
  // Collection log items are only worth something once the prices are known.
  const [price, setPrice] = useState<PriceOf>();
  useEffect(() => {
    let current = true;
    void getLookups().then(({ prices }) => {
      if (current) setPrice(() => (name: string) => prices.price("", name));
    });
    return () => {
      current = false;
    };
  }, []);

  // Their icons can come in later.
  const [iconId, setIconId] = useState<Awaited<ReturnType<typeof loadIds>>>();
  useEffect(() => {
    let current = true;
    void loadIds().then((find) => current && setIconId(() => find));
    return () => {
      current = false;
    };
  }, []);

  const [choosing, setChoosing] = useState(false);
  const named = (name?: string) =>
    name &&
    characters?.find(({ sources }) =>
      sources.some(
        (source) => nameKey(folderCharacter(source.name)) === nameKey(name),
      ),
    );
  const count = ({ sources }: TimelineCharacter) =>
    sources.reduce((sum, { count }) => sum + count, 0);
  const character =
    named(search.character) ||
    // Whoever is picked on the other pages, or else the one with the most.
    named(players.find(({ id }) => id === player)?.name) ||
    characters?.toSorted((a, b) => count(b) - count(a))[0];
  const { shots, ...rows } = useShots(character);

  const failed =
    !account && unreached ? (
      <div className="alert pile timeline-notice" role="alert">
        <span>Couldn't reach your account. Reload the page to try again.</span>
      </div>
    ) : (
      (list.failed || rows.failed) && (
        <div className="alert pile timeline-notice" role="alert">
          <span>Couldn't load all the screenshots in your account.</span>
          <Button size="sm" onClick={list.failed ? list.reload : rows.retry}>
            Try again
          </Button>
        </div>
      )
    );
  if (!characters)
    return (
      <Page>
        <div className="empty">Loading…</div>
      </Page>
    );
  if (!character)
    return (
      <Page>
        {failed}
        <Welcome loggedIn={!!account} />
      </Page>
    );

  const name = latestName(character);
  // The account may also know of names that there is no folder of.
  const before = [
    ...character.sources.map((source) => folderCharacter(source.name)),
    ...character.sources.flatMap(
      ({ account }) => saved?.find(({ id }) => id === account)?.past ?? [],
    ),
  ].filter(
    (other, i, all) =>
      nameKey(other) !== nameKey(name) &&
      all.findIndex((same) => nameKey(same) === nameKey(other)) === i,
  );
  const several = characters.length > 1 || character.sources.length > 1;
  return (
    <Page
      bar={
        <>
          {characters.length > 1 && (
            <OptionSelect
              className="character-select"
              label="Character"
              options={characters.map((character) => ({
                value: character.id,
                label: latestName(character),
              }))}
              value={character.id}
              onChange={(id) =>
                void navigate({
                  search: {
                    ...search,
                    character: latestName(
                      characters.find((character) => character.id === id)!,
                    ),
                  },
                })
              }
            />
          )}
          {(several || !onPhone()) && (
            <Sources
              character={character}
              characters={characters}
              merged={merged}
              open={choosing}
              setOpen={setChoosing}
            />
          )}
        </>
      }
    >
      <div className="timeline-head">
        <div>
          <h1>{name}</h1>
          <p className="timeline-names">
            {before.length > 0
              ? "Before that " + before.join(", ")
              : several && (
                  <>
                    Changed your name?{" "}
                    <button onClick={() => setChoosing(true)}>
                      Add the old one
                    </button>
                  </>
                )}
          </p>
        </div>
        <nav className="osrs-tabs-list" aria-label="Views">
          {([undefined, "skills"] as const).map((view) => (
            <Link
              key={view ?? "journey"}
              className={tabClass}
              to="/timeline"
              search={{ ...search, view }}
              aria-current={search.view === view ? "page" : undefined}
              data-active={search.view === view || undefined}
            >
              {view ? "Skills" : "Journey"}
            </Link>
          ))}
        </nav>
      </div>
      {failed}
      {count(character) > 0 && (pictures === "ask" || pictures === "no") && (
        <div className="alert pile timeline-notice" role="status">
          <span>
            {pictures === "ask"
              ? "Allow the folder again to see your pictures and latest progress."
              : onPhone()
                ? "The pictures are on the computer you play on."
                : "Choose the folder again to see your pictures and latest progress."}
          </span>
          {pictures === "ask" ? (
            <Button size="sm" onClick={() => void askAgain()}>
              Allow
            </Button>
          ) : (
            !onPhone() && (
              <Button size="sm" onClick={() => setChoosing(true)}>
                Choose folder
              </Button>
            )
          )}
        </div>
      )}
      {price && shots ? (
        shots.length > 0 && (
          <IconIds value={iconId}>
            <Views
              // Starts over for someone else.
              key={character.id}
              shots={shots}
              price={price}
              view={search.view}
            />
          </IconIds>
        )
      ) : (
        <div className="empty">Loading…</div>
      )}
    </Page>
  );
}

function Views({
  shots,
  price,
  view,
}: {
  shots: TimelineShot[];
  price: PriceOf;
  view?: "skills";
}) {
  const timeline = useMemo(() => buildTimeline(shots, price)!, [shots, price]);
  const { mixedUp } = timeline;
  const [viewed, setViewed] = useState<Highlight>();
  return (
    <>
      {mixedUp && (
        <div className="alert timeline-notice" role="status">
          <span>
            {mixedUp.skill} goes from {mixedUp.from} down to {mixedUp.to} on{" "}
            {mediumDate.format(new Date(mixedUp.date))}. These may be of two
            characters. Check what is ticked under Sources.
          </span>
        </div>
      )}
      {view === "skills" ? (
        timeline.skills.length ? (
          <SkillChart timeline={timeline} />
        ) : (
          <div className="empty">There are no screenshots of levels.</div>
        )
      ) : (
        <TreasureMap timeline={timeline} view={setViewed} />
      )}
      <p className="timeline-basis">
        From {fmt(timeline.total)} screenshots, over {fmt(timeline.daysPlayed)}{" "}
        days. Anything without one is missing.
      </p>
      <Viewer highlight={viewed} close={() => setViewed(undefined)} />
    </>
  );
}
