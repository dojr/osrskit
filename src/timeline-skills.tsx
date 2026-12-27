import { useEffect, useMemo, useRef, useState } from "react";
import { fmt } from "./storage";
import { addDays, daysBetween, levelOn, type Timeline } from "./timeline";

/** One colour from dark to light, checked to be told apart by everyone. */
const steps = [
  { from: 1, label: "1-49", color: "#6b4a1c" },
  { from: 50, label: "50-69", color: "#8a601f" },
  { from: 70, label: "70-79", color: "#ab7824" },
  { from: 80, label: "80-89", color: "#cc922c" },
  { from: 90, label: "90-98", color: "#ecb040" },
  { from: 99, label: "99", color: "#ffd976" },
];
const colorOf = (level: number) =>
  steps.findLast(({ from }) => level >= from)!.color;
const mediumDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const dateOn = (start: string, day: number) =>
  mediumDate.format(new Date(addDays(start, day)));

// In game pixels, as the text is.
const left = 78;
const rowHeight = 18;
const top = 4;
const deathsHeight = 56;

/** The first of some months, far enough apart to write them out. */
function ticks({ start, end }: Timeline, width: number) {
  const room = Math.max(1, Math.floor((width - left) / 80));
  const first = new Date(start);
  const months: { day: number; label: string }[] = [];
  for (let i = 1; ; i++) {
    const date = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1),
    );
    const day = daysBetween(start, date.toISOString().slice(0, 10));
    if (day > end) break;
    months.push({
      day,
      label: new Intl.DateTimeFormat("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(date),
    });
  }
  const every = Math.ceil(months.length / room);
  return months.filter((_, i) => i % every === 0);
}

/** Every skill's levels over time, in the order that they reached 99. */
export function SkillChart({ timeline }: { timeline: Timeline }) {
  const { start, end, skills, deaths, gaps } = timeline;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<{ day: number; row: number; y: number }>();
  useEffect(() => {
    const element = box.current!;
    const measure = () =>
      setWidth(
        element.clientWidth /
          (parseFloat(getComputedStyle(element).fontSize) / 16),
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const rows = useMemo(() => {
    const maxed = (steps: [number, number][]) =>
      steps.find(([, level]) => level === 99)?.[0];
    return skills
      .map(({ name, steps }) => ({ name, steps, maxed: maxed(steps) }))
      .sort(
        (a, b) =>
          (a.maxed ?? Infinity) - (b.maxed ?? Infinity) ||
          b.steps.at(-1)![1] - a.steps.at(-1)![1] ||
          a.name.localeCompare(b.name),
      );
  }, [skills]);
  const weeks = useMemo(() => {
    const weeks: number[] = [];
    for (const [day, count] of deaths) {
      const week = Math.floor(day / 7);
      weeks[week] = (weeks[week] ?? 0) + count;
    }
    return weeks;
  }, [deaths]);
  const most = Math.max(1, ...weeks.filter(Boolean));

  const across = Math.max(1, width - left);
  const x = (day: number) => left + (day / (end + 1)) * across;
  const bottom = top + rows.length * rowHeight;
  const base = timeline.deathTotal ? bottom + deathsHeight : bottom;
  const height = base + 22;
  const barWidth = Math.max(1.5, x(7) - x(0) - 1.5);

  const row = at && rows[at.row];
  const week = at && Math.floor(at.day / 7);
  return (
    <section className="skill-chart">
      <h2>Every skill</h2>
      <ul className="skill-key" aria-label="Colours">
        {steps.map(({ label, color }) => (
          <li key={label}>
            <i style={{ background: color }} />
            {label}
          </li>
        ))}
        {timeline.deathTotal > 0 && (
          <li>
            <i className="skill-deaths" />
            Deaths
          </li>
        )}
        {gaps.length > 0 && (
          <li>
            <i className="skill-gap" />
            No screenshots
          </li>
        )}
      </ul>
      <div className="skill-plot" ref={box}>
        {width > 0 && (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="When each skill reached each level, and deaths by week. The table below has the same."
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const scale = width / box.width;
              const day = Math.floor(
                (((event.clientX - box.left) * scale - left) / across) *
                  (end + 1),
              );
              const y = (event.clientY - box.top) * scale;
              setAt(
                day < 0 || day > end
                  ? undefined
                  : { day, row: Math.floor((y - top) / rowHeight), y },
              );
            }}
            onPointerLeave={() => setAt(undefined)}
          >
            {rows.map(({ name, steps }, i) => {
              const y = top + i * rowHeight;
              // Only where the colour changes.
              const parts: { day: number; color: string }[] = [];
              for (const [day, level] of steps) {
                const color = colorOf(level);
                if (parts.at(-1)?.color !== color) parts.push({ day, color });
              }
              return (
                <g key={name}>
                  <text x={0} y={y + 12.5}>
                    {name}
                  </text>
                  {parts.map(({ day, color }, i) => {
                    const next = parts[i + 1];
                    const to = next ? x(next.day) - 1.5 : x(end + 1);
                    return (
                      <rect
                        key={day + color}
                        x={x(day)}
                        y={y + 2}
                        width={Math.max(0, to - x(day))}
                        height={rowHeight - 5}
                        fill={color}
                      />
                    );
                  })}
                </g>
              );
            })}
            {gaps.map(({ from, to }) => (
              <rect
                key={from}
                className="skill-gap"
                x={x(daysBetween(start, from))}
                y={0}
                width={
                  x(daysBetween(start, to) + 1) - x(daysBetween(start, from))
                }
                height={base}
              />
            ))}
            {timeline.deathTotal > 0 && (
              <>
                <text x={0} y={base - 20}>
                  Deaths
                </text>
                <text x={0} y={base - 5} className="skill-note">
                  a week
                </text>
                {weeks.map((count, i) => {
                  const height = (count / most) * (deathsHeight - 22);
                  return (
                    <g key={i}>
                      <rect
                        className="skill-deaths"
                        x={x(i * 7)}
                        y={base - height}
                        width={barWidth}
                        height={height}
                      />
                      {count === most && weeks.indexOf(most) === i && (
                        <text
                          x={Math.min(width - 14, x(i * 7) + barWidth / 2)}
                          y={base - height - 3}
                          textAnchor="middle"
                        >
                          {fmt(count)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </>
            )}
            <line x1={left} x2={width} y1={base} y2={base} />
            {ticks(timeline, width).map(({ day, label }) => (
              <g key={day}>
                <line x1={x(day)} x2={x(day)} y1={base} y2={base + 4} />
                <text
                  className="skill-note"
                  x={x(day)}
                  y={base + 17}
                  textAnchor={x(day) > width - 40 ? "end" : "middle"}
                >
                  {label}
                </text>
              </g>
            ))}
            {at && (
              <line
                className="skill-cross"
                x1={x(at.day)}
                x2={x(at.day)}
                y1={0}
                y2={base}
              />
            )}
          </svg>
        )}
        {at && (
          <div
            className="skill-tip"
            style={{
              // Beside the pointer, on the side with more room.
              top: `calc(${at.y} * var(--osrs-px))`,
              ...(x(at.day) > width / 2
                ? { right: `calc(${width - x(at.day) + 8} * var(--osrs-px))` }
                : { left: `calc(${x(at.day) + 8} * var(--osrs-px))` }),
            }}
          >
            <b>{dateOn(start, at.day)}</b>
            {row && (
              <span>
                {row.name} {levelOn(row, at.day) ?? "not known yet"}
              </span>
            )}
            {timeline.deathTotal > 0 && (
              <span>
                {fmt(weeks[week!] ?? 0)}{" "}
                {weeks[week!] === 1 ? "death" : "deaths"} that week
              </span>
            )}
          </div>
        )}
      </div>
      <details>
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Skill</th>
              <th scope="col">First seen</th>
              <th scope="col">Last seen</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, steps }) => {
              const [first, last] = [steps[0], steps.at(-1)!];
              return (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>
                    {first[1]} on {dateOn(start, first[0])}
                  </td>
                  <td>
                    {last[1]} on {dateOn(start, last[0])}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </section>
  );
}
