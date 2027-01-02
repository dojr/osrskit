import { Link } from "@tanstack/react-router";
import { ArrowLeftRight } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Item } from "../storage/data";
import { ItemMenu } from "../storage/favourites";
import type { MissingPiece } from "../storage/house-sets";
import {
  itemValue,
  sortItems,
  totalValue,
  type Valuation,
} from "../storage/log-sort";
import { fmt, ItemGrid } from "../storage/storage";
import { decodeKill, logTime, type Source } from "./loot-data";
import { reportLootError, type statsTab, type StatsView } from "./loot-log";
import { SourceLuck } from "./loot-luck-view";
import { formatLocalMediumDate, formatLocalShortTime } from "../../shared/time";
import {
  killBars,
  lootItems,
  type FindItem,
  type LootEntry,
  type LootTab,
} from "./loot-sources";
import { loadKills } from "./loot-store";
import { SourceTrips } from "./loot-trips";

export type LootSearch = {
  character?: string;
  tab?: LootTab | typeof statsTab;
  /** What the stats tab shows. */
  view?: StatsView;
  /** A source's ID, or `allItems`. */
  source?: string;
  sort?: string;
  /** How a source's items are sorted, apart from the list of sources. */
  items?: string;
  value?: "alch";
};

/** Sources with their kills and value, each opening its loot. */
export const SourceTable = memo(function SourceTable({
  entries,
  by,
  count,
  search,
  open,
}: {
  entries: LootEntry[];
  by: Valuation;
  count: string;
  search: LootSearch;
  open: () => void;
}) {
  return (
    <table className="loot-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>{count}</th>
          <th>{by === "alch" ? "High alch" : "GE value"}</th>
          <th>Last looted</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.id}>
            <td>
              <Link
                to="/loot"
                search={{ ...search, source: entry.id }}
                onClick={open}
              >
                {entry.name}
              </Link>
            </td>
            <td>{fmt(entry.kills)}</td>
            <td>{fmt(totalValue(entry.items, by))}</td>
            <td>{entry.last ? formatLocalMediumDate(entry.last) : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
});

function KillChart({
  days,
  count,
  inspect,
}: {
  days: [number, number][];
  count: string;
  inspect: (detail: ReactNode) => void;
}) {
  const bars = useMemo(() => killBars(days), [days]);
  // One bar would only repeat the total.
  if (bars.length < 2) return null;
  const most = Math.max(...bars.map(({ kills }) => kills));
  const short = (label: string) => label.replace("Week of ", "");
  return (
    <section>
      <h2 className="log-title osrs-text-bold">{count} over time</h2>
      <div className="loot-chart">
        <span className="loot-chart-most">{fmt(most)}</span>
        <div className="loot-bars">
          {bars.map(({ label, kills }) => {
            const show = () =>
              inspect(
                <span>
                  <b>{label}</b> · {fmt(kills)} {count.toLowerCase()}
                </span>,
              );
            return (
              <button
                key={label}
                aria-label={label + ": " + fmt(kills)}
                onMouseEnter={show}
                onFocus={show}
                onClick={show}
              >
                <span style={{ height: (kills / most) * 100 + "%" }} />
              </button>
            );
          })}
        </div>
        <div className="loot-chart-ends">
          <span>{short(bars[0].label)}</span>
          <span>{short(bars[bars.length - 1].label)}</span>
        </div>
      </div>
    </section>
  );
}

/** A source's kills from Loot Logger, once they are read. */
function useKills({ key, log }: Source) {
  const [kills, setKills] = useState<string[]>();
  useEffect(() => {
    let current = true;
    if (log)
      loadKills(key).then(
        (kills) => current && setKills(kills),
        (error: unknown) => {
          reportLootError(error);
          if (current) setKills([]);
        },
      );
    return () => {
      current = false;
    };
  }, [key, log]);
  return kills;
}

const killsShown = 25;
function LatestKills({
  entry,
  kills,
  find,
  by,
  inspect,
}: {
  entry: LootEntry;
  kills?: string[];
  find: FindItem;
  by: Valuation;
  inspect: (item: Item | MissingPiece) => void;
}) {
  const [shown, setShown] = useState(killsShown);
  const latest = useMemo(
    () =>
      (kills?.slice(-shown) ?? []).reverse().map((text) => {
        const { time, kc, items } = decodeKill(text);
        const at = time && logTime(time);
        return {
          date: at ? formatLocalMediumDate(at) : "No date",
          time: at ? formatLocalShortTime(at) : "",
          kc,
          items: sortItems(lootItems(items, entry.name, find), "value", by),
        };
      }),
    [kills, shown, entry.name, find, by],
  );
  return (
    <section>
      <h2 className="log-title osrs-text-bold">Latest loot</h2>
      {!entry.source.log ? (
        <p className="loot-none">
          Loot Tracker only keeps totals. Loot Logger records each kill.
        </p>
      ) : (
        latest.map(({ date, time, kc, items }, i) => (
          <section className="log-set" key={i}>
            <h2>
              {date}
              {time && <small>{time}</small>}
              {kc > 0 && <small>Kill count: {fmt(kc)}</small>}
            </h2>
            <ItemGrid items={items} inspect={inspect} />
          </section>
        ))
      )}
      {kills && kills.length > shown && (
        <div className="loot-more">
          <Button size="sm" onClick={() => setShown(shown + killsShown)}>
            Show more
          </Button>
        </div>
      )}
    </section>
  );
}

/** What a source gave over time, under its items. */
function SourceHistory({
  entry,
  count,
  specialMode,
  find,
  by,
  inspect,
  setDetail,
}: {
  entry: LootEntry;
  count: string;
  specialMode: boolean;
  find: FindItem;
  by: Valuation;
  inspect: (item: Item | MissingPiece) => void;
  setDetail: (detail: ReactNode) => void;
}) {
  const kills = useKills(entry.source);
  return (
    <>
      <SourceLuck entry={entry} specialMode={specialMode} />
      {entry.source.log && (
        <KillChart
          days={entry.source.log.days}
          count={count}
          inspect={setDetail}
        />
      )}
      {kills && <SourceTrips kills={kills} count={count} find={find} by={by} />}
      <LatestKills
        entry={entry}
        kills={kills}
        find={find}
        by={by}
        inspect={inspect}
      />
    </>
  );
}

/** A heading's total, which switches between the two kinds of value. */
export function ValueToggle({
  value,
  by,
  toggle,
}: {
  value: number;
  by: Valuation;
  toggle: () => void;
}) {
  return (
    <button
      className="value-toggle"
      title={
        by === "alch" ? "Show Grand Exchange value" : "Show high alch value"
      }
      onClick={toggle}
    >
      {by === "alch" ? "High alch" : "GE value"}: <b>{fmt(value)} GP</b>
      <ArrowLeftRight aria-hidden />
    </button>
  );
}

/** What is selected, under a pane. */
export const LootDetail = ({ children }: { children: ReactNode }) => (
  <div className="log-detail-slot">
    <div className="log-detail">{children}</div>
  </div>
);

/** Items on their own, or with a source's kills under them. */
export function LootView({
  items,
  entry,
  count,
  character,
  specialMode,
  find,
  by,
  searching,
}: {
  items: Item[];
  entry?: LootEntry;
  count: string;
  character: string;
  specialMode: boolean;
  find: FindItem;
  by: Valuation;
  searching: boolean;
}) {
  const [detail, setDetail] = useState<ReactNode>();
  const inspect = useCallback(
    (item: Item | MissingPiece) => {
      if ("id" in item) return;
      const value = itemValue(item, by);
      setDetail(
        <>
          <span>
            <b>{item.item_name}</b> × {fmt(item.quantity)}
            {value > 0 &&
              item.item_id !== "995" &&
              " · " + fmt(value) + (by === "alch" ? " GP high alch" : " GP")}
          </span>
          <span>#{item.item_id}</span>
        </>,
      );
    },
    [by],
  );
  if (!items.length) return <div className="empty">No matching items</div>;
  return (
    <>
      <ScrollArea className="pane-scroll">
        <ItemMenu character={character}>
          <ItemGrid items={items} inspect={inspect} />
          {entry && !searching && (
            <SourceHistory
              entry={entry}
              count={count}
              specialMode={specialMode}
              find={find}
              by={by}
              inspect={inspect}
              setDetail={setDetail}
            />
          )}
        </ItemMenu>
      </ScrollArea>
      <LootDetail>
        {detail ?? "Select an item to see its quantity and value."}
      </LootDetail>
    </>
  );
}
