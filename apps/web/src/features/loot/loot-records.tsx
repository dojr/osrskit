import { useCallback, useMemo, useState, type ReactNode } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PaneHeading } from "../../shared/shell";
import type { Item } from "../storage/data";
import type { MissingPiece } from "../storage/house-sets";
import { totalValue } from "../storage/log-sort";
import { fmt, ItemGrid } from "../storage/storage";
import { best, countDays, dayText, gpText } from "./loot-insights";
import { statsViews, timeText, type LootLog, type ViewProps } from "./loot-log";
import { expectedText, rateText } from "./loot-luck";
import { lootItems, type LootEntry } from "./loot-sources";
import { LootDetail } from "./loot-view";

function RecordSet({
  title,
  date,
  items = [],
  children,
  inspect,
}: {
  title: string;
  date?: string;
  items?: (Item | MissingPiece)[];
  children: ReactNode;
  inspect: (item: Item | MissingPiece) => void;
}) {
  return (
    <section className="log-set">
      <h2>
        {title}
        {date && <small>{date}</small>}
      </h2>
      <div className="stats-record">
        {items.length > 0 && <ItemGrid items={items} inspect={inspect} />}
        <p>{children}</p>
      </div>
    </section>
  );
}

export function Records({
  log,
  entries,
  find,
  by,
  toggle,
  specialMode,
  link,
}: ViewProps) {
  const [detail, setDetail] = useState<ReactNode>();
  const inspect = useCallback(
    (item: Item | MissingPiece) => {
      if ("id" in item) return;
      setDetail(
        <span>
          <b>{item.item_name}</b> × {fmt(item.quantity)} ·{" "}
          {fmt(totalValue([item], by))} GP
        </span>,
      );
    },
    [by],
  );
  const records = useMemo(() => {
    const drop = best(log.sources, (loot) => loot.drop[by]);
    const kill = best(log.sources, (loot) => loot.kill[by]);
    const [day] = [...countDays(log.dated, by)].sort(
      ([, a], [, b]) => b.value - a.value,
    );
    return { drop, kill, day };
  }, [log, by]);
  const { drop, kill, day } = records;
  const largest = (list: LootEntry[], of: (entry: LootEntry) => number) =>
    list.reduce<LootEntry | undefined>(
      (most, entry) => (of(entry) > (most ? of(most) : 0) ? entry : most),
      undefined,
    );
  const value = ({ items }: LootEntry) => totalValue(items, by);
  // Totals, so these count what only Loot Tracker saw too.
  const killed = largest(
    entries.filter(({ source }) => source.type === "NPC"),
    ({ kills }) => kills,
  );
  const valuable = largest(entries, value);
  // Drop rates are different in special game modes.
  const dry = specialMode
    ? undefined
    : log.sources.reduce<LootLog["sources"][number] | undefined>(
        (most, source) =>
          (source.dry?.expected ?? 0) > (most?.dry?.expected ?? 0)
            ? source
            : most,
        undefined,
      );
  return (
    <>
      <PaneHeading
        title={statsViews.records}
        stats={[
          [
            "Times looted",
            fmt(entries.reduce((total, { kills }) => total + kills, 0)),
          ],
        ]}
      >
        {toggle(entries.reduce((total, entry) => total + value(entry), 0))}
      </PaneHeading>
      <ScrollArea className="pane-scroll">
        {drop && (
          <RecordSet
            title="Biggest drop"
            date={timeText(drop.found.time)}
            items={lootItems(
              [[drop.found.id, drop.found.quantity]],
              log.sources[drop.source].entry.name,
              find,
            )}
            inspect={inspect}
          >
            <b>
              {find(drop.found.id)[0]}
              {drop.found.quantity > 1 && " × " + fmt(drop.found.quantity)}
            </b>{" "}
            from {link(log.sources[drop.source].entry)}, worth{" "}
            <b>{gpText(drop.found.value)}</b>
          </RecordSet>
        )}
        {kill && (
          <RecordSet
            title="Best single loot"
            date={timeText(kill.found.time)}
            items={lootItems(
              kill.found.items,
              log.sources[kill.source].entry.name,
              find,
            )}
            inspect={inspect}
          >
            {link(log.sources[kill.source].entry)} gave{" "}
            <b>{gpText(kill.found.value)}</b> at once
          </RecordSet>
        )}
        {day && day[1].value > 0 && (
          <RecordSet title="Best day" date={dayText(day[0])} inspect={inspect}>
            <b>{gpText(day[1].value)}</b> from looting{" "}
            <b>{fmt(day[1].kills)}</b> {day[1].kills === 1 ? "time" : "times"},
            mostly from {link(log.sources[day[1].top].entry)}
          </RecordSet>
        )}
        {killed && (
          <RecordSet title="Most killed" inspect={inspect}>
            {link(killed)}, killed <b>{fmt(killed.kills)}</b>{" "}
            {killed.kills === 1 ? "time" : "times"}
          </RecordSet>
        )}
        {valuable && (
          <RecordSet title="Most valuable source" inspect={inspect}>
            {link(valuable)}, worth <b>{gpText(value(valuable))}</b> in total
          </RecordSet>
        )}
        {dry?.dry && (
          <RecordSet
            title="Longest dry streak"
            date={
              dry.dry.from && dry.dry.to
                ? timeText(dry.dry.from) + " to " + timeText(dry.dry.to)
                : undefined
            }
            items={[
              { id: String(dry.dry.rate.ids[0]), name: dry.dry.rate.name },
            ]}
            inspect={inspect}
          >
            <b>{fmt(dry.dry.kills)}</b> kills of {link(dry.entry)} without{" "}
            <b>{dry.dry.rate.name}</b>. At a rate of {rateText(dry.dry.rate)},{" "}
            {expectedText(dry.dry.expected)} were expected.
          </RecordSet>
        )}
        <p className="stats-note">
          {log.sources.length
            ? "Drops, single loots, days and streaks are from Loot Logger. The totals include Loot Tracker. "
            : "Loot Tracker only keeps totals. Add a Loot Logger folder to see your biggest drop and best day too. "}
          Values use today's prices.
        </p>
      </ScrollArea>
      {drop && (
        <LootDetail>{detail ?? "Select an item to see its value."}</LootDetail>
      )}
    </>
  );
}
