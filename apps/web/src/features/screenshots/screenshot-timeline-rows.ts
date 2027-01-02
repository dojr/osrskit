import type { Screenshot } from "./screenshot-list";

export type TimelineMonth = {
  month: string;
  total: number;
  shown: Screenshot[];
  deaths: Screenshot[];
};

export type TimelineRow =
  | { kind: "heading"; key: string; month: string; total: number }
  | {
      kind: "tiles";
      key: string;
      pictures: Screenshot[];
      first: boolean;
    }
  | {
      kind: "deaths";
      key: string;
      month: string;
      count: number;
      open: boolean;
    };

/**
 * Computes how many 120px-minimum columns fit in `width` (CSS px) at the given
 * `--osrs-px` scale, matching `repeat(auto-fill, minmax(calc(120 * var(--osrs-px)), 1fr))`
 * with `6 * var(--osrs-px)` padding and gap.
 */
export function gridColumns(width: number, gamePx: number): number {
  const unit = gamePx > 0 ? gamePx : 1;
  const minTile = 120 * unit;
  const gap = 6 * unit;
  const available = width - gap * 2;
  return Math.max(1, Math.floor((available + gap) / (minTile + gap)));
}

/** Flattens monthly sections and unfolded deaths into virtualizable rows. */
export function buildTimelineRows(
  months: TimelineMonth[],
  unfolded: readonly string[],
  columns: number,
): TimelineRow[] {
  const cols = Math.max(1, columns);
  const rows: TimelineRow[] = [];
  for (const { month, total, shown, deaths } of months) {
    rows.push({ kind: "heading", key: `heading:${month}`, month, total });
    for (let i = 0; i < shown.length; i += cols) {
      rows.push({
        kind: "tiles",
        key: `tiles:${month}:${i}`,
        pictures: shown.slice(i, i + cols),
        first: i === 0,
      });
    }
    if (deaths.length > 0) {
      const open = unfolded.includes(month);
      rows.push({
        kind: "deaths",
        key: `deaths:${month}`,
        month,
        count: deaths.length,
        open,
      });
      if (open) {
        for (let i = 0; i < deaths.length; i += cols) {
          rows.push({
            kind: "tiles",
            key: `deaths:${month}:${i}`,
            pictures: deaths.slice(i, i + cols),
            first: i === 0,
          });
        }
      }
    }
  }
  return rows;
}

/** Estimates a virtual row's CSS height before DOM measurement refines it. */
export function estimateRowHeight(
  row: TimelineRow,
  width: number,
  columns: number,
  gamePx: number,
): number {
  const unit = gamePx > 0 ? gamePx : 1;
  if (row.kind === "heading") return Math.round(28 * unit);
  if (row.kind === "deaths") return Math.round(24 * unit);
  const gap = 6 * unit;
  const cols = Math.max(1, columns);
  const tileWidth = Math.max(
    120 * unit,
    (width - gap * 2 - gap * (cols - 1)) / cols,
  );
  // 4:3 thumbnail + 3 text lines + tile & row padding.
  const thumbHeight = (tileWidth - 4 * unit) * 0.75;
  const textAndPadding = 54 * unit + (row.first ? gap * 2 : gap);
  return Math.round(thumbHeight + textAndPadding);
}
