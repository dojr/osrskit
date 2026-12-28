import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ConfirmButton } from "../../shared/confirm-button";
import {
  getServiceError,
  isServiceUnavailable,
  probeImageError,
  useServiceError,
} from "../../shared/query-client";
import { serverErrorNotice } from "../../shared/server-error";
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
  if (picture.hash !== undefined) {
    if (!isServiceUnavailable()) new Image().src = pictureUrl(picture.hash);
  }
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
  const serviceError = useServiceError();
  // Stays while the window closes.
  const [last, setLast] = useState(picture);
  if (picture && picture !== last) setLast(picture);
  const [busy, setBusy] = useState(false);
  /** The one that could not be deleted. */
  const [failed, setFailed] = useState<{
    picture: Screenshot;
    message: string;
  }>();
  /** The cloud picture whose `<img>` failed to load. */
  const [imageFailed, setImageFailed] = useState<string>();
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
  const cloudUnavailable =
    shown.hash !== undefined && (!!serviceError || imageFailed === shown.id);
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
          {shown.hash !== undefined && serviceError ? (
            <p className="open-problem" role="alert">
              {serviceError.notice}
            </p>
          ) : shown.hash !== undefined && imageFailed === shown.id ? (
            <p className="open-problem" role="alert">
              Couldn't load this screenshot.
            </p>
          ) : src && width && height ? (
            <img
              key={shown.id}
              src={src}
              alt={"Screenshot of " + joined(shown, "title")}
              width={width}
              height={height}
              onError={
                shown.hash !== undefined
                  ? (event) => {
                      setImageFailed(shown.id);
                      void probeImageError(event.currentTarget.src);
                    }
                  : undefined
              }
              style={{
                // In place until all of it is here.
                backgroundImage:
                  shown.hash && !serviceError
                    ? `url(${thumbnailUrl(shown.hash)})`
                    : undefined,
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
            {failed?.picture === shown && (
              <span className="open-problem" role="alert">
                {failed.message}
              </span>
            )}
          </div>
          <div className="viewer-actions">
            {src && !cloudUnavailable && (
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
                disabled={busy || !!serviceError}
                onConfirm={async () => {
                  setBusy(true);
                  setFailed(undefined);
                  await remove(shown).catch((error) =>
                    setFailed({
                      picture: shown,
                      message:
                        getServiceError()?.notice ??
                        serverErrorNotice(
                          error,
                          "Couldn't delete it. Try again.",
                        ),
                    }),
                  );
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
