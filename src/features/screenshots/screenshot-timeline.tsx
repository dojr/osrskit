import { ChevronDown, ChevronUp } from "lucide-react";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { fmt } from "../storage/storage";
import { LocalPicture } from "./local-picture";
import {
  byMonth,
  isDeath,
  isPicture,
  type Screenshot,
} from "./screenshot-list";
import {
  joined,
  monthLabel,
  ScreenshotViewer,
  shortLabel,
} from "./screenshot-viewer";
import { thumbnailUrl } from "./screenshots";

export const ScreenshotTiles = memo(function ScreenshotTiles({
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

/** How many more are added at a time, near the end of those that are shown. */
const tilesShown = 120;

/** Pictures by month, with the deaths of each folded unless they are the point. */
export function ScreenshotTimeline({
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
            {tiles.length > 0 && (
              <ScreenshotTiles pictures={tiles} open={openPicture} />
            )}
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
                {open ? (
                  <ChevronUp aria-hidden />
                ) : (
                  <ChevronDown aria-hidden />
                )}
              </button>
            )}
            {more.length > 0 && (
              <ScreenshotTiles pictures={more} open={openPicture} />
            )}
          </section>
        ))}
        {!full && <div ref={end} />}
      </ScrollArea>
      <ScreenshotViewer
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
