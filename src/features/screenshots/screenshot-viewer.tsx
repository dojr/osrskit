import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ConfirmButton } from "../../shared/confirm-button";
import {
  formatUtcLongDateTime,
  formatUtcLongMonthYear,
  formatUtcMediumDate,
  formatUtcShortDateTime,
  parseWallClock,
} from "../../shared/time";
import { useTimeline } from "../timeline/timeline-state";
import { openPicture, type OpenPicture } from "./local-picture";
import type { Screenshot } from "./screenshot-list";
import { pictureUrl, thumbnailUrl } from "./screenshots";

// The time is on the player's own clock, so it is shown as it is.
export const dateLabel = (taken: string) =>
  formatUtcMediumDate(parseWallClock(taken));
export const fullLabel = (taken: string) =>
  formatUtcLongDateTime(parseWallClock(taken));
export const shortLabel = (taken: string) =>
  formatUtcShortDateTime(parseWallClock(taken));
export const monthLabel = (month: string) =>
  formatUtcLongMonthYear(parseWallClock(month + "-01T00:00:00"));

/** Everything it was taken for, such as "Attack, Strength". */
export const joined = ({ events }: Screenshot, part: "title" | "detail") =>
  events
    .map((event) => event[part])
    .filter(Boolean)
    .join(", ");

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
export function ScreenshotViewer({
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
  const pictures = useTimeline((s) => s.pictures);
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
