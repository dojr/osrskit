/** What the views of the Stats tab share, and how it is read. */
import { useEffect, useState, type ReactNode } from "react";
import { reportBrowserError } from "../../monitoring/report.browser";
import type { Valuation } from "../storage/log-sort";
import {
  dayOf,
  dayText,
  paceOf,
  readKills,
  type DatedKill,
  type Pace,
  type SourceKills,
  type Worth,
} from "./loot-insights";
import {
  driestStreak,
  ratesOf,
  type DropRates,
  type DryStreak,
} from "./loot-luck";
import type { FindItem, LootEntry } from "./loot-sources";
import { loadAllKills } from "./loot-store";

/** The tab about all of the loot together, instead of a kind of source. */
export const statsTab = "stats";
export const statsViews = {
  records: "Records",
  calendar: "Calendar",
  trips: "Trips",
  luck: "Luck",
  recap: "Recap",
};
export type StatsView = keyof typeof statsViews;

/** For what the page carries on without, which is otherwise never heard of. */
export const reportLootError = (error: unknown) =>
  reportBrowserError(error, { surface: "handled", operation: "loot" });

let loading: Promise<DropRates | null> | undefined;
/** Loaded only for luck. Null if that fails, such as while offline. */
export const loadRates = () =>
  (loading ??= import("./drop-rates.json").then(
    (rates): DropRates => rates.default,
    (error: unknown) => {
      reportLootError(error);
      // The next one tries again.
      loading = undefined;
      return null;
    },
  ));
export const timeText = (time: number) =>
  time ? dayText(dayOf(time)) : "No date";

/** Everything Loot Logger has of a character, read once for all of the views. */
export type LootLog = {
  sources: (SourceKills & {
    entry: LootEntry;
    pace: Pace;
    /** Only for sources with known drop rates. */
    dry?: DryStreak;
  })[];
  /** Every source's kills with dates, in order. */
  dated: DatedKill[];
};
export const worthOf =
  (find: FindItem): Worth =>
  (id) => {
    const [, price, alch] = find(id);
    return { price, alch };
  };
export const paceOfKills = (kills: DatedKill[]) =>
  paceOf(kills.map(({ time }) => time));

async function readLog(
  character: string,
  entries: LootEntry[],
  find: FindItem,
  stopped: () => boolean,
): Promise<LootLog | undefined> {
  const [kills, rates] = await Promise.all([
    loadAllKills(character),
    loadRates(),
  ]);
  const sources: LootLog["sources"] = [];
  let since = performance.now();
  for (const entry of entries) {
    const own = kills.get(entry.source.key);
    if (!own) continue;
    const read = readKills(own, sources.length, worthOf(find));
    const drops = rates ? ratesOf(rates, entry.source) : undefined;
    sources.push({
      ...read,
      entry,
      pace: paceOfKills(read.dated),
      dry: drops && driestStreak(own, drops),
    });
    // Lets the page respond in between, as there can be very many kills.
    if (performance.now() - since > 30) {
      await new Promise((resolve) => setTimeout(resolve));
      if (stopped()) return;
      since = performance.now();
    }
  }
  const dated = sources
    .flatMap(({ dated }) => dated)
    .sort((a, b) => a.time - b.time);
  return { sources, dated };
}

/** Undefined while it is being read. */
export function useLootLog(
  character: string,
  entries: LootEntry[],
  find: FindItem,
) {
  const [log, setLog] = useState<LootLog | "failed">();
  useEffect(() => {
    let current = true;
    readLog(character, entries, find, () => !current).then(
      (log) => current && log && setLog(log),
      (error: unknown) => {
        reportLootError(error);
        if (current) setLog("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [character, entries, find]);
  return log;
}

/** The heading's total, which switches between the two kinds of value. */
type ValueToggle = (value: number) => ReactNode;
export type ViewProps = {
  log: LootLog;
  entries: LootEntry[];
  find: FindItem;
  by: Valuation;
  toggle: ValueToggle;
  /** Whether it is not from the main game, such as from Leagues. */
  specialMode: boolean;
  /** The character's name, if it is known. */
  name?: string;
  /** Links to a source's own loot. */
  link: (entry: LootEntry) => ReactNode;
};
