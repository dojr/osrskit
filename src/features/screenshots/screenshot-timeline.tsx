import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { probeImageError, useServiceError } from "../../shared/query-client";
import { fmt } from "../storage/storage";
import { LocalPicture } from "./local-picture";
import {
  byMonth,
  isDeath,
  isPicture,
  type Screenshot,
} from "./screenshot-list";
import {
  buildTimelineRows,
  estimateRowHeight,
  gridColumns,
  type TimelineRow,
} from "./screenshot-timeline-rows";
import {
  joined,
  monthLabel,
  ScreenshotViewer,
  shortLabel,
} from "./screenshot-viewer";
import { thumbnailUrl } from "./screenshots";

/** Size of one game pixel in CSS px, read from --osrs-px (handles calc() values). */
function readGamePixel(el: HTMLElement): number {
  const probe = document.createElement("div");
  probe.style.width = "var(--osrs-px)";
  el.appendChild(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width > 0 ? width : 1;
}

export function ScreenshotTiles({
  pictures,
  open,
  columns,
  first,
  serviceUnavailable,
  failedHashes,
  onImageError,
}: {
  pictures: Screenshot[];
  open: (id: string) => void;
  columns?: number;
  first?: boolean;
  serviceUnavailable?: boolean;
  failedHashes?: ReadonlySet<string>;
  onImageError?: (hash: string, url: string) => void;
}) {
  return (
    <div
      className={
        columns === undefined
          ? "shots"
          : first
            ? "shots shots-row shots-row-first"
            : "shots shots-row"
      }
      style={
        columns === undefined
          ? undefined
          : { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }
      }
    >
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
          ) : serviceUnavailable || failedHashes?.has(picture.hash) ? (
            <div className="shot-unavailable" aria-hidden="true">
              <span>Unavailable</span>
            </div>
          ) : (
            <img
              src={thumbnailUrl(picture.hash)}
              alt=""
              loading="lazy"
              decoding="async"
              onError={(event) =>
                onImageError?.(picture.hash!, event.currentTarget.src)
              }
            />
          )}
          <b>{joined(picture, "title")}</b>
          <span>{joined(picture, "detail")}</span>
          <time dateTime={picture.taken}>{shortLabel(picture.taken)}</time>
        </button>
      ))}
    </div>
  );
}

const useIsomorphicLayoutEffect =
  typeof document !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Virtualized row renderer. Opts out of React Compiler memoization because
 * TanStack Virtual mutates the stable Virtualizer instance across scroll ticks.
 */
function VirtualizedTimelineRows({
  rows,
  width,
  columns,
  gamePx,
  scrollElement,
  openPicture,
  toggleDeaths,
  serviceUnavailable,
  failedHashes,
  onImageError,
}: {
  rows: TimelineRow[];
  width: number;
  columns: number;
  gamePx: number;
  scrollElement: HTMLElement | null;
  openPicture: (id: string) => void;
  toggleDeaths: (month: string) => void;
  serviceUnavailable: boolean;
  failedHashes: ReadonlySet<string>;
  onImageError: (hash: string, url: string) => void;
}) {
  "use no memo";

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    getItemKey: (index) => rows[index].key,
    estimateSize: (index) =>
      estimateRowHeight(rows[index], width, columns, gamePx),
    overscan: 6,
  });

  // Invalidate cached row measurements when container width or column count changes.
  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, width, columns, gamePx]);

  const virtualRows = virtualizer.getVirtualItems();

  return (
    <div
      className="shots-virtual"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualRows.map((virtualRow) => {
        const row = rows[virtualRow.index];
        return (
          <div
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={virtualizer.measureElement}
            className="shots-virtual-row"
            style={{ transform: `translateY(${virtualRow.start}px)` }}
          >
            {row.kind === "heading" ? (
              <h2 className="log-title osrs-text-bold">
                {monthLabel(row.month)} <b>{fmt(row.total)}</b>
              </h2>
            ) : row.kind === "deaths" ? (
              <button
                className="shot-deaths"
                aria-expanded={row.open}
                onClick={() => toggleDeaths(row.month)}
              >
                {row.open ? "Hide" : "Show"} {fmt(row.count)}{" "}
                {row.count === 1 ? "death" : "deaths"}
                {row.open ? (
                  <ChevronUp aria-hidden />
                ) : (
                  <ChevronDown aria-hidden />
                )}
              </button>
            ) : (
              <ScreenshotTiles
                pictures={row.pictures}
                open={openPicture}
                columns={columns}
                first={row.first}
                serviceUnavailable={serviceUnavailable}
                failedHashes={failedHashes}
                onImageError={onImageError}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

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
  onImageFailure,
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
  /** Called when cloud thumbnails fail with a non-DB-limit server error. */
  onImageFailure?: () => void;
}) {
  const serviceUnavailable = useServiceError() !== null;
  const [failedHashes, setFailedHashes] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const onImageError = useCallback(
    (hash: string, url: string) => {
      setFailedHashes((prev) => {
        if (prev.has(hash)) return prev;
        const next = new Set(prev);
        next.add(hash);
        return next;
      });
      void probeImageError(url).then((result) => {
        if (result === "server-error" || result === "service-unavailable")
          onImageFailure?.();
      });
    },
    [onImageFailure],
  );
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const [layout, setLayout] = useState({ width: 720, gamePx: 1 });

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    setScrollElement(
      container.closest<HTMLElement>("[data-slot=scroll-area-viewport]"),
    );

    const update = () => {
      const width = container.clientWidth;
      if (width <= 0) return;
      const gamePx = readGamePixel(container);
      setLayout((prev) =>
        prev.width === width && prev.gamePx === gamePx
          ? prev
          : { width, gamePx },
      );
    };
    update();

    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const columns = gridColumns(layout.width, layout.gamePx);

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

  const rows = useMemo(
    () => buildTimelineRows(months, unfolded, columns),
    [months, unfolded, columns],
  );

  const toggleDeaths = (month: string) =>
    setUnfolded((current) =>
      current.includes(month)
        ? current.filter((other) => other !== month)
        : [...current, month],
    );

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
        <div ref={containerRef}>
          <VirtualizedTimelineRows
            rows={rows}
            width={layout.width}
            columns={columns}
            gamePx={layout.gamePx}
            scrollElement={scrollElement}
            openPicture={openPicture}
            toggleDeaths={toggleDeaths}
            serviceUnavailable={serviceUnavailable}
            failedHashes={failedHashes}
            onImageError={onImageError}
          />
        </div>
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
