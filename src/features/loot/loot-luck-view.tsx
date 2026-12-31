import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ItemSlot } from "@/components/ui/item-slot";
import { ScrollArea } from "@/components/ui/scroll-area";
import { OptionSelect, PaneHeading } from "../../shared/shell";
import { fmt, Sprite } from "../storage/storage";
import { loadRates, type ViewProps } from "./loot-log";
import {
  expectedText,
  luckScore,
  luckText,
  ratesOf,
  rateText,
  sourceLuck,
  whyUnfair,
  type DropRates,
  type Luck,
} from "./loot-luck";
import type { LootEntry } from "./loot-sources";

function useRates() {
  const [rates, setRates] = useState<DropRates | null>();
  useEffect(() => void loadRates().then(setRates), []);
  return rates;
}

function LuckTable({
  rows,
}: {
  rows: { luck: Luck; from?: ReactNode; key: string }[];
}) {
  return (
    <table className="loot-table stats-table luck-table">
      <thead>
        <tr>
          <th>Drop</th>
          <th>Expected</th>
          <th>Got</th>
          <th>Luck</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ luck, from, key }) => {
          const { rate, got, expected } = luck;
          const { text, kind } = luckText(luck);
          return (
            <tr key={key}>
              <td>
                <div className="luck-drop">
                  <ItemSlot className={got ? undefined : "luck-missing"}>
                    <Sprite id={String(rate.ids[0])} />
                  </ItemSlot>
                  <span>
                    {rate.name}
                    <small>
                      {from} <span>{rateText(rate)}</span>
                    </small>
                  </span>
                </div>
              </td>
              <td>{expectedText(expected)}</td>
              <td>{fmt(got)}</td>
              <td className={kind && "luck-" + kind}>{text}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const fairness =
  "Kills without RuneLite, such as on mobile, are not counted, but neither are their drops, so this stays fair.";

/** How lucky a source was, for under its loot. */
export function SourceLuck({
  entry,
  specialMode,
}: {
  entry: LootEntry;
  specialMode: boolean;
}) {
  const rates = useRates();
  const reason = whyUnfair(entry.name);
  const luck = useMemo(() => {
    const own = rates && ratesOf(rates, entry.source);
    return own ? sourceLuck(entry.source, own) : [];
  }, [rates, entry.source]);
  // Boosted rates in Leagues and such are not known.
  if (specialMode || (!reason && !luck.length)) return null;
  return (
    <section>
      <h2 className="log-title osrs-text-bold">Luck</h2>
      {reason ? (
        <p className="loot-none">Not known here, as {reason}.</p>
      ) : (
        <>
          <LuckTable
            rows={luck.map((luck) => ({ luck, key: luck.rate.name }))}
          />
          <p className="stats-note">
            Uses today's drop rates from the OSRS Wiki. {fairness}
          </p>
        </>
      )}
    </section>
  );
}

const orders = [
  { value: "dry", label: "Driest first" },
  { value: "lucky", label: "Luckiest first" },
];
/** Every rare drop with a fixed rate, from all sources. */
export function LuckView({ entries, link, specialMode }: ViewProps) {
  const rates = useRates();
  const [order, setOrder] = useState("dry");
  const luck = useMemo(
    () =>
      entries
        .flatMap((entry) => {
          const own = rates && ratesOf(rates, entry.source);
          return (own ? sourceLuck(entry.source, own) : []).map((luck) => ({
            luck,
            entry,
            key: entry.id + "/" + luck.rate.name,
          }));
        })
        .sort((a, b) => luckScore(a.luck) - luckScore(b.luck)),
    [entries, rates],
  );
  const total = (of: (luck: Luck) => number) =>
    luck.reduce((sum, { luck }) => sum + of(luck), 0);
  if (rates === undefined)
    return (
      <div className="empty" role="status">
        Loading…
      </div>
    );
  if (specialMode || !luck.length)
    return (
      <div className="empty stats-none">
        <p>
          {specialMode
            ? "Drop rates are different in special game modes, so luck is only shown for the main game."
            : !rates
              ? "The drop rates did not load. Check your connection and reload the page."
              : "None of your loot is from a boss or Slayer monster with rare drops at a fixed rate yet."}
        </p>
      </div>
    );
  const rows = order === "dry" ? luck : luck.toReversed();
  return (
    <>
      <PaneHeading
        title="Luck"
        stats={[
          ["Rare drops", fmt(total(({ got }) => got))],
          ["Expected", expectedText(total(({ expected }) => expected))],
        ]}
        tools={
          <div className="pane-tools">
            <div className="sort-row">
              <span>Sort:</span>
              <OptionSelect
                label="Sort drops by"
                options={orders}
                value={order}
                onChange={setOrder}
              />
            </div>
          </div>
        }
      />
      <ScrollArea className="pane-scroll" key={order}>
        <p className="stats-note">
          Only drops with the same chance on every kill, so raids, shared bosses
          and clues are left out. {fairness}
        </p>
        <LuckTable
          rows={rows.map(({ luck, entry, key }) => ({
            luck,
            key,
            from: link(entry),
          }))}
        />
        <p className="stats-note">
          Uses today's drop rates from the OSRS Wiki. Older drops may have had
          others.
        </p>
      </ScrollArea>
    </>
  );
}
