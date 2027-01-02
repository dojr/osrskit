import { useMemo, type ReactNode } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PaneHeading } from "../../shared/shell";
import type { Valuation } from "../storage/log-sort";
import { fmt } from "../storage/storage";
import {
  averagePerHour,
  compact,
  findTrips,
  lengthText,
  median,
  minimumTrip,
  perHour,
  readKills,
  type Trip,
} from "./loot-insights";
import {
  paceOfKills,
  statsViews,
  timeText,
  worthOf,
  type ViewProps,
} from "./loot-log";
import type { FindItem } from "./loot-sources";

const tripsShown = 5;
function TripTable({
  trips,
  count,
  name,
}: {
  trips: Trip[];
  count: string;
  /** What was looted, when that is not the same for all of them. */
  name?: (trip: Trip) => ReactNode;
}) {
  return (
    <table className="loot-table stats-table">
      <thead>
        <tr>
          <th>Date</th>
          {name && <th className="stats-wide stats-name">Mostly</th>}
          <th>{count}</th>
          <th>Time</th>
          <th>Value</th>
          <th>GP/hour</th>
        </tr>
      </thead>
      <tbody>
        {trips
          .toSorted((a, b) => b.value - a.value)
          .slice(0, tripsShown)
          .map((trip) => {
            const rate = perHour(trip);
            return (
              <tr key={trip.start}>
                <td>{timeText(trip.start)}</td>
                {name && (
                  <td className="stats-wide stats-name">{name(trip)}</td>
                )}
                <td>{fmt(trip.kills)}</td>
                <td>{lengthText(trip.length)}</td>
                <td>{compact.format(trip.value)}</td>
                <td>{rate === undefined ? "-" : compact.format(rate)}</td>
              </tr>
            );
          })}
      </tbody>
    </table>
  );
}

const tooShort = `Trips under ${minimumTrip.minutes} minutes or ${minimumTrip.kills} kills are too short for GP/hour.`;
const averageText = (average: { gp: number; length: number }) =>
  compact.format(average.gp) + " over " + lengthText(average.length);

/** A source's own trips, for under its loot. */
export function SourceTrips({
  kills,
  count,
  find,
  by,
}: {
  /** Encoded, oldest first. */
  kills: string[];
  /** What to call them, such as "Kills" or "Opened". */
  count: string;
  find: FindItem;
  by: Valuation;
}) {
  const { trips, pace } = useMemo(() => {
    const { dated } = readKills(kills, 0, worthOf(find));
    const pace = paceOfKills(dated);
    return { trips: findTrips(dated, [pace], by), pace };
  }, [kills, find, by]);
  const average = useMemo(() => averagePerHour(trips), [trips]);
  // Without either of these there is nothing to say that the kills do not.
  if (!average && pace.typical === undefined) return null;
  return (
    <section>
      <h2 className="log-title osrs-text-bold">Best trips</h2>
      <dl className="stats-facts">
        {average && (
          <div>
            <dt>GP/hour:</dt> <dd>{averageText(average)}</dd>
          </div>
        )}
        {pace.typical !== undefined && (
          <div>
            <dt>Typical time {count === "Kills" ? "per kill" : "for each"}:</dt>{" "}
            <dd>{lengthText(pace.typical)}</dd>
          </div>
        )}
        <div>
          <dt>Trips:</dt> <dd>{fmt(trips.length)}</dd>
        </div>
      </dl>
      <TripTable trips={trips} count={count} />
      <p className="stats-note">
        A trip ends after {lengthText(pace.limit)} without loot
        {pace.limit === 2 * (pace.typical ?? 0) &&
          ", twice the usual kill"}. {tooShort}
      </p>
    </section>
  );
}

export function Trips({ log, by, toggle, link }: ViewProps) {
  const paces = useMemo(() => log.sources.map(({ pace }) => pace), [log]);
  const trips = useMemo(
    () => findTrips(log.dated, paces, by),
    [log, paces, by],
  );
  const average = useMemo(() => averagePerHour(trips), [trips]);
  const sources = useMemo(
    () =>
      log.sources
        .flatMap(({ entry, dated, pace }, source) => {
          const average = averagePerHour(findTrips(dated, paces, by));
          return average ? [{ source, entry, pace, average }] : [];
        })
        .sort((a, b) => b.average.gp - a.average.gp),
    [log, paces, by],
  );
  const typical = median(trips.map(({ length }) => length));
  return (
    <>
      <PaneHeading
        title={statsViews.trips}
        stats={[
          ["Trips", fmt(trips.length)],
          ...(typical
            ? ([["Typical trip", lengthText(typical)]] as [string, string][])
            : []),
          ...(average
            ? ([["GP/hour", averageText(average)]] as [string, string][])
            : []),
        ]}
      >
        {toggle(trips.reduce((total, { value }) => total + value, 0))}
      </PaneHeading>
      <ScrollArea className="pane-scroll">
        <h2 className="log-title osrs-text-bold">Best trips</h2>
        <TripTable
          trips={trips}
          count="Looted"
          name={({ sources }) => {
            const [[top]] = [...sources].sort((a, b) => b[1] - a[1]);
            return link(log.sources[top].entry);
          }}
        />
        {sources.length > 0 && (
          <>
            <h2 className="log-title osrs-text-bold">GP/hour by source</h2>
            <table className="loot-table stats-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Time each</th>
                  <th className="stats-wide">Time spent</th>
                  <th>GP/hour</th>
                </tr>
              </thead>
              <tbody>
                {sources.map(({ source, entry, pace, average }) => (
                  <tr key={source}>
                    <td>{link(entry)}</td>
                    <td>
                      {pace.typical === undefined
                        ? "-"
                        : lengthText(pace.typical)}
                    </td>
                    <td className="stats-wide">{lengthText(average.length)}</td>
                    <td>{compact.format(average.gp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <p className="stats-note">
          A trip ends after 10 minutes without loot, or twice the usual kill for
          slow ones such as raids. {tooShort}
        </p>
      </ScrollArea>
    </>
  );
}
