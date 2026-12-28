import { useMemo, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useServiceError } from "../../shared/server-error";
import { Shell } from "../../shared/shell";
import { loginUrl, showAccount, type Account } from "../account/account";
import { onPhone } from "../storage/linked-file";
import { findSame, type TimelineCharacter } from "../timeline/timeline";
import { openShots, useTimeline } from "../timeline/timeline-state";
import { ChooseShots } from "./choose-shots";
import { toScreenshots, withFolder } from "./screenshot-list";
import {
  loadScreenshots,
  savedShot,
  useScreenshotRows,
} from "./screenshots";

/** A window with only a message, for when there is nothing to browse. */
export const ScreenshotsMessage = ({ children }: { children: ReactNode }) => (
  <Shell title="Screenshots" closable className="page-fitted">
    <div className="empty shots-empty">{children}</div>
  </Shell>
);

export const ScreenshotsWaiting = () => (
  <Shell title="Screenshots" closable>
    <div className="empty">Loading…</div>
  </Shell>
);

export const ScreenshotsFailed = ({ retry }: { retry: () => void }) => {
  const serviceError = useServiceError();
  return (
    <ScreenshotsMessage>
      {serviceError ? (
        <p className="open-problem" role="alert">
          {serviceError.notice}
        </p>
      ) : (
        <>
          <p>Couldn't load your screenshots.</p>
          <Button onClick={retry}>Try again</Button>
        </>
      )}
    </ScreenshotsMessage>
  );
};

/** What the page is, for whoever has nothing to show on it. */
export function ScreenshotsWelcome({
  account,
  unreached,
}: {
  account?: Account | null;
  unreached: boolean;
}) {
  const serviceError = useServiceError();
  const others = account ? (
    <>
      There are no screenshots in your account. You can add some from the folder
      once it is open, and the Dink plugin can add new ones as you play.
    </>
  ) : serviceError ? (
    <span className="open-problem" role="alert">
      {serviceError.notice}
    </span>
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
    !unreached &&
    !serviceError && (
      // An ordinary link, as it leaves the site.
      <a href={loginUrl()} className={buttonVariants({ variant: "tile" })}>
        Log in with Discord
      </a>
    )
  );
  return (
    <ScreenshotsMessage>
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
    </ScreenshotsMessage>
  );
}

/** Everything of a character, the latest first, as far as it is loaded. */
export function usePictures({ sources }: TimelineCharacter) {
  const shots = useTimeline((s) => s.shots);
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
