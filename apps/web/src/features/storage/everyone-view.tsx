import { Link } from "@tanstack/react-router";
import { ArrowLeftRight } from "lucide-react";
import { memo, useDeferredValue, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RelativeAge } from "../../shared/relative-time";
import { PageSearch, PaneHeading, Panes, Shell } from "../../shared/shell";
import { matchItems, shareItems, sumWealth, type SharedItem } from "./everyone";
import { openSnapshots, showPlayer, useLinkedFile } from "./linked-file";
import type { Valuation } from "./log-sort";
import { PlayersMenu } from "./players-menu";
import { categoryInfo, fmt, Sprite } from "./storage";
import "./storage-log.css";
import "../loot/loot.css";
import "./everyone.css";

/** What the address says of the page. */
export type EveryoneSearch = {
  /** What is searched for. */
  q?: string;
  /** Set to value items by high alch instead of the Grand Exchange. */
  value?: "alch";
};

const valueLabels = { price: "GE value", alch: "High alch" };

type Wealth = {
  id: string;
  label: string;
  saved: string;
  value: number;
  coins: number;
};

/** What each character has. Without a total, they do not have a share of it. */
function WealthTable({
  wealth,
  total,
  priced,
  by,
}: {
  wealth: Wealth[];
  total?: number;
  priced: boolean;
  by: Valuation;
}) {
  return (
    <table className="loot-table everyone-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>{valueLabels[by]}</th>
          <th>Coins</th>
          <th>Share</th>
          <th>Exported</th>
        </tr>
      </thead>
      <tbody>
        {wealth.map(({ id, label, saved, value, coins }) => {
          const share = total ? (value / total) * 100 : 0;
          return (
            <tr key={id}>
              <td>
                <Link to="/storage-log" onClick={() => void showPlayer(id)}>
                  {label}
                </Link>
              </td>
              <td>{priced ? fmt(value) : "Loading..."}</td>
              <td>{fmt(coins)}</td>
              <td>
                {total && priced ? (
                  <span className="everyone-share">
                    <span aria-hidden>
                      <span style={{ width: share + "%" }} />
                    </span>
                    {Math.round(share)}%
                  </span>
                ) : (
                  "-"
                )}
              </td>
              <td>
                <RelativeAge updated={saved} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const shownAtOnce = 60;
/** Items with everyone who has them, each place opening their Storage Log. */
const ItemTable = memo(function ItemTable({
  items,
  value: valuation,
}: {
  items: SharedItem[];
  value: EveryoneSearch["value"];
}) {
  const [shown, setShown] = useState(shownAtOnce);
  return (
    <>
      {items
        .slice(0, shown)
        .map(({ key, id, name, category, quantity, value, owners }) => (
          <div className="everyone-item" key={key}>
            <span className="potion-icon">
              <Sprite id={id} fallback={categoryInfo(category)[1]} />
            </span>
            <h3>{name}</h3>
            <div className="everyone-total">
              <b>{fmt(quantity)}</b>
              {value > 0 && <span>{fmt(value)} GP</span>}
            </div>
            <div className="everyone-owners">
              {owners.map(({ id, label, places }) => (
                <p key={id}>
                  {label}:{" "}
                  {places.map(({ category, storage, quantity }, i) => (
                    <span key={category + "/" + storage}>
                      {i > 0 && ", "}
                      <Link
                        to="/storage-log"
                        search={{
                          category,
                          location: storage,
                          value: valuation,
                        }}
                        onClick={() => void showPlayer(id)}
                      >
                        {storage}
                      </Link>{" "}
                      ({fmt(quantity)})
                    </span>
                  ))}
                </p>
              ))}
            </div>
          </div>
        ))}
      {items.length > shown && (
        <div className="loot-more">
          <Button size="sm" onClick={() => setShown(shown + shownAtOnce)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
});

export function Everyone({
  search,
  onSearch,
}: {
  search: EveryoneSearch;
  onSearch: (changes: EveryoneSearch) => void;
}) {
  const { players, prices } = useLinkedFile(
    useShallow((s) => ({ players: s.players, prices: s.data?.prices })),
  );
  const query = search.q ?? "";
  const by: Valuation = search.value ?? "price";
  // Drawing the results can take longer than typing the next letter.
  const term = useDeferredValue(query.trim().toLowerCase());
  // The list of players changes whenever one of their exports does.
  const everyone = useMemo(
    () => openSnapshots(players, prices),
    [players, prices],
  );
  // Items and coins of special worlds are of no use to the others.
  const groups = useMemo(
    () =>
      [
        everyone.filter(({ mode }) => !mode),
        everyone.filter(({ mode }) => mode),
      ].map((members) => ({
        wealth: members
          .map(({ id, label, saved, rows }) => ({
            id,
            label,
            saved,
            ...sumWealth(rows, by),
          }))
          .sort((a, b) => b.value - a.value),
        items: shareItems(members, by),
      })),
    [everyone, by],
  );
  const found = useMemo(
    () => groups.map(({ items }) => (term ? matchItems(items, term) : items)),
    [groups, term],
  );
  const [main, special] = groups;
  const sum = (key: "value" | "coins") =>
    main.wealth.reduce((total, wealth) => total + wealth[key], 0);
  const total = sum("value");
  return (
    <Shell
      title="All characters"
      closable
      bar={<PlayersMenu />}
      footer={
        <>
          <span>From each character's last export</span>
          {prices?.complete === false && (
            <span>Prices unavailable, retrying</span>
          )}
        </>
      }
    >
      <Panes label="All characters">
        <PaneHeading
          title="All characters"
          stats={[
            ["Coins", fmt(sum("coins"))],
            [
              "Characters",
              fmt(main.wealth.length) +
                (special.wealth.length
                  ? `, and ${fmt(special.wealth.length)} in special worlds`
                  : ""),
            ],
          ]}
          tools={
            <div className="pane-tools">
              <PageSearch
                label="Search everyone's items"
                value={query}
                onChange={(q) => onSearch({ q: q || undefined })}
              />
              <p className="everyone-hint">
                Find who has an item, and where they keep it.
              </p>
            </div>
          }
        >
          <button
            className="value-toggle"
            title={
              by === "alch"
                ? "Show Grand Exchange value"
                : "Show high alch value"
            }
            onClick={() =>
              onSearch({ value: by === "alch" ? undefined : "alch" })
            }
          >
            {valueLabels[by]}:{" "}
            <b>{prices ? fmt(total) + " GP" : "Loading..."}</b>
            <ArrowLeftRight aria-hidden />
          </button>
        </PaneHeading>
        {/* A new search starts at the top. */}
        <ScrollArea className="pane-scroll" key={term}>
          {!term && (
            <>
              {main.wealth.length > 0 && (
                <WealthTable
                  wealth={main.wealth}
                  total={total}
                  priced={prices !== undefined}
                  by={by}
                />
              )}
              {special.wealth.length > 0 && (
                <section>
                  <h2 className="log-title osrs-text-bold">Special worlds</h2>
                  <p className="everyone-note">
                    Not counted in the total, as these worlds are separate.
                  </p>
                  <WealthTable
                    wealth={special.wealth}
                    priced={prices !== undefined}
                    by={by}
                  />
                </section>
              )}
            </>
          )}
          {found.map(
            (items, i) =>
              items.length > 0 && (
                <section key={i}>
                  <h2 className="log-title osrs-text-bold">
                    {i ? "Items in special worlds" : "Items"}{" "}
                    <b>{fmt(items.length)}</b>
                  </h2>
                  <ItemTable items={items} value={search.value} />
                </section>
              ),
          )}
          {!found.some((items) => items.length) && (
            <div className="empty">No matching items</div>
          )}
        </ScrollArea>
      </Panes>
    </Shell>
  );
}
