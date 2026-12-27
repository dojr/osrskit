import { Checkbox } from "@base-ui/react/checkbox";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useAccount } from "../account";
import { ChooseShots } from "../choose-shots";
import { ConfirmButton } from "../confirm-button";
import { onPhone, useLinkedFile } from "../linked-file";
import { nameKey } from "../players";
import { getLookups } from "../prices";
import { folderCharacter, type PriceOf } from "../runelite-screenshots";
import { OptionSelect, Shell, tabClass } from "../shell";
import { fmt } from "../storage";
import {
  buildTimeline,
  charactersOf,
  daysBetween,
  type Highlight,
  type TimelineCharacter,
} from "../timeline";
import { TreasureMap } from "../timeline-map";
import { Replay } from "../timeline-replay";
import { SkillChart } from "../timeline-skills";
import {
  askAgain,
  clearTimeline,
  mergeFolder,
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

/** Opens a folder, with the names that the account knows of each character. */
function useOpenShots() {
  const { account } = useAccount();
  return (
    ...[shots, folder]: Parameters<Parameters<typeof ChooseShots>[0]["found"]>
  ) =>
    openShots(
      shots,
      account?.characters.map(({ character, past }) => [character, ...past]) ??
        [],
      folder,
    );
}

const Page = ({ bar, children }: { bar?: ReactNode; children: ReactNode }) => (
  <Shell title="Timeline" windowless className="page-open" bar={bar}>
    {children}
  </Shell>
);

/** What the page is, for whoever has not chosen a folder. */
function Welcome() {
  const open = useOpenShots();
  return (
    <div className="timeline-welcome parchment">
      <h2>See how far you've come</h2>
      {onPhone() ? (
        <p>
          Open this page on the computer you play on, as that is where RuneLite
          keeps your screenshots.
        </p>
      ) : (
        <ChooseShots
          found={open}
          note={
            <p>
              Nothing is uploaded. The names of your screenshots say what
              happened and when, and the pictures are shown from your own
              computer.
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

/** Which folders are of the character that is shown, and choosing another. */
function Folders({
  character,
  characters,
  open,
  setOpen,
}: {
  character: TimelineCharacter;
  characters: TimelineCharacter[];
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const openChosen = useOpenShots();
  const counts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { shots } of characters)
      for (const { folder } of shots)
        counts.set(folder, (counts.get(folder) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  }, [characters]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Folders</DialogTrigger>
      <DialogContent title="Folders" className="upload-dialog">
        <div className="timeline-folders">
          {counts.length > 1 && (
            <fieldset>
              <legend>
                Tick the folders of <b>{folderCharacter(character.latest)}</b>,
                including old names
              </legend>
              {counts.map(([folder, count]) => {
                const theirs = character.folders.includes(folder);
                return (
                  <label key={folder}>
                    <Checkbox.Root
                      className="osrs-checkbox osrs-sprite"
                      checked={theirs}
                      // There is always one left.
                      disabled={theirs && character.folders.length === 1}
                      onCheckedChange={(checked) =>
                        mergeFolder(folder, checked ? character.id : undefined)
                      }
                    />
                    {folder} <span className="muted">{fmt(count)}</span>
                  </label>
                );
              })}
            </fieldset>
          )}
          <ChooseShots
            found={(shots, folder) => {
              openChosen(shots, folder);
              setOpen(false);
            }}
          >
            <DialogDescription>
              Choose the folder again to add your latest screenshots, or another
              one to replace it.
            </DialogDescription>
          </ChooseShots>
          <ConfirmButton
            confirm="Sure?"
            label="the timeline from this browser"
            onConfirm={async () => clearTimeline()}
          >
            Clear timeline
          </ConfirmButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A whole picture from this computer, as large as fits. */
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
          {last.detail && <b>{last.detail}</b>}
          <time dateTime={last.shot.taken}>
            {fullTime.format(new Date(last.shot.taken + "Z"))}
          </time>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TimelinePage() {
  const { status, shots, merged, pictures } = useTimeline();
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

  const [choosing, setChoosing] = useState(false);
  const characters = useMemo(
    () => charactersOf(shots, merged),
    [shots, merged],
  );
  const named = (name?: string) =>
    name &&
    characters.find(({ folders }) =>
      folders.some(
        (folder) => nameKey(folderCharacter(folder)) === nameKey(name),
      ),
    );
  const character =
    named(search.character) ||
    // Whoever is picked on the other pages, or else the one with the most.
    named(players.find(({ id }) => id === player)?.name) ||
    characters.toSorted((a, b) => b.shots.length - a.shots.length)[0];

  if (status === "starting")
    return (
      <Page>
        <div className="empty">Loading…</div>
      </Page>
    );
  if (status === "empty" || !character)
    return (
      <Page>
        <Welcome />
      </Page>
    );
  const name = folderCharacter(character.latest);
  return (
    <Page
      bar={
        <>
          {characters.length > 1 && (
            <OptionSelect
              className="character-select"
              label="Character"
              options={characters.map(({ latest }) => ({
                value: latest,
                label: folderCharacter(latest),
              }))}
              value={character.latest}
              onChange={(folder) =>
                void navigate({
                  search: { ...search, character: folderCharacter(folder) },
                })
              }
            />
          )}
          {!onPhone() && (
            <Folders
              character={character}
              characters={characters}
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
            {character.folders.length > 1
              ? "Before that " +
                character.folders.slice(1).map(folderCharacter).join(", ")
              : characters.length > 1 &&
                !onPhone() && (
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
      {(pictures === "ask" || pictures === "no") && (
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
      {price ? (
        <Views
          // Starts over for someone else.
          key={character.id}
          character={character}
          price={price}
          view={search.view}
        />
      ) : (
        <div className="empty">Loading…</div>
      )}
    </Page>
  );
}

function Views({
  character,
  price,
  view,
}: {
  character: TimelineCharacter;
  price: PriceOf;
  view?: "skills";
}) {
  const timeline = useMemo(
    () => buildTimeline(character.shots, price)!,
    [character.shots, price],
  );
  const { start, end, mixedUp } = timeline;
  /** Unless one is picked, it is the last. */
  const [picked, setPicked] = useState<number>();
  const day = Math.min(picked ?? end, end);
  const [viewed, setViewed] = useState<Highlight>();
  const replay = useRef<HTMLElement>(null);
  const goTo = useCallback(
    (month: string) => {
      const part = timeline.parts.find(
        (part) => "month" in part && part.month.month === month,
      );
      if (!part || !("month" in part)) return;
      const { highlights, days } = part.month;
      // The best of the month that has its picture in there.
      const best = highlights.find(({ shot }) =>
        timeline.scenes.some((scene) => scene.shot === shot),
      );
      setPicked(
        daysBetween(start, best ? best.shot.taken.slice(0, 10) : days[0].date),
      );
      replay.current?.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    },
    [timeline, start],
  );
  return (
    <>
      {mixedUp && (
        <div className="alert timeline-notice" role="status">
          <span>
            {mixedUp.skill} goes from {mixedUp.from} down to {mixedUp.to} on{" "}
            {mediumDate.format(new Date(mixedUp.date))}. These folders may be of
            two characters. Check them under Folders.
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
        <>
          <Replay
            ref={replay}
            timeline={timeline}
            day={day}
            setDay={setPicked}
            view={setViewed}
          />
          <TreasureMap timeline={timeline} goTo={goTo} view={setViewed} />
        </>
      )}
      <p className="timeline-basis">
        From the names of {fmt(timeline.total)} screenshots, over{" "}
        {fmt(timeline.daysPlayed)} days. Anything without one is missing.
      </p>
      <Viewer highlight={viewed} close={() => setViewed(undefined)} />
    </>
  );
}
