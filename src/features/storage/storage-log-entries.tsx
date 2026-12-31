import { Fragment, useDeferredValue, useState } from "react";
import { ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RelativeAge } from "../../shared/relative-time";
import type { Item } from "./data";
import { ItemMenu } from "./favourites";
import type { LogSection, MissingPiece } from "./house-sets";
import { balances, deathsCoffer, itemValue, type Valuation } from "./log-sort";
import { currentItem, fmt, ItemGrid, PotionList } from "./storage";
import type { LogSearch } from "./storage-log-view";

/** Enough to fill a screen. */
const drawnAtOnce = 500;

export function LogEntries({
  term,
  character,
  sections,
  house,
  unfilled,
  counts,
  vials,
  empty,
  by,
  showUpdated,
}: {
  /** What was searched for. */
  term: string;
  character?: string;
  sections: LogSection[];
  house: boolean;
  unfilled: boolean;
  /** Whether headings say how many items they have. */
  counts: boolean;
  /** Set to show Potion Storage as the game does. */
  vials?: number;
  /** What to say when nothing is stored, rather than filtered out. */
  empty?: string;
  by: Valuation;
  /** Set when locations are mixed, to show the selected item's age. */
  showUpdated?: boolean;
}) {
  const [picked, inspect] = useState<Item | MissingPiece>();
  const item = currentItem(
    picked,
    sections.flatMap(({ items, slots }) => slots ?? items),
  );
  // Drawing a whole bank takes long enough to hold up typing, so a new search
  // shows the first ones and then the rest. Other views are drawn in one go, as
  // going back to one has to find the place it was scrolled to.
  let left = useDeferredValue(term) === term ? Infinity : drawnAtOnce;
  if (!sections.length)
    return <div className="empty">{empty ?? "No matching entries"}</div>;
  return (
    <>
      {/* A new search starts at the top. */}
      <ScrollArea className="pane-scroll" key={term}>
        <ItemMenu character={character}>
          {sections.map(({ name, items, slots, note, group }, i) => {
            if (left <= 0) return null;
            const all = slots ?? items;
            const drawn = all.length > left ? all.slice(0, left) : all;
            left -= all.length;
            if (vials !== undefined) {
              // Counted in every heading, so only listed when searched for.
              if (name === "Vials" && sections.length > 1) return null;
              return (
                <section key={name}>
                  <h2 className="log-title potion-title osrs-text-bold">
                    {name}
                    <span>
                      Vials: <span className="potion-vials">{fmt(vials)}</span>
                    </span>
                  </h2>
                  <PotionList items={items} inspect={inspect} />
                </section>
              );
            }
            const grid = (
              <ItemGrid key={name} items={drawn} inspect={inspect} />
            );
            if (!name) return grid;
            if (house) {
              const complete = slots?.every((piece) => !("id" in piece));
              return (
                <Fragment key={[group, note, name].join("/")}>
                  {group && group !== sections[i - 1]?.group && (
                    <h2 className="log-title osrs-text-bold">{group}</h2>
                  )}
                  <section
                    className={
                      complete ? "log-set log-set-complete" : "log-set"
                    }
                  >
                    <h2 className={items.length || group ? undefined : "muted"}>
                      {name}
                      {note && <small>{note}</small>}
                    </h2>
                    {grid}
                  </section>
                </Fragment>
              );
            }
            return (
              <section key={name}>
                <h2 className="log-title osrs-text-bold">
                  {name} {counts && <b>{fmt(items.length)}</b>}
                </h2>
                {grid}
              </section>
            );
          })}
        </ItemMenu>
      </ScrollArea>
      <div className="log-detail-slot">
        <div className="log-detail">
          {item && "id" in item ? (
            <>
              <span>
                <b>{item.name}</b> ·{" "}
                {unfilled
                  ? "Required for this STASH"
                  : house
                    ? "Missing from this set"
                    : "Not stored anywhere"}
                {item.owned && (
                  <>
                    {" · "}
                    <span className="log-owned-text">{item.owned}</span>
                  </>
                )}
              </span>
              {house && <span>#{item.id}</span>}
            </>
          ) : item ? (
            <>
              <span>
                <b>{item.item_name}</b> × {fmt(item.quantity)}
                {item[by] && item.item_id !== "995"
                  ? " · " +
                    fmt(itemValue(item, by)) +
                    (by === "alch" ? " GP high alch" : " GP")
                  : ""}
              </span>
              <span>
                {item.storage}
                {item.storage === deathsCoffer && " (not withdrawable)"}
                {item.item_id && " · #" + item.item_id}
                {showUpdated && !item.parts && item.updated && (
                  <RelativeAge
                    updated={item.updated}
                    prefix=" · Updated "
                    fallback={item.updated}
                  />
                )}
              </span>
            </>
          ) : unfilled ? (
            "Select an item to see the STASH requirement."
          ) : (
            "Select an item to see its quantity and location."
          )}
        </div>
      </div>
    </>
  );
}

/** The GP total. Each balance in its menu opens the matching location. */
export function Balance({
  rows,
  open,
}: {
  rows: Item[];
  open: (search: LogSearch) => void;
}) {
  const money = balances(rows);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ size: "sm" })}>
        {fmt(money.reduce((total, { gp }) => total + gp, 0))} GP
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {money.map(({ category, storage, gp }) => (
          <DropdownMenuItem
            key={storage}
            className="balance-row"
            onClick={() => open({ category, location: storage })}
          >
            {storage} <b>{fmt(gp)}</b>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
