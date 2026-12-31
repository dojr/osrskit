import { memo, useDeferredValue, useMemo, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { localDay } from "../../shared/time";
import { OptionSelect } from "../../shared/shell";
import { fmt } from "../storage/storage";
import { chosenDays, type Day, type Seen } from "./history";
import { WhatChanged } from "./history-changes";
import { dayLabel, WealthChart } from "./history-chart";
import { ItemList, placeNames, Title, type Row } from "./history-items";
import { findSeen } from "./history-state";
import { useLoaded } from "./use-loaded";

/** When and where items that match were last recorded. */
const LastSeen = memo(function LastSeen({
  items,
  term,
  latest,
}: {
  items: Seen[];
  term: string;
  latest: string;
}) {
  const [gone, stored] = useMemo(() => {
    const rows = (seen: Seen[]) =>
      seen.map(({ day, places, quantity, price, ...item }): Row => ({
        ...item,
        note:
          (day === latest ? "" : "Last seen " + dayLabel(day) + " in ") +
          placeNames(
            places
              .toSorted((a, b) => b.quantity - a.quantity)
              .map(({ name, quantity }) => `${name} (${fmt(quantity)})`),
          ),
        quantity: fmt(quantity),
        value: (price ?? 0) * quantity,
      }));
    const found = items.filter(
      ({ id, name }) =>
        name.toLowerCase().includes(term) || (id && String(id) === term),
    );
    return [
      rows(found.filter(({ day }) => day !== latest)),
      rows(found.filter(({ day }) => day === latest)),
    ];
  }, [items, term, latest]);
  if (!gone.length && !stored.length)
    return <div className="empty">Not in your history</div>;
  return (
    <>
      {gone.length > 0 && (
        <section>
          <Title count={gone.length}>Not in your latest export</Title>
          <ItemList key={term} rows={gone} />
        </section>
      )}
      {stored.length > 0 && (
        <section>
          <Title count={stored.length}>In your latest export</Title>
          <ItemList key={term} rows={stored} />
        </section>
      )}
    </>
  );
});

/** A character's days, or where an item was if something is searched for. */
export function DaysView({
  days,
  query,
  from,
  to,
  choose,
}: {
  days: Day[];
  query: string;
  from?: string;
  to?: string;
  choose: (days: { from?: string; to?: string }) => void;
}) {
  // Drawing the results can take longer than typing the next letter.
  const term = useDeferredValue(query.trim().toLowerCase());
  const searching = query.trim() !== "";
  // Every day is read, so only once something is searched for.
  const [wanted, setWanted] = useState(searching);
  if (searching && !wanted) setWanted(true);
  const load = useMemo(
    () => (wanted ? () => findSeen(days) : undefined),
    [wanted, days],
  );
  const { data: seen, failed } = useLoaded(load);

  const latest = days[days.length - 1];
  if (searching)
    return (
      <ScrollArea className="pane-scroll" key="search">
        {seen ? (
          <LastSeen items={seen} term={term} latest={latest.day} />
        ) : (
          <div className="empty" role="status">
            {failed
              ? "Some of your history can't be read."
              : "Looking through your history..."}
          </div>
        )}
      </ScrollArea>
    );
  if (days.length < 2)
    return (
      <div className="empty history-first">
        <h2 className="osrs-text-bold">
          Your history starts{" "}
          {latest.day === localDay(Date.now())
            ? "today"
            : "on " + dayLabel(latest.day)}
        </h2>
        <p>
          Come back with a new export on another day to see how your wealth and
          items changed.
        </p>
        <p>
          The site keeps one export a day, and only on days you open it here.
          Nothing is recorded while the site is closed.
        </p>
      </div>
    );
  const [start, end] = chosenDays(days, from, to);
  const options = (days: Day[]) =>
    days.toReversed().map(({ day }) => ({ value: day, label: dayLabel(day) }));
  return (
    <ScrollArea className="pane-scroll" key="days">
      <WealthChart days={days} />
      <section>
        <h2 className="log-title osrs-text-bold">What changed</h2>
        <div className="history-days">
          <span>From</span>
          <OptionSelect
            label="Compare from"
            options={options(days.slice(0, end))}
            value={days[start].day}
            onChange={(from) => choose({ from, to: days[end].day })}
          />
          <span>to</span>
          <OptionSelect
            label="Compare to"
            options={options(days.slice(1))}
            value={days[end].day}
            // An earlier day than the first one starts over from a week before.
            onChange={(to) => choose({ from: days[start].day, to })}
          />
        </div>
      </section>
      <WhatChanged from={days[start]} to={days[end]} />
    </ScrollArea>
  );
}
