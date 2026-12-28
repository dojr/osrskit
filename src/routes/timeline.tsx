import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { showAccount, useAccount } from "../features/account/account";
import { ChooseShots } from "../features/screenshots/choose-shots";
import { timeIn } from "../features/account/dink";
import { onPhone } from "../features/storage/linked-file";
import { nameKey } from "../features/storage/players";
import { getLookups } from "../shared/prices";
import { folderCharacter, type PriceOf } from "../features/screenshots/runelite-screenshots";
import { loadScreenshots, savedShot, useScreenshotRows } from "../features/screenshots/screenshots";
import { OptionSelect, Shell } from "../shared/shell";
import {
  buildTimeline,
  looked99,
  skillLevel,
  type Timeline,
  type TimelineCharacter,
  type TimelineShot,
} from "../features/timeline/timeline";
import { Journey } from "../features/timeline/timeline-journey";
import { ShareTimeline } from "../features/timeline/timeline-share";
import {
  FolderNotice,
  latestName,
  Sources,
  useCharacters,
  usePicked,
} from "../features/timeline/timeline-sources";
import { skillsAt } from "../features/character/hiscores";
import { answerMaxed, openShots, useTimeline } from "../features/timeline/timeline-state";
import { read99s, readWhenMaxed } from "../features/timeline/timelines";
import "../features/screenshots/screenshots.css";
import "../features/timeline/timeline.css";

type TimelineSearch = { character?: string };
export const Route = createFileRoute("/timeline")({
  validateSearch: (search: Record<string, unknown>): TimelineSearch => ({
    character:
      typeof search.character === "string" && search.character
        ? search.character
        : undefined,
  }),
  head: () => ({ meta: [{ title: "Timeline | OSRSKit" }] }),
  component: TimelinePage,
});

const fullDay = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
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
        rows.map((row) => savedShot(character, row)),
      ),
    ];
  }, [shots, sources, rows]);
  return {
    shots: status === "loading" ? undefined : all,
    failed: status === "failed",
    retry: () => accounts.forEach((id) => void loadScreenshots(id)),
  };
}

/** A time as RuneLite names a screenshot, which is in that of this computer. */
const localTime = (utc: string) =>
  timeIn(
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    new Date(utc).getTime(),
  );

const found99s = new Map<string, Promise<TimelineShot[]>>();
/** Asks once for each character until the page is loaded again. */
function find99s(name: string) {
  let found = found99s.get(name);
  if (!found) {
    found = read99s(name).then((all) =>
      all.map(({ skill, from, to }) =>
        looked99(skill, localTime(from), localTime(to)),
      ),
    );
    found99s.set(name, found);
    found.catch(() => found99s.delete(name));
  }
  return found;
}
/**
 * Adds around when they got the 99s that there is no screenshot of, as far as Wise
 * Old Man knows. As with maxing, only those in the account are looked up.
 */
function useMissing99s(
  shots: TimelineShot[] | undefined,
  character?: TimelineCharacter,
) {
  const name =
    shots && character?.sources[0].account ? latestName(character) : undefined;
  const missing = useMemo(() => {
    const done = new Set(
      shots?.flatMap((shot) => (skillLevel(shot) === 99 ? shot.title : [])),
    );
    return skillsAt(new Date().toISOString()).some((skill) => !done.has(skill));
  }, [shots]);
  const [found, setFound] = useState<{ name: string; all: TimelineShot[] }>();
  useEffect(() => {
    if (!name || !missing) return;
    let current = true;
    find99s(name).then(
      (all) => current && setFound({ name, all }),
      // The map only goes without them.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [name, missing]);
  return useMemo(
    () =>
      shots && found && found.name === name ? [...shots, ...found.all] : shots,
    [shots, found, name],
  );
}

/**
 * Finds out when they maxed if the screenshots do not say. RuneProfile knows when,
 * and the hiscores if they have by now. Only those in the account are looked up, as
 * the server has their names already. Says whether to ask the player instead.
 */
function useAskMaxed(
  maybe: Timeline["maybeMaxed"],
  character?: TimelineCharacter,
) {
  const { maxed, asking } = useTimeline();
  const { taken, wasNot } =
    maybe && maxed[maybe.taken] === undefined ? maybe : {};
  const name =
    taken && !asking && character?.sources[0].account
      ? latestName(character)
      : undefined;
  /** The one that nothing is known of. */
  const [unknown, setUnknown] = useState<string>();
  useEffect(() => {
    if (!name || !taken) return;
    let current = true;
    readWhenMaxed(name)
      .catch(() => null)
      .then((found) => {
        if (!current) return;
        if (!found) setUnknown(taken);
        else if ("when" in found) answerMaxed(taken, found.when.map(localTime));
        else if (
          !wasNot &&
          skillsAt(taken).every((skill) => found.at99.includes(skill))
        )
          answerMaxed(taken, true);
      });
    return () => {
      current = false;
    };
  }, [name, taken, wasNot]);
  return !!taken && !wasNot && (!name || unknown === taken);
}

function TimelinePage() {
  const { account, failed: unreached } = useAccount();
  const { characters, merged, saved, ...list } = useCharacters();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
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
  const character = usePicked(characters, search.character);
  const { shots: taken, ...rows } = useShots(character);
  const shots = useMissing99s(taken, character);
  const { maxed } = useTimeline();
  const timeline = useMemo(
    () => (shots && price ? buildTimeline(shots, price, maxed) : undefined),
    [shots, price, maxed],
  );

  const maybe = timeline?.maybeMaxed;
  const askMaxed = useAskMaxed(maybe, character);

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
              keep={(character) =>
                void navigate({ search: { character }, replace: true })
              }
            />
          )}
        </>
      }
    >
      {failed}
      <FolderNotice
        className="alert pile timeline-notice"
        character={character}
        missing="your pictures and latest progress"
        choose={() => setChoosing(true)}
      />
      {maybe && askMaxed && (
        <div className="alert pile timeline-notice" role="status">
          <span>
            Did you max with 99 {maybe.skill} on{" "}
            {fullDay.format(new Date(maybe.taken + "Z"))}? Some of your other
            99s have no screenshot.
          </span>
          <Button size="sm" onClick={() => answerMaxed(maybe.taken, true)}>
            Yes
          </Button>
          <Button size="sm" onClick={() => answerMaxed(maybe.taken)}>
            No
          </Button>
        </div>
      )}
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
        {timeline && price && (
          <ShareTimeline
            key={character.id}
            name={name}
            timeline={timeline}
            price={price}
          />
        )}
      </div>
      {price && shots ? (
        timeline && (
          <Journey
            // Starts over for someone else.
            key={character.id}
            timeline={timeline}
          />
        )
      ) : (
        <div className="empty">Loading…</div>
      )}
    </Page>
  );
}
