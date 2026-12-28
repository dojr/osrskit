import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  dbLimitError,
  dbLimitNotice,
  isDbLimited,
  isDbLimitError,
  recordDbResponse,
  useDbLimited,
} from "../../shared/db-limit";
import { openTimeline, timelinePictureUrl } from "./shared-timeline";
import { Shell } from "../../shared/shell";
import { fmt } from "../storage/storage";
import { RelativeAge, TimeLeft } from "../../shared/relative-time";
import { buildTimeline } from "./timeline";
import { Journey } from "./timeline-journey";
import type { FoundTimeline } from "./timelines";

const titleOf = ({ name }: FoundTimeline) =>
  name ? `${name}'s timeline` : "A player's timeline";

/** Meta tags for a timeline that others can see, also for chats. */
export function timelineMeta(found?: FoundTimeline) {
  // They were shared with whoever gets the link, and not to be searched for.
  const unlisted = { name: "robots", content: "noindex" };
  if (!found) return [{ title: "Timeline | OSRSKit" }, unlisted];
  const title = titleOf(found);
  const { shots, days, cover } = found;
  return [
    { title: title + " | OSRSKit" },
    unlisted,
    { property: "og:site_name", content: "OSRSKit" },
    { property: "og:type", content: "website" },
    { property: "og:title", content: title },
    {
      property: "og:description",
      content: `${fmt(shots)} screenshots over ${fmt(days)} days`,
    },
    ...(cover
      ? [
          { property: "og:image", content: cover },
          // Discord shows the image small without this.
          { name: "twitter:card", content: "summary_large_image" },
        ]
      : []),
  ];
}

const Page = ({ children }: { children: ReactNode }) => (
  <Shell title="Timeline" windowless className="page-open">
    {children}
  </Shell>
);

/** Said in place of a timeline that is not there, with why. */
export const NoTimeline = ({ children }: { children: ReactNode }) => (
  <Page>
    <div className="timeline-welcome parchment">
      <h2>No timeline here</h2>
      <p>{children}</p>
      <Link to="/timeline" className={buttonVariants()}>
        Make your own
      </Link>
    </div>
  </Page>
);

/** Gets a picture, or one that is just large enough for a thumbnail. */
async function readPicture(id: string, hash: string, small?: boolean) {
  if (isDbLimited()) throw dbLimitError();
  const response = await fetch(timelinePictureUrl(id, hash, small));
  if (recordDbResponse(response)) throw dbLimitError();
  if (!response.ok) throw Error("Not there");
  return response.blob();
}

/** A timeline that someone lets others see. */
export function SharedTimeline({ found }: { found: FoundTimeline }) {
  const { id, name, verified, made, expires, pictures } = found;
  const dbLimited = useDbLimited();
  const [text, setText] = useState<string>();
  const [failed, setFailed] = useState<false | "error" | "db-limit">(false);
  useEffect(() => {
    if (failed || dbLimited) return;
    const stop = new AbortController();
    fetch("/timeline-data/" + id, { signal: stop.signal })
      .then((response) => {
        if (recordDbResponse(response)) throw dbLimitError();
        if (!response.ok) throw Error("Not there");
        return response.text();
      })
      .then(setText)
      .catch((error) => {
        if (!stop.signal.aborted)
          setFailed(isDbLimitError(error) ? "db-limit" : "error");
      });
    return () => stop.abort();
  }, [id, failed, dbLimited]);
  const timeline = useMemo(() => {
    if (!text) return;
    const { shots, price } = openTimeline(text, pictures, (hash, small) =>
      readPicture(id, hash, small),
    );
    return buildTimeline(shots, price);
  }, [id, text, pictures]);
  return (
    <Page>
      <div className="timeline-head">
        <h1>{name ?? "A player's timeline"}</h1>
        <p className="timeline-names" suppressHydrationWarning>
          {verified ? (
            <>
              Verified player. Updated{" "}
              <RelativeAge updated={new Date(made).toISOString()} suffix="." />
            </>
          ) : (
            <>
              Shared by a link, so not verified.
              {expires && <TimeLeft expires={expires} prefix=" " suffix="." />}
            </>
          )}
        </p>
      </div>
      {timeline ? (
        <>
          {dbLimited && (
            <div className="alert pile timeline-notice" role="alert">
              <span className="open-problem">{dbLimitNotice}</span>
            </div>
          )}
          <Journey key={id} timeline={timeline} shared />
        </>
      ) : failed === "db-limit" || dbLimited ? (
        <div className="alert pile timeline-notice" role="alert">
          <span className="open-problem">{dbLimitNotice}</span>
        </div>
      ) : failed ? (
        <div className="alert pile timeline-notice" role="alert">
          <span>Couldn't load this timeline.</span>
          <Button size="sm" onClick={() => setFailed(false)}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="empty">Loading…</div>
      )}
    </Page>
  );
}
