import { Link, useSearch } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ItemSlot } from "@/components/ui/item-slot";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RelativeAge } from "../../shared/relative-time";
import { optionGroups, PageSearch, PaneHeading } from "../../shared/shell";
import type { Snapshot } from "../storage/data";
import { useSupplies } from "../storage/favourites";
import { categoryInfo, fmt, Sprite } from "../storage/storage";
import {
  betterAlched,
  runway,
  splitUp,
  suppliesIn,
  supplyKind,
  supplyKinds,
  unseen,
  type Stack,
  type Supply,
  type Visit,
} from "./tidy";

const trips = (count: number) =>
  fmt(count) + (count === 1 ? " trip" : " trips");

/** Opens a location in the Storage Log. */
function PlaceLink({
  category,
  storage,
  children = storage,
}: {
  category: string;
  storage: string;
  children?: ReactNode;
}) {
  const { share } = useSearch({ strict: false });
  return (
    <Link
      to="/storage-log"
      search={{ category, location: storage, share }}
      title="Open in the Storage Log"
    >
      {children}
    </Link>
  );
}

/** Where an item is and how many are there. */
const Places = ({ stack }: { stack: Stack }) => (
  <span className="tidy-places">
    {stack.piles.map(({ category, storage, quantity }) => (
      <span key={category + "/" + storage}>
        <PlaceLink category={category} storage={storage} />{" "}
        <b>
          {fmt(quantity)}
          {stack.doses && (quantity === 1 ? " dose" : " doses")}
        </b>
      </span>
    ))}
  </span>
);

const Icon = ({ id }: { id: string }) => (
  <ItemSlot>
    <Sprite id={id || undefined} />
  </ItemSlot>
);

/** The pane under the tabs: a heading over a list, or why there is none. */
function View({
  title,
  about,
  stats,
  tools,
  empty,
  children,
}: {
  title: string;
  about: string;
  stats: [string, ReactNode][];
  tools?: ReactNode;
  /** Shown instead of the list. */
  empty?: string | false;
  children: ReactNode;
}) {
  return (
    <div className="pane">
      <PaneHeading
        title={title}
        stats={stats}
        tools={tools && <div className="pane-tools">{tools}</div>}
      >
        <p className="tidy-about">{about}</p>
      </PaneHeading>
      {empty ? (
        <div className="empty">{empty}</div>
      ) : (
        <ScrollArea className="pane-scroll">{children}</ScrollArea>
      )}
    </div>
  );
}

/** The search, and what is left of a list after it. */
function useSearchFor(label: string) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  return {
    term,
    search: <PageSearch label={label} value={query} onChange={setQuery} />,
    matches: ({ name, piles }: Stack) =>
      [name, ...piles.map(({ storage }) => storage)].some((text) =>
        text.toLowerCase().includes(term),
      ),
  };
}

const noMatch = "No matching entries";

export function SplitUp({ rows, storages }: Snapshot) {
  const { search, matches } = useSearchFor("Search split up items");
  const splits = useMemo(() => splitUp({ rows, storages }), [rows, storages]);
  const shown = splits.filter(matches);
  return (
    <View
      title="Split up"
      about="The same item in several places. Those with the most value away from the biggest pile come first."
      stats={[["Items", fmt(shown.length)]]}
      tools={search}
      empty={
        !splits.length
          ? "Nothing is split up between storages"
          : !shown.length && noMatch
      }
    >
      <ul className="tidy-list">
        {shown.map((stack) => (
          <li key={stack.key}>
            <Icon id={stack.id} />
            <div className="tidy-item">
              <h2>{stack.name}</h2>
              <Places stack={stack} />
            </div>
            <span className="tidy-value">
              {stack.away ? (
                <>
                  <b>{fmt(stack.away)} GP</b> to move
                </>
              ) : (
                // Not on every item while there are no prices at all.
                splits[0].away > 0 && "No price"
              )}
            </span>
          </li>
        ))}
      </ul>
    </View>
  );
}

export function BetterAlched({ rows, storages, prices }: Snapshot) {
  const { search, matches } = useSearchFor("Search items to alch");
  const nature = prices?.prices.price("561", "Nature rune");
  const items = useMemo(
    () => betterAlched({ rows, storages }, nature),
    [rows, storages, nature],
  );
  const shown = items.filter(matches);
  const total = shown.reduce(
    (sum, { profit, quantity }) => sum + profit * quantity,
    0,
  );
  return (
    <View
      title="Better alched"
      about="High Level Alchemy brings in more for these than selling them, after a nature rune each and the 2% Grand Exchange tax. You need a staff for the fire runes."
      stats={[
        ["Extra profit", nature ? fmt(total) + " GP" : "Unknown"],
        ["Nature rune", nature ? fmt(nature) + " GP" : "Unknown"],
      ]}
      tools={search}
      empty={
        !prices
          ? "Loading prices..."
          : !nature
            ? "Prices are unavailable right now"
            : !items.length
              ? "Everything you have sells for more than it alchs for"
              : !shown.length && noMatch
      }
    >
      <table className="tidy-table">
        <thead>
          <tr>
            <th colSpan={2}>Item</th>
            <th>GE price</th>
            <th>High alch</th>
            <th>Profit each</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((item) => (
            <tr key={item.key}>
              <td>
                <Icon id={item.id} />
              </td>
              <td>
                <h2>{item.name}</h2>
                <Places stack={item} />
              </td>
              <td>{fmt(item.price)}</td>
              <td>{fmt(item.alch)}</td>
              <td>{fmt(item.profit)}</td>
              <td>{fmt(item.profit * item.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </View>
  );
}

function Visits({ visits }: { visits: Visit[] }) {
  return (
    <ul className="tidy-list tidy-visits">
      {visits.map(({ category, name, how, updated = "", imported }) => (
        <li key={category + "/" + name}>
          <h2>
            <PlaceLink
              category={category}
              // The STASH units are listed as one.
              storage={category === "stash" ? "" : name}
            >
              {name}
            </PlaceLink>
          </h2>
          <span>
            {how ?? (
              <>
                {imported ? "Imported from " : "Last seen "}
                <RelativeAge updated={updated} fallback={updated} />
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function NotSeen({ rows, storages }: Snapshot) {
  // Only decides what is a week old, so the time of opening will do.
  const [now] = useState(() => Date.now());
  const { complete, never, old } = useMemo(
    () => unseen({ rows, storages }, now),
    [rows, storages, now],
  );
  const groups = optionGroups(
    never
      .map((visit) => ({ ...visit, group: categoryInfo(visit.category)[0] }))
      .sort((a, b) => a.group.localeCompare(b.group, "en")),
  );
  return (
    <View
      title="Not seen yet"
      about="What the plugin has yet to look inside, and how to show it. Skip what you don't have, and export again afterwards."
      stats={[
        ["Not seen yet", complete ? fmt(never.length) : "Unknown"],
        ["Worth another visit", fmt(old.length)],
      ]}
      empty={
        !complete && !old.length
          ? "This export only lists places with something in them, so it can't say which are missing. Exports from the OSRSKit plugin can."
          : !never.length && !old.length && "The plugin has seen everything"
      }
    >
      {groups.map(([group, visits]) => (
        <section key={group}>
          <h2 className="log-title osrs-text-bold">
            {group} <b>{fmt(visits.length)}</b>
          </h2>
          <Visits visits={visits} />
        </section>
      ))}
      {old.length > 0 && (
        <section>
          <h2 className="log-title osrs-text-bold">Seen longest ago</h2>
          <Visits visits={old} />
        </section>
      )}
    </View>
  );
}

/** One of the supplies, with how many of it a trip takes. */
function SupplyRow({
  line: { supply, stack, trips: lasts },
  last,
  update,
  remove,
}: {
  line: ReturnType<typeof runway>["lines"][number];
  /** Set for what runs out first. */
  last: boolean;
  update: (supply: Supply) => void;
  remove: () => void;
}) {
  const unit = stack?.doses ? " doses" : "";
  return (
    <li>
      <Icon id={stack?.id ?? supply.id} />
      <div className="tidy-item">
        <h2>
          {supply.name} <b>{fmt(stack?.quantity ?? 0) + unit}</b>
        </h2>
        {stack ? (
          <Places stack={stack} />
        ) : (
          <span className="tidy-places">Not stored anywhere</span>
        )}
      </div>
      <div className="tidy-trips">
        <label>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            aria-label={supply.name + " per trip"}
            value={supply.perTrip || ""}
            onChange={({ target }) =>
              update({
                ...supply,
                perTrip: Math.max(0, Math.floor(Number(target.value)) || 0),
              })
            }
          />
          {unit} per trip
        </label>
        <span className={last ? "tidy-last" : undefined}>
          {lasts === undefined ? "Enter an amount" : trips(lasts)}
          {last && " · runs out first"}
        </span>
      </div>
      <Button size="sm" aria-label={"Remove " + supply.name} onClick={remove}>
        Remove
      </Button>
    </li>
  );
}

export function Supplies({ character, rows, storages }: Snapshot) {
  const { term, search, matches } = useSearchFor("Search supplies to add");
  const supplies = useSupplies(character);
  const stacks = useMemo(
    () => suppliesIn({ rows, storages }),
    [rows, storages],
  );
  const { lines, first } = runway(supplies.list, stacks);
  const choices = stacks
    .filter(({ name }) => !supplies.has({ name, id: "", perTrip: 0 }))
    .map((stack) => ({ ...stack, ...supplyKind(stack) }))
    // Anything can be added, but only by looking for it.
    .filter((stack) => (term ? matches(stack) : stack.kind !== "Other"));
  const groups = optionGroups(
    choices.map((stack) => ({ ...stack, group: stack.kind })),
  ).sort(
    ([a = ""], [b = ""]) => supplyKinds.indexOf(a) - supplyKinds.indexOf(b),
  );
  return (
    <View
      title="Supplies"
      about="Pick what you take on a trip and how many of each, to see how long your stock lasts. Potions count every dose, in vials and in Potion Storage."
      stats={
        first
          ? [
              ["Enough for", "about " + trips(first.trips)],
              ["Runs out first", first.supply.name],
            ]
          : []
      }
      tools={search}
    >
      {lines.length > 0 && (
        <ul className="tidy-list tidy-supplies">
          {lines.map((line) => (
            <SupplyRow
              key={line.supply.name}
              line={line}
              last={line.supply === first?.supply && lines.length > 1}
              update={(supply) => supplies.update(supply)}
              remove={() => supplies.toggle(line.supply)}
            />
          ))}
        </ul>
      )}
      {!groups.length && (
        <p className="tidy-none">
          {term ? noMatch : "Search for an item to add it"}
        </p>
      )}
      {groups.map(([group, stacks]) => (
        <section key={group}>
          <h2 className="log-title osrs-text-bold">
            {group === "Other"
              ? "Add other items"
              : "Add " + group?.toLowerCase()}
          </h2>
          <div className="potion-list">
            {stacks.map(({ key, name, id, quantity, doses, perTrip }) => (
              <button
                key={key}
                aria-label={"Add " + name}
                onClick={() => supplies.toggle({ name, id, perTrip })}
              >
                <span className="potion-icon">
                  <Sprite id={id || undefined} />
                </span>
                <span>
                  {name}
                  <span className="potion-count">
                    {doses ? "Doses" : "Quantity"}: {fmt(quantity)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </View>
  );
}
