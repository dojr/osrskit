import { Link } from "@tanstack/react-router";
import { OptionSelect, Panes } from "../../shared/shell";
import { Calendar } from "./loot-calendar";
import {
  statsViews,
  useLootLog,
  type StatsView,
  type ViewProps,
} from "./loot-log";
import { LuckView } from "./loot-luck-view";
import { Recap } from "./loot-recap";
import { Records } from "./loot-records";
import type { LootEntry } from "./loot-sources";
import { Trips } from "./loot-trips";
import type { LootSearch } from "./loot-view";

function NoDates({ what }: { what: string }) {
  return (
    <div className="empty stats-none">
      <p>
        {what} need dates, which only Loot Logger saves. Loot Tracker just keeps
        totals.
      </p>
      <p>Add a Loot Logger folder under Loot files to see them.</p>
    </div>
  );
}

const views = {
  records: Records,
  calendar: Calendar,
  trips: Trips,
  luck: LuckView,
  recap: Recap,
};
const viewNames = Object.entries(statsViews) as [StatsView, string][];
const isStatsView = (view: string): view is StatsView =>
  Object.hasOwn(statsViews, view);

/** What stands out in all of a character's loot, instead of a list of sources. */
export function LootStats({
  character,
  view,
  search,
  select,
  ...props
}: Omit<ViewProps, "log" | "link"> & {
  character: string;
  view: StatsView;
  /** The page's own, to link to its other parts. */
  search: LootSearch;
  select: (view: StatsView) => void;
}) {
  const log = useLootLog(character, props.entries, props.find);
  const link = (entry: LootEntry) => (
    <Link
      to="/loot"
      search={{ ...search, tab: undefined, source: entry.id, view: undefined }}
    >
      {entry.name}
    </Link>
  );
  const View = views[view];
  return (
    <Panes
      label="Stats"
      list={
        <div className="osrs-list">
          {viewNames.map(([key, label]) => (
            <Link
              key={key}
              className="osrs-list-item"
              to="/loot"
              search={{ ...search, view: key }}
              aria-current={key === view ? "page" : undefined}
              data-selected={key === view || undefined}
            >
              {label}
            </Link>
          ))}
        </div>
      }
      picker={
        <OptionSelect
          className="pane-picker"
          label="Stats"
          options={viewNames.map(([value, label]) => ({ value, label }))}
          value={view}
          onChange={(view) => isStatsView(view) && select(view)}
        />
      }
    >
      {!log ? (
        <div className="empty" role="status">
          Loading…
        </div>
      ) : log === "failed" ? (
        <div className="empty" role="alert">
          Your loot could not be read. Reload the page to try again.
        </div>
      ) : !log.dated.length && (view === "calendar" || view === "trips") ? (
        <NoDates what={statsViews[view] + (view === "trips" ? "" : "s")} />
      ) : (
        <View key={character} {...props} log={log} link={link} />
      )}
    </Panes>
  );
}
