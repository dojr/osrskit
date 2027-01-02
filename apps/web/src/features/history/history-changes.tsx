import { memo, useMemo } from "react";
import { categoryInfo, fmt } from "../storage/storage";
import {
  changeValue,
  compareDays,
  totalChange,
  totalPlaces,
  type Change,
  type Changes,
  type Day,
  type PlaceChange,
} from "./history";
import { dayLabel, signed } from "./history-chart";
import { ItemList, placeNames, Title, type Row } from "./history-items";
import { readPlaces } from "./history-state";
import { useLoaded } from "./use-loaded";

const changeRows = (changes: Change[], sign: string) =>
  changes.map((change): Row => ({
    ...change,
    note:
      placeNames(change.from) +
      (change.from.length && change.to.length ? " to " : "") +
      placeNames(change.to),
    quantity: sign + fmt(change.quantity),
    value: changeValue(change),
  }));

function PlaceList({
  title,
  note,
  places,
}: {
  title: string;
  note: string;
  places: PlaceChange[];
}) {
  if (!places.length) return null;
  return (
    <section>
      <Title count={places.length}>{title}</Title>
      <p className="history-note">{note}</p>
      <div className="history-list">
        {places.map(({ category, name, items, value }) => {
          const Icon = categoryInfo(category)[1];
          return (
            <div className="history-row" key={category + "/" + name}>
              <span className="potion-icon">
                <Icon aria-hidden />
              </span>
              <span className="history-item">
                <b>{name}</b>
                <span>
                  {fmt(items)} {items === 1 ? "item" : "items"}
                </span>
              </span>
              <span className="history-amount">
                {value > 0 && <span>{fmt(value)} GP</span>}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Adds up to how much the total changed between the days. */
function Summary({
  from,
  to,
  changes: { gained, lost, appeared, vanished },
}: {
  from: Day;
  to: Day;
  changes: Changes;
}) {
  if (from.value === undefined || to.value === undefined)
    return (
      <p className="history-note">
        Prices were unavailable on{" "}
        {dayLabel((from.value === undefined ? from : to).day)}, so there is no
        total for that day.
      </p>
    );
  const total = to.value - from.value;
  const parts: [string, number][] = [
    ["Gained", totalChange(gained)],
    ["Lost", -totalChange(lost)],
    ["Newly recorded storages", totalPlaces(appeared)],
    ["Storages no longer recorded", -totalPlaces(vanished)],
  ];
  // The rest is what was there on both days, at another price.
  parts.push([
    "Price changes",
    total - parts.reduce((sum, [, value]) => sum + value, 0),
  ]);
  return (
    <dl className="history-sum">
      {parts
        .filter(([, value]) => value)
        .map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd data-tone={value > 0 ? "gain" : "loss"}>{signed(value)} GP</dd>
          </div>
        ))}
      <div>
        <dt>Total change</dt>
        <dd data-tone={total > 0 ? "gain" : total < 0 ? "loss" : undefined}>
          {signed(total)} GP
        </dd>
      </div>
    </dl>
  );
}

/** Everything that changed between two days. */
export const WhatChanged = memo(function WhatChanged(days: {
  from: Day;
  to: Day;
}) {
  const load = useMemo(
    () => async () => {
      const [before, after] = await Promise.all([
        readPlaces(days.from),
        readPlaces(days.to),
      ]);
      const changes = compareDays(before, after);
      return { from: days.from, to: days.to, changes };
    },
    [days.from, days.to],
  );
  const { data, failed } = useLoaded(load);
  const changes = data?.changes;
  const lists = useMemo(
    () =>
      changes && {
        gained: changeRows(changes.gained, "+"),
        lost: changeRows(changes.lost, "-"),
        moved: changeRows(changes.moved, ""),
      },
    [changes],
  );
  if (!data || !changes || !lists)
    return (
      <p className="history-note" role="status">
        {failed ? "One of these days can't be read." : "Loading..."}
      </p>
    );
  const { appeared, vanished } = changes;
  const same = !Object.values(changes).some((list) => list.length);
  return (
    <>
      <Summary {...data} />
      {same && (
        <p className="history-note">
          Nothing was gained, lost or moved between these days.
        </p>
      )}
      {lists.gained.length > 0 && (
        <section>
          <Title count={lists.gained.length}>Gained</Title>
          <ItemList rows={lists.gained} tone="gain" />
        </section>
      )}
      {lists.lost.length > 0 && (
        <section>
          <Title count={lists.lost.length}>Lost</Title>
          <ItemList rows={lists.lost} tone="loss" />
        </section>
      )}
      <PlaceList
        title="Newly recorded storages"
        note="The earlier export didn't have these, so their items may not be new. Items you moved there from elsewhere aren't counted."
        places={appeared}
      />
      <PlaceList
        title="Storages no longer recorded"
        note="The later export doesn't have these, so their items may still be there. CSVs leave out empty storages."
        places={vanished}
      />
      {lists.moved.length > 0 && (
        <section>
          <Title count={lists.moved.length}>Moved</Title>
          <ItemList rows={lists.moved} />
        </section>
      )}
    </>
  );
});
