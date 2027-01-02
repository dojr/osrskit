import {
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
} from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { OptionSelect, PaneHeading } from "../../shared/shell";
import { formatUtcShortMonth } from "../../shared/time";
import { fmt } from "../storage/storage";
import {
  countDays,
  countSources,
  dayOf,
  dayText,
  gpText,
  killsIn,
  monthsOf,
  shades,
  yearOf,
  yearsOf,
  type Count,
} from "./loot-insights";
import { statsViews, type ViewProps } from "./loot-log";
import { LootDetail } from "./loot-view";

const units = [
  { value: "kills", label: "Times looted" },
  { value: "value", label: "GP" },
];
/** Weeks are columns, so left and right go a week back and forward. */
const steps: Record<string, number> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -7,
  ArrowRight: 7,
};

const DayGrid = memo(function DayGrid({
  year,
  shadeOf,
  textOf,
  selected,
  select,
  inspect,
}: {
  year: number;
  /** From 0 for a day without loot to 4. */
  shadeOf: (day: number) => number;
  textOf: (day: number) => string;
  selected: number;
  select: (day: number) => void;
  inspect: (day: number) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const dayIn = ({ target }: SyntheticEvent) =>
    Number((target instanceof HTMLElement && target.dataset.day) || NaN);
  const on = (act: (day: number) => void) => (event: SyntheticEvent) => {
    const day = dayIn(event);
    if (!Number.isNaN(day)) act(day);
  };
  function move(event: KeyboardEvent) {
    const next = dayIn(event) + steps[event.key];
    const button = grid.current?.querySelector<HTMLElement>(
      `[data-day="${next}"]`,
    );
    if (!button) return;
    event.preventDefault();
    button.focus();
    select(next);
  }
  return (
    <div
      ref={grid}
      className="calendar"
      onMouseOver={on(inspect)}
      onFocus={on(inspect)}
      onClick={on(select)}
      onKeyDown={move}
    >
      {monthsOf(year).map(({ offset, days }) => (
        <section key={days[0]}>
          <h3>{formatUtcShortMonth(days[0] * 86_400_000)}</h3>
          <div>
            {days.map((day, i) => (
              <button
                key={day}
                data-day={day}
                data-shade={shadeOf(day)}
                aria-label={textOf(day)}
                aria-pressed={day === selected}
                // One stop for the Tab key. The arrow keys go between days.
                tabIndex={day === selected ? 0 : -1}
                style={i ? undefined : { gridRowStart: offset + 1 }}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
});

export function Calendar({ log, by, toggle, link }: ViewProps) {
  const { dated } = log;
  const years = useMemo(() => yearsOf(dated), [dated]);
  const [picked, setPicked] = useState<number>();
  const year = picked && years.includes(picked) ? picked : years[0];
  const [unit, setUnit] = useState("kills");
  const [selected, select] = useState<number>();
  const [inspected, inspect] = useState<number>();

  const kills = useMemo(() => killsIn(dated, year), [dated, year]);
  const days = useMemo(() => countDays(kills, by), [kills, by]);
  const day =
    selected !== undefined && yearOf(selected) === year
      ? selected
      : Math.max(...days.keys());
  const amount = useCallback(
    (count: Count) => (unit === "value" ? count.value : count.kills),
    [unit],
  );
  const shadeOf = useMemo(() => {
    const shade = shades([...days.values()].map(amount));
    return (day: number) => {
      const count = days.get(day);
      return count ? shade(amount(count)) : 0;
    };
  }, [days, amount]);
  const textOf = useCallback(
    (day: number) => {
      const count = days.get(day);
      return (
        dayText(day) +
        ": " +
        (count
          ? "looted " + fmt(count.kills) + " times, " + gpText(count.value)
          : "no loot")
      );
    },
    [days],
  );
  const onDay = useMemo(
    () =>
      [
        ...countSources(
          kills.filter(({ time }) => dayOf(time) === day),
          by,
        ),
      ].sort(([, a], [, b]) => b.value - a.value || b.kills - a.kills),
    [kills, day, by],
  );
  const shown = inspected ?? day;
  const count = days.get(shown);
  const total = kills.reduce((total, kill) => total + kill[by], 0);
  return (
    <>
      <PaneHeading
        title={statsViews.calendar}
        stats={[
          ["Times looted", fmt(kills.length)],
          ["Days with loot", fmt(days.size)],
        ]}
        tools={
          <div className="pane-tools">
            <div className="sort-row">
              <span>Year:</span>
              <OptionSelect
                label="Year"
                options={years.map((year) => ({
                  value: String(year),
                  label: String(year),
                }))}
                value={String(year)}
                onChange={(year) => {
                  setPicked(Number(year));
                  inspect(undefined);
                }}
              />
            </div>
            <div className="sort-row">
              <span>Show:</span>
              <OptionSelect
                label="Show in the calendar"
                options={units}
                value={unit}
                onChange={setUnit}
              />
            </div>
          </div>
        }
      >
        {toggle(total)}
      </PaneHeading>
      <ScrollArea className="pane-scroll">
        <DayGrid
          year={year}
          shadeOf={shadeOf}
          textOf={textOf}
          selected={day}
          select={select}
          inspect={inspect}
        />
        <div className="calendar-key" aria-hidden>
          Less
          {[0, 1, 2, 3, 4].map((shade) => (
            <span key={shade} data-shade={shade} />
          ))}
          More
        </div>
        <h2 className="log-title osrs-text-bold">{dayText(day)}</h2>
        {onDay.length ? (
          <table className="loot-table stats-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Times looted</th>
                <th>{by === "alch" ? "High alch" : "GE value"}</th>
              </tr>
            </thead>
            <tbody>
              {onDay.map(([source, { kills, value }]) => (
                <tr key={source}>
                  <td>{link(log.sources[source].entry)}</td>
                  <td>{fmt(kills)}</td>
                  <td>{fmt(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="loot-none">No loot on this day.</p>
        )}
      </ScrollArea>
      <LootDetail>
        <span>
          <b>{dayText(shown)}</b> ·{" "}
          {count
            ? "Looted " +
              fmt(count.kills) +
              (count.kills === 1 ? " time" : " times") +
              " · " +
              gpText(count.value)
            : "No loot"}
        </span>
        {count && <span>Mostly {log.sources[count.top].entry.name}</span>}
      </LootDetail>
    </>
  );
}
