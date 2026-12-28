import { useEffect, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  dbLimitNotice,
  isDbLimited,
  isDbLimitError,
} from "../../shared/db-limit";
import { useItemIds } from "../../shared/prices";
import {
  formatUtcLongDateTime,
  formatUtcMediumDate,
  parseWallClock,
} from "../../shared/time";
import { fmt } from "../storage/storage";
import { coins, isLookedUp, type Highlight, type Timeline } from "./timeline";
import { IconIds } from "./timeline-item";
import { TreasureMap } from "./timeline-map";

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
  const [picture, setPicture] = useState<{
    url?: string;
    failed?: "missing" | "db-limit";
  }>({});
  useEffect(() => {
    if (!highlight) return;
    let url: string | undefined;
    let current = true;
    highlight.shot.read?.().then(
      (file) => {
        if (current) setPicture({ url: (url = URL.createObjectURL(file)) });
      },
      (error) =>
        current &&
        setPicture({
          failed:
            isDbLimitError(error) || isDbLimited() ? "db-limit" : "missing",
        }),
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
              {picture.failed === "db-limit"
                ? dbLimitNotice
                : "That picture isn't there anymore."}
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
            {formatUtcLongDateTime(parseWallClock(last.shot.taken))}
          </time>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Finds the icons of items, which can come in later than the rest. */
const useIconIds = useItemIds;

/** The map of a timeline, whose pictures can be opened. */
export function Journey({
  timeline,
  shared,
}: {
  timeline: Timeline;
  /** Whether it is someone else's to see too. */
  shared?: boolean;
}) {
  const { mixedUp, daysPlayed } = timeline;
  const shots = timeline.shots.filter((shot) => !isLookedUp(shot));
  const [viewed, setViewed] = useState<Highlight>();
  return (
    <IconIds value={useIconIds()}>
      {mixedUp && !shared && (
        <div className="alert timeline-notice" role="status">
          <span>
            {mixedUp.skill} goes from {mixedUp.from} down to {mixedUp.to} on{" "}
            {formatUtcMediumDate(new Date(mixedUp.date))}. These may be of two
            characters. Check what is ticked under Sources.
          </span>
        </div>
      )}
      <TreasureMap timeline={timeline} view={setViewed} />
      <p className="timeline-basis">
        From {fmt(shots.length)} screenshots, over {fmt(daysPlayed)} days. What
        has no screenshot may be missing.
      </p>
      <Viewer highlight={viewed} close={() => setViewed(undefined)} />
    </IconIds>
  );
}
