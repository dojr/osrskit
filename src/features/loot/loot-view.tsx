import { Link } from "@tanstack/react-router";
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
import { decodeKill, logTime } from "./loot-data";
import { formatLocalMediumDate, formatLocalShortTime } from "../../shared/time";
import {
  killBars,
  lootItems,
  type FindItem,
  type LootEntry,
  type LootTab,
} from "./loot-sources";
import { loadKills } from "./loot-store";

export type LootSearch = {
  character?: string;
  tab?: LootTab;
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

export function KillChart({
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

const killsShown = 25;

export function LatestKills({
  entry,
  find,
  by,
  inspect,
}: {
  entry: LootEntry;
  find: FindItem;
  by: Valuation;
  inspect: (item: Item | MissingPiece) => void;
}) {
  const [kills, setKills] = useState<string[]>();
  const [shown, setShown] = useState(killsShown);
  const { key, log } = entry.source;
  useEffect(() => {
    let current = true;
    if (log)
      loadKills(key).then(
        (kills) => current && setKills(kills),
        () => current && setKills([]),
      );
    return () => {
      current = false;
    };
  }, [key, log]);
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
      {!log ? (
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

/** Items on their own, or with a source's kills under them. */
export function LootView({
  items,
  entry,
  count,
  character,
  find,
  by,
  searching,
}: {
  items: Item[];
  entry?: LootEntry;
  count: string;
  character: string;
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
            <>
              {entry.source.log && (
                <KillChart
                  days={entry.source.log.days}
                  count={count}
                  inspect={setDetail}
                />
              )}
              <LatestKills
                entry={entry}
                find={find}
                by={by}
                inspect={inspect}
              />
            </>
          )}
        </ItemMenu>
      </ScrollArea>
      <div className="log-detail-slot">
        <div className="log-detail">
          {detail ?? "Select an item to see its quantity and value."}
        </div>
      </div>
    </>
  );
}
