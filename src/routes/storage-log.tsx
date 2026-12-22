import { compareStashes, stashLabel, stashParts } from "../stash";
import requirements from "../stash-requirements.json";
import { createFileRoute, Link } from "@tanstack/react-router";
import { memo, useMemo, useState, useRef, useEffect } from "react";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ItemSlot } from "@/components/ui/item-slot";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Item } from "../data.server";
import {
  optionGroups,
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shell";
import {
  age,
  categoryInfo,
  DeathWarnings,
  fmt,
  groupItems,
  loadSnapshot,
  SnapshotError,
  Sprite,
} from "../storage";
import { houseSets, type LogSection, type MissingPiece } from "../house-sets";
import {
  alphabetical,
  isRanking,
  itemValue,
  sortItems,
  sortOptions,
  sortSets,
  totalValue,
  type Valuation,
} from "../log-sort";
import "../storage-log.css";

type LogSearch = {
  category?: string;
  location?: string;
  overview?: string;
  sort?: string;
  value?: "alch";
};
export const Route = createFileRoute("/storage-log")({
  validateSearch: (search: Record<string, unknown>): LogSearch => ({
    overview: typeof search.overview === "string" ? search.overview : undefined,
    category: typeof search.category === "string" ? search.category : undefined,
    location: typeof search.location === "string" ? search.location : undefined,
    sort: typeof search.sort === "string" ? search.sort : undefined,
    value: search.value === "alch" ? "alch" : undefined,
  }),
  head: () => ({ meta: [{ title: "Storage Log | OSRSKit" }] }),
  loader: () => loadSnapshot(),
  shouldReload: false,
  component: StorageLog,
  errorComponent: SnapshotError,
});

// DWMS supplies a representative icon for requirements with alternatives.
const stashRequirements = new Map(
  Object.entries(requirements).map(([unit, pieces]) => [
    stashLabel("STASH #" + unit),
    Object.entries(pieces).map(([name, id]) => ({ name, id: String(id) })),
  ]),
);

// Keep the icon grid stable while inspecting different entries.
const ItemGrid = memo(function ItemGrid({
  items,
  inspect,
}: {
  items: (Item | MissingPiece)[];
  inspect: (item: Item | MissingPiece) => void;
}) {
  return (
    <div className="log-grid">
      {items.map((item, i) => {
        const missing = "id" in item;
        const id = missing ? item.id : item.item_id || item.iconId;
        const n = missing ? 1 : item.quantity;
        const label = missing
          ? item.name + " · Missing"
          : item.item_name + " × " + fmt(n) + " · " + item.storage;
        return (
          <button
            key={i}
            className={missing ? "log-missing" : undefined}
            aria-label={label}
            title={label}
            onMouseEnter={() => inspect(item)}
            onFocus={() => inspect(item)}
            onClick={() => inspect(item)}
          >
            <ItemSlot quantity={n}>
              <Sprite
                id={id}
                fallback={missing ? undefined : categoryInfo(item.category)[1]}
              />
            </ItemSlot>
          </button>
        );
      })}
    </div>
  );
});

function LogEntries({
  sections,
  house,
  unfilled,
  empty,
  by,
  now,
}: {
  sections: LogSection[];
  house: boolean;
  unfilled: boolean;
  empty: boolean;
  by: Valuation;
  /** Set when locations are mixed, to show the selected item's age. */
  now?: number;
}) {
  const [item, inspect] = useState<Item | MissingPiece>();
  if (!sections.length)
    return (
      <div className="empty">
        {empty ? "Nothing recorded" : "No matching entries"}
      </div>
    );
  return (
    <>
      <ScrollArea className="pane-scroll">
        {sections.map(({ name, items, slots }) => {
          const grid = (
            <ItemGrid key={name} items={slots ?? items} inspect={inspect} />
          );
          if (!name) return grid;
          if (house) {
            const complete = slots?.every((piece) => !("id" in piece));
            return (
              <section
                className={complete ? "log-set log-set-complete" : "log-set"}
                key={name}
              >
                <h2 className={items.length ? undefined : "muted"}>{name}</h2>
                {grid}
              </section>
            );
          }
          return (
            <section key={name}>
              <h2 className="log-title osrs-text-bold">
                {name} <b>{fmt(items.length)}</b>
              </h2>
              {grid}
            </section>
          );
        })}
      </ScrollArea>
      <div className="log-detail">
        {item && "id" in item ? (
          <>
            <span>
              <b>{item.name}</b> ·{" "}
              {house ? "Missing from this set" : "Required for this STASH"}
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
              {item.item_id && " · #" + item.item_id}
              {now !== undefined &&
                item.updated &&
                " · Updated " + (age(item.updated, now) || item.updated)}
            </span>
          </>
        ) : unfilled ? (
          "Select an item to see the STASH requirement."
        ) : (
          "Select an item to see its quantity and location."
        )}
      </div>
    </>
  );
}

/** The GP total. Each balance in its menu opens the matching location. */
function Balance({
  rows,
  open,
}: {
  rows: Item[];
  open: (search: LogSearch) => void;
}) {
  const money = rows.filter(
    (item) =>
      item.category === "coins" ||
      (item.category === "death" && item.item_id === "995"),
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={buttonVariants({ size: "sm" }) + " balance"}
      >
        {fmt(money.reduce((total, item) => total + item.quantity, 0))} GP
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {money.map(({ category, storage, quantity }, i) => (
          <DropdownMenuItem
            key={i}
            className="balance-row"
            onClick={() => open({ category, location: storage })}
          >
            {storage} <b>{fmt(quantity)}</b>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StorageLog() {
  const { rows, storages, values, modified, now } = Route.useLoaderData();
  const {
    category,
    location: rawLocation,
    overview,
    sort: rawSort,
    value,
  } = Route.useSearch();
  // Carried between views.
  const kept = { sort: rawSort, value };
  const by: Valuation = value ?? "price";
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const groups = groupItems(rows);
    const key = (group: { category: string; name: string }) =>
      group.category + "/" + group.name;
    const recorded = new Set(groups.map(key));
    const units = [...stashRequirements.keys()].map((name) => ({
      category: "stash",
      name,
    }));
    for (const storage of [...storages, ...units])
      if (!recorded.has(key(storage))) groups.push({ ...storage, items: [] });
    return groups;
  }, [rows, storages]);
  // Links may predate a boat's name or a STASH unit's label.
  const location =
    rawLocation &&
    (groups.find((group) => group.name.startsWith(rawLocation + " · "))?.name ??
      stashLabel(rawLocation));
  const tabs = [...new Set(groups.map((group) => group.category))].sort(
    (a, b) => alphabetical.compare(categoryInfo(a)[0], categoryInfo(b)[0]),
  );
  const active =
    category && tabs.includes(category)
      ? category
      : groups.find((group) => group.name === location)?.category;
  const locations = groups.filter((group) => group.category === active);
  locations.sort((a, b) =>
    active === "stash"
      ? compareStashes(a.name, b.name)
      : alphabetical.compare(a.name, b.name),
  );
  const options = active
    ? locations.map(({ name, items }) => {
        const [group, label] =
          active === "stash" ? stashParts(name) : [undefined, name];
        return { value: name, label, group, items };
      })
    : [
        { value: "", label: "All locations", group: undefined, items: rows },
        ...tabs.map((key) => ({
          value: key,
          label: categoryInfo(key)[0],
          group: undefined,
          items: rows.filter((item) => item.category === key),
        })),
      ];
  const emptyLabel = active === "stash" ? "Unfilled" : "Nothing recorded";
  const selected =
    options.find((option) => option.value === (active ? location : overview)) ??
    options.find((option) => option.items.length) ??
    options[0];
  const selectionSearch = (value: string): LogSearch =>
    active
      ? { category: active, location: value, ...kept }
      : { overview: value || undefined, ...kept };
  const menuLabel = active ? "Storage location" : "Category overview";
  const locationLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    locationLink.current?.scrollIntoView({ block: "nearest" });
  }, [active, selected.value]);

  const term = query.trim().toLowerCase();
  const house = active === "poh";
  const empty = !selected.items.length;
  const unfilled = empty && active === "stash";
  const sorts = sortOptions(house ? "house" : active ? "location" : "mixed");
  // The choice stays in the URL while browsing views that do not offer it.
  const sort = (sorts.find(({ value }) => value === rawSort) ?? sorts[0]).value;
  const sorted = sortItems(selected.items, sort, by);
  const sections: LogSection[] = unfilled
    ? [{ name: "", items: [], slots: stashRequirements.get(selected.value) }]
    : house
      ? sortSets(houseSets(sorted, selected.value, rows), sort, by)
      : !active && !selected.value && !isRanking(sort)
        ? tabs.map((key) => ({
            name: categoryInfo(key)[0],
            items: sorted.filter((item) => item.category === key),
          }))
        : [{ name: "", items: sorted }];
  const matches = (item: Item | MissingPiece) => {
    const fields =
      "id" in item
        ? [item.name, item.id]
        : [item.item_name, item.item_id, item.storage];
    return fields.some((text) => text.toLowerCase().includes(term));
  };
  const visible = sections
    .flatMap((section) => {
      if (!term || (house && section.name.toLowerCase().includes(term)))
        return [section];
      if (section.slots) return section.slots.some(matches) ? [section] : [];
      const items = section.items.filter(matches);
      return items.length ? [{ ...section, items }] : [];
    })
    .filter((section) => section.items.length || section.slots);
  const entries = visible.flatMap((section) => section.items);
  const visibleSets = visible.filter((section) => house && section.slots);
  const completedSets = visibleSets.filter((section) =>
    section.slots?.every((piece) => !("id" in piece)),
  );
  const stats: [string, string][] = [
    empty ? ["Status", emptyLabel] : ["Entries", fmt(entries.length)],
  ];
  if (active === "stash")
    stats.push([
      "Units filled",
      locations.filter((group) => group.items.length).length +
        "/" +
        locations.length,
    ]);
  if (!active)
    stats.push([
      "Locations",
      fmt(new Set(entries.map((item) => item.storage)).size),
    ]);
  if (visibleSets.length)
    stats.push([
      "Sets complete",
      completedSets.length + "/" + visibleSets.length,
    ]);
  if (active && !empty) {
    // DWMS stamps a storage as a whole, so all of its items agree.
    const { updated } = selected.items[0];
    // Non-breaking, so narrow screens wrap before the age and not inside it.
    const since = age(updated, now).replaceAll(" ", " ");
    stats.push([
      "Last updated",
      updated ? updated + (since && " (" + since + ")") : "Not recorded",
    ]);
  }

  const gp = (items: Item[]) => <b>{fmt(totalValue(items, by))} GP</b>;

  return (
    <Shell
      title="Storage Log - Magitek"
      search={
        <PageSearch
          label="Search storage log"
          value={query}
          onChange={setQuery}
        />
      }
      bar={
        <>
          <DeathWarnings values={values} />
          <Balance
            rows={rows}
            open={(search) => {
              setQuery("");
              navigate({ search: { ...search, ...kept } });
            }}
          />
        </>
      }
      source={"DWMS snapshot · " + modified}
    >
      <nav className="osrs-tabs-list tab-row" aria-label="Storage categories">
        {[undefined, ...tabs].map((key) => (
          <Link
            key={key ?? "all"}
            className={tabClass}
            to="/storage-log"
            search={{ category: key, ...kept }}
            activeOptions={{ exact: true }}
            aria-current={active === key ? "page" : undefined}
            data-active={active === key || undefined}
            onClick={() => setQuery("")}
          >
            {key ? categoryInfo(key)[0] : "All"}
          </Link>
        ))}
      </nav>
      <Panes
        label={menuLabel}
        list={
          <div className="osrs-list" key={active ?? "all"}>
            {optionGroups(options).map(([group, items]) => (
              <section key={group ?? ""}>
                {group && <h2>{group}</h2>}
                {items.map((option) => (
                  <Link
                    key={option.value}
                    className={
                      option.items.length
                        ? "osrs-list-item"
                        : "osrs-list-item muted"
                    }
                    title={option.items.length ? undefined : emptyLabel}
                    aria-label={
                      option.items.length
                        ? undefined
                        : option.label + " · " + emptyLabel
                    }
                    to="/storage-log"
                    search={selectionSearch(option.value)}
                    activeOptions={{ exact: true }}
                    aria-current={option === selected ? "page" : undefined}
                    data-selected={option === selected || undefined}
                    ref={option === selected ? locationLink : undefined}
                  >
                    {option.label}
                  </Link>
                ))}
              </section>
            ))}
          </div>
        }
        picker={
          <OptionSelect
            className={empty ? "pane-picker muted" : "pane-picker"}
            label={menuLabel}
            options={options.map((option) => ({
              value: option.value,
              label:
                option.label +
                (option.items.length
                  ? ""
                  : " (" + emptyLabel.toLowerCase() + ")"),
              group: option.group,
              muted: !option.items.length,
            }))}
            value={selected.value}
            onChange={(value) => navigate({ search: selectionSearch(value) })}
          />
        }
      >
        <PaneHeading
          title={active ? selected.value : selected.label}
          stats={stats}
          tools={
            !empty && (
              <div className="pane-tools">
                <span>Sort:</span>
                <OptionSelect
                  label="Sort by"
                  options={sorts}
                  value={sort}
                  onChange={(value) =>
                    navigate({
                      search: (current) => ({
                        ...current,
                        sort: value === sorts[0].value ? undefined : value,
                      }),
                    })
                  }
                />
              </div>
            )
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
              navigate({
                search: (current) => ({
                  ...current,
                  value: by === "alch" ? undefined : "alch",
                }),
              })
            }
          >
            {by === "alch" ? "High alch" : "GE value"}: {gp(entries)}
            {active && locations.length > 1 && (
              <>
                {" "}
                · All {categoryInfo(active)[0]}:{" "}
                {gp(rows.filter((item) => item.category === active))}
              </>
            )}
            <ArrowLeftRight aria-hidden />
          </button>
        </PaneHeading>
        <LogEntries
          key={JSON.stringify([active, selected.value, term, sort])}
          sections={visible}
          house={house}
          unfilled={unfilled}
          empty={empty}
          by={by}
          now={active ? undefined : now}
        />
      </Panes>
    </Shell>
  );
}
