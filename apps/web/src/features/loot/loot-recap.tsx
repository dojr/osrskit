import { Checkbox } from "@base-ui/react/checkbox";
import { useEffect, useMemo, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CopyButton } from "../../shared/copy-path";
import { OptionSelect, PaneHeading } from "../../shared/shell";
import {
  copyPicture,
  drawPicture,
  type Picture,
} from "../sharing/share-picture";
import { previewItems } from "../sharing/share-preview";
import {
  itemValue,
  sortItems,
  totalValue,
  type Valuation,
} from "../storage/log-sort";
import { fmt } from "../storage/storage";
import {
  best,
  countDays,
  countSources,
  dayText,
  findTrips,
  gpText,
  killsIn,
  lengthText,
  yearsOf,
  type Count,
} from "./loot-insights";
import { reportLootError, type LootLog, type ViewProps } from "./loot-log";
import { lootItems, type FindItem, type LootEntry } from "./loot-sources";

/** Loot from players has their names, which are not for others to see. */
const publicName = ({ name, source }: LootEntry) =>
  source.type === "PLAYER" ? "Another player" : name;

/** Sums up a year, or everything there is, in one picture. */
function recapOf(
  log: LootLog,
  entries: LootEntry[],
  find: FindItem,
  by: Valuation,
  year?: number,
  name?: string,
) {
  const kills = year ? killsIn(log.dated, year) : log.dated;
  // Loot Tracker's totals only count towards all time, as they have no dates.
  const counts: [LootEntry, Count][] = year
    ? [...countSources(kills, by)].map(([source, count]) => [
        log.sources[source].entry,
        count,
      ])
    : entries.map((entry) => [
        entry,
        { kills: entry.kills, value: totalValue(entry.items, by) },
      ]);
  const stacks = new Map<number, number>();
  for (const list of year
    ? log.sources.map(({ years }) => years.get(year)?.items ?? [])
    : entries.map(({ stacks }) => stacks))
    for (const [id, quantity] of list)
      stacks.set(id, (stacks.get(id) ?? 0) + quantity);
  const items = sortItems(lootItems([...stacks], "", find), "value", by)
    .filter((item) => itemValue(item, by) > 0)
    .slice(0, previewItems);

  const total = (of: (count: Count) => number) =>
    counts.reduce((sum, [, count]) => sum + of(count), 0);
  const [killed] = counts
    .filter(([{ source }]) => source.type === "NPC")
    .sort(([, a], [, b]) => b.kills - a.kills);
  const [valuable] = counts.toSorted(([, a], [, b]) => b.value - a.value);
  const drop = best(log.sources, (loot) => loot.drop[by], year);
  const [day] = [...countDays(kills, by)].sort(
    ([, a], [, b]) => b.value - a.value,
  );
  const trips = findTrips(
    kills,
    log.sources.map(({ pace }) => pace),
    by,
  );
  const facts: [string, string][] = [];
  if (killed)
    facts.push([
      "Most killed",
      publicName(killed[0]) + " × " + fmt(killed[1].kills),
    ]);
  if (valuable?.[1].value)
    facts.push([
      "Most valuable",
      publicName(valuable[0]) + ", " + gpText(valuable[1].value),
    ]);
  if (drop) {
    const { id, quantity, value } = drop.found;
    facts.push([
      "Biggest drop",
      find(id)[0] +
        (quantity > 1 ? " × " + fmt(quantity) : "") +
        ", " +
        gpText(value),
    ]);
  }
  if (day?.[1].value)
    facts.push(["Best day", dayText(day[0]) + ", " + gpText(day[1].value)]);
  if (trips.length)
    facts.push([
      "Time on trips",
      lengthText(trips.reduce((sum, { length }) => sum + length, 0)),
    ]);
  const whose = name ? name + "'s" : "My";
  const times = total(({ kills }) => kills);
  const value = total(({ value }) => value);
  const picture: Picture = {
    title: year ? whose + " " + year + " in loot" : whose + " loot of all time",
    description: "Looted " + fmt(times) + " times for " + gpText(value),
    facts,
    items: items.map(({ item_id, quantity }) => ({
      icon: Number(item_id),
      quantity,
    })),
  };
  return { picture, times, value };
}

/** The picture itself, exactly as it is copied. */
function RecapPicture({ picture }: { picture: Picture }) {
  const [drawn, setDrawn] = useState<{ url: string } | "failed">();
  useEffect(() => {
    let current = true;
    drawPicture(picture).then(
      (image) => {
        if (current) setDrawn({ url: URL.createObjectURL(image) });
      },
      (error: unknown) => {
        reportLootError(error);
        if (current) setDrawn("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [picture]);
  const url = typeof drawn === "object" ? drawn.url : undefined;
  // Once it is no longer shown.
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);
  const { title, description, facts = [] } = picture;
  const text = [title, description, ...facts.map((fact) => fact.join(": "))];
  if (drawn === "failed") return <p role="alert">Couldn't draw the picture.</p>;
  return url ? (
    <img className="recap-picture" src={url} alt={text.join(". ")} />
  ) : (
    <p role="status">Loading…</p>
  );
}

const allTime = "all";
export function Recap({ log, entries, find, by, toggle, name }: ViewProps) {
  const years = useMemo(() => yearsOf(log.dated), [log]);
  const [picked, setPicked] = useState<string>();
  const [named, setNamed] = useState(false);
  const options = [
    ...years.map((year) => ({ value: String(year), label: String(year) })),
    { value: allTime, label: "All time" },
  ];
  const period = options.find(({ value }) => value === picked) ?? options[0];
  const year = period.value === allTime ? undefined : Number(period.value);
  const { picture, times, value } = useMemo(
    () => recapOf(log, entries, find, by, year, named ? name : undefined),
    [log, entries, find, by, year, named, name],
  );
  return (
    <>
      <PaneHeading
        title="Recap"
        stats={[["Times looted", fmt(times)]]}
        tools={
          <div className="pane-tools">
            <div className="sort-row">
              <span>Year:</span>
              <OptionSelect
                label="Year"
                options={options}
                value={period.value}
                onChange={setPicked}
              />
            </div>
          </div>
        }
      >
        {toggle(value)}
      </PaneHeading>
      <ScrollArea className="pane-scroll">
        <div className="recap">
          <RecapPicture picture={picture} />
          {name && (
            <label>
              Show my character name
              <Checkbox.Root
                className="osrs-checkbox osrs-sprite"
                checked={named}
                onCheckedChange={setNamed}
              />
            </label>
          )}
          <CopyButton
            copy={() =>
              copyPicture(picture).catch((error: unknown) => {
                reportLootError(error);
                // So that the button says it did not work.
                throw error;
              })
            }
          >
            Copy image
          </CopyButton>
          <p>
            Your browser draws this, and nothing is uploaded.{" "}
            {year
              ? "It only counts loot with a date, from Loot Logger."
              : "Days and trips are only from Loot Logger."}
          </p>
        </div>
      </ScrollArea>
    </>
  );
}
