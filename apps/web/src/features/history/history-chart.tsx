import {
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { formatUtcMediumDate } from "../../shared/time";
import { fmt } from "../storage/storage";
import type { Day } from "./history";

/** A saved day, such as "Dec 24, 2026". */
export const dayLabel = (day: string) => formatUtcMediumDate(Date.parse(day));

export const signed = (n: number) =>
  (n > 0 ? "+" : n < 0 ? "-" : "") + fmt(Math.abs(n));

/** More would run into each other. */
const mostDots = 60;

type Point = {
  day: Day;
  /** Where it goes, from 0 to 100. */
  x: number;
  value?: number;
  coins: number;
  /** Storages that the day before it did not have. */
  recorded: number;
};

/** What a character was worth on each day, with zero at the bottom. */
export function WealthChart({ days }: { days: Day[] }) {
  const [picked, setPicked] = useState<number>();
  const { points, most, lines, area } = useMemo(() => {
    const at = days.map(({ day }) => Date.parse(day));
    const span = at[at.length - 1] - at[0];
    const most = Math.max(
      1,
      ...days.map(({ value, coins }) => Math.max(value ?? 0, coins)),
    );
    const points = days.map((day, i): Point => ({
      day,
      x: ((at[i] - at[0]) / span) * 100,
      value: day.value === undefined ? undefined : (day.value / most) * 100,
      coins: (day.coins / most) * 100,
      recorded: i ? day.recorded - days[i - 1].recorded : 0,
    }));
    // Days without prices leave a gap.
    const runs: [number, number][][] = [[]];
    for (const { x, value } of points)
      if (value === undefined) runs.push([]);
      else runs[runs.length - 1].push([x, 100 - value]);
    const line = (run: [number, number][]) =>
      run.map(([x, y], i) => (i ? "L" : "M") + x + " " + y).join("");
    const drawn = runs.filter((run) => run.length > 1);
    return {
      points,
      most,
      lines: [
        drawn.map(line).join(""),
        line(points.map(({ x, coins }) => [x, 100 - coins])),
      ],
      area: drawn
        .map(
          (run) =>
            `${line(run)}L${run[run.length - 1][0]} 100L${run[0][0]} 100Z`,
        )
        .join(""),
    };
  }, [days]);

  const last = points.length - 1;
  const index = Math.min(picked ?? last, last);
  const { day, x, value, recorded } = points[index];
  const before = days[index - 1]?.value;
  const change =
    day.value !== undefined && before !== undefined
      ? day.value - before
      : undefined;
  const note =
    recorded > 0
      ? `${fmt(recorded)} more ${recorded === 1 ? "storage" : "storages"} recorded`
      : undefined;
  const worth =
    day.value === undefined ? "No prices that day" : fmt(day.value) + " GP";

  function point(event: PointerEvent<HTMLElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - left) / width) * 100;
    let nearest = 0;
    for (const [i, { x }] of points.entries())
      if (Math.abs(x - at) < Math.abs(points[nearest].x - at)) nearest = i;
    setPicked(nearest);
  }
  function step(event: KeyboardEvent) {
    const next = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageDown: index - 7,
      PageUp: index + 7,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(last, next)));
  }

  return (
    <section>
      <h2 className="log-title osrs-text-bold">Wealth over time</h2>
      <div className="wealth">
        <div className="wealth-day">
          <b>{dayLabel(day.day)}</b>
          <span className="wealth-value">
            GE value: <b>{worth}</b>
            {change ? " (" + signed(change) + ")" : ""}
          </span>
          <span className="wealth-coins">
            Coins: <b>{fmt(day.coins)}</b>
          </span>
          {note && <span className="wealth-note">{note}</span>}
        </div>
        <span className="wealth-end">{fmt(most)}</span>
        <div
          className="wealth-chart"
          role="slider"
          tabIndex={0}
          aria-label="Wealth by day"
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={index}
          aria-valuetext={[
            dayLabel(day.day),
            "GE value " + worth,
            "coins " + fmt(day.coins),
            note,
          ]
            .filter(Boolean)
            .join(", ")}
          onPointerDown={point}
          onPointerMove={point}
          onKeyDown={step}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <path className="wealth-area" d={area} />
            <path className="wealth-line" d={lines[0]} />
            <path className="wealth-coin-line" d={lines[1]} />
          </svg>
          {points.map(({ day, x, value, recorded }, i) => {
            // A day between two gaps has no line to show it.
            const alone =
              points[i - 1]?.value === undefined &&
              points[i + 1]?.value === undefined;
            if (
              value === undefined ||
              (points.length > mostDots && !alone && recorded <= 0)
            )
              return null;
            return (
              <span
                key={day.day}
                className={recorded > 0 ? "wealth-dot is-new" : "wealth-dot"}
                style={{ left: x + "%", bottom: value + "%" }}
              />
            );
          })}
          <span className="wealth-at" style={{ left: x + "%" }} />
          {value !== undefined && (
            <span
              className="wealth-dot is-picked"
              style={{ left: x + "%", bottom: value + "%" }}
            />
          )}
        </div>
        <div className="wealth-ends">
          <span>{dayLabel(days[0].day)}</span>
          <span>{dayLabel(days[last].day)}</span>
        </div>
        {points.some(({ recorded }) => recorded > 0) && (
          <p className="wealth-key">
            <span className="wealth-dot is-new" /> More storages were recorded,
            so not all of the change is new wealth.
          </p>
        )}
      </div>
    </section>
  );
}
