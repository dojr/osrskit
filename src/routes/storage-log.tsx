import { compareStashes, stashLabel, stashParts } from "../stash";
import requirements from "../stash-requirements.json";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, useRef, useEffect } from "react";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
  ItemGrid,
  loadSnapshot,
  PotionList,
} from "../storage";
import { ItemMenu, itemKey, useFavourites } from "../favourites";
import { houseSets, type LogSection, type MissingPiece } from "../house-sets";
import {
  alphabetical,
  bankTabs,
  isRanking,
  deathsCoffer,
  itemValue,
  potionSections,
  potionStorage,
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
  source?: "osrskit";
};
export const Route = createFileRoute("/storage-log")({
  validateSearch: (search: Record<string, unknown>): LogSearch => ({
    overview: typeof search.overview === "string" ? search.overview : undefined,
    category: typeof search.category === "string" ? search.category : undefined,
    location: typeof search.location === "string" ? search.location : undefined,
    sort: typeof search.sort === "string" ? search.sort : undefined,
    value: search.value === "alch" ? "alch" : undefined,
    source: search.source === "osrskit" ? "osrskit" : undefined,
  }),
  head: () => ({ meta: [{ title: "Storage Log | OSRSKit" }] }),
  loaderDeps: ({ search }) => ({ source: search.source }),
  loader: ({ deps }) => loadSnapshot({ data: deps.source }),
  shouldReload: false,
  component: StorageLog,
  errorComponent: SnapshotError,
});

/** Test switch between the DWMS snapshot and the companion plugin's own export. */
function SourceSwitch() {
  const { source } = Route.useSearch();
  return (
    <Link
      className={buttonVariants({ size: "sm" }) + " source-switch"}
      title={source ? "Show DWMS snapshot" : "Show plugin export"}
      to="/storage-log"
      search={(current) => ({
        ...current,
        source: source ? undefined : "osrskit",
      })}
    >
      {source ? "Plugin" : "DWMS"}
      <ArrowLeftRight aria-hidden />
    </Link>
  );
}

function SnapshotError() {
  const { source } = Route.useSearch();
  return (
    <Shell title="Storage snapshot" bar={<SourceSwitch />}>
      <div className="empty" role="alert">
        Could not load the snapshot. Place a valid{" "}
        {source
          ? "plugin export at data/storage.json"
          : "DWMS CSV at data/dwms-items.csv"}{" "}
        and reload.
      </div>
    </Shell>
  );
}

// DWMS supplies a representative icon for requirements with alternatives.
const stashRequirements = new Map(
  Object.entries(requirements).map(([unit, pieces]) => [
    stashLabel("STASH #" + unit),
    Object.entries(pieces).map(([name, id]) => ({ name, id: String(id) })),
  ]),
);

function LogEntries({
  character,
  sections,
  house,
  unfilled,
  counts,
  vials,
  empty,
  by,
  now,
}: {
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
  now?: number;
}) {
  const [item, inspect] = useState<Item | MissingPiece>();
  if (!sections.length)
    return <div className="empty">{empty ?? "No matching entries"}</div>;
  return (
    <>
      <ScrollArea className="pane-scroll">
        <ItemMenu character={character}>
          {sections.map(({ name, items, slots }) => {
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
                  {name} {counts && <b>{fmt(items.length)}</b>}
                </h2>
                {grid}
              </section>
            );
          })}
        </ItemMenu>
      </ScrollArea>
      <div className="log-detail">
        {item && "id" in item ? (
          <>
            <span>
              <b>{item.name}</b> ·{" "}
              {house
                ? "Missing from this set"
                : unfilled
                  ? "Required for this STASH"
                  : "Not stored anywhere"}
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
      (item.category === "coins" && item.storage !== deathsCoffer) ||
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

const favouritesTab = "favourites";

function StorageLog() {
  const { character, rows, storages, values, modified, now } =
    Route.useLoaderData();
  const {
    category,
    location: rawLocation,
    overview,
    sort: rawSort,
    value,
    source,
  } = Route.useSearch();
  // Carried between views.
  const kept = { sort: rawSort, value, source };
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
    // The plugin export lists empty STASH units itself, so skip repeats.
    for (const storage of [...storages, ...units]) {
      if (recorded.has(key(storage))) continue;
      recorded.add(key(storage));
      groups.push({ ...storage, items: [] });
    }
    return groups;
  }, [rows, storages]);
  // Links may predate a boat's name or a STASH unit's label, or come from the
  // other source, which may not know the name.
  const location =
    rawLocation &&
    (groups.find(
      ({ name }) =>
        name.startsWith(rawLocation + " · ") ||
        rawLocation.startsWith(name + " · "),
    )?.name ??
      stashLabel(rawLocation));
  const observed = new Map(
    storages
      .filter((storage) => storage.observed)
      .map((storage) => [storage.name, storage.updated]),
  );
  const imported = new Set(
    storages
      .filter((storage) => storage.imported)
      .map((storage) => storage.name),
  );
  const tabs = [...new Set(groups.map((group) => group.category))].sort(
    (a, b) => alphabetical.compare(categoryInfo(a)[0], categoryInfo(b)[0]),
  );
  const favourites = useFavourites(character);
  const favouriteRows = rows.filter(
    (item) => !item.copy && favourites.has(itemKey(item)),
  );
  const favouriting = category === favouritesTab;
  const active =
    category && (favouriting || tabs.includes(category))
      ? category
      : groups.find((group) => group.name === location)?.category;
  const stash = active === "stash";
  const locations = favouriting
    ? groupItems(favouriteRows)
    : groups.filter((group) => group.category === active);
  locations.sort((a, b) =>
    stash
      ? compareStashes(a.name, b.name)
      : alphabetical.compare(a.name, b.name),
  );
  const options = active
    ? locations.map(({ name, items }) => {
        const [group, label] = stash ? stashParts(name) : [undefined, name];
        return { value: name, label, group, items };
      })
    : [
        {
          value: "",
          label: "All locations",
          group: undefined,
          items: rows.filter((item) => !item.copy),
        },
        ...tabs.map((key) => ({
          value: key,
          label: categoryInfo(key)[0],
          group: undefined,
          items: rows.filter((item) => item.category === key),
        })),
      ];
  if (favouriting)
    options.unshift({
      value: "",
      label: "All favourites",
      group: undefined,
      items: favouriteRows,
    });
  const emptyLabel = (name: string) =>
    favouriting
      ? "No favourites yet"
      : stash
        ? "Unfilled"
        : observed.has(name)
          ? "Empty"
          : "Nothing recorded";
  const selected =
    options.find(
      (option) => option.value === (active ? (location ?? "") : overview),
    ) ??
    options.find((option) => option.items.length) ??
    options[0];
  const selectionSearch = (value: string): LogSearch =>
    active
      ? { category: active, location: value || undefined, ...kept }
      : { overview: value || undefined, ...kept };
  const menuLabel = active ? "Storage location" : "Category overview";
  const locationLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    locationLink.current?.scrollIntoView({ block: "nearest" });
  }, [active, selected.value]);

  const term = query.trim().toLowerCase();
  const house = active === "poh";
  // Listed by item, so locations are mixed until one is chosen.
  const mixed = !active || (favouriting && !selected.value);
  const notStored =
    favouriting && mixed
      ? favourites.list.filter(
          (piece) =>
            !favouriteRows.some((row) => itemKey(row) === itemKey(piece)),
        )
      : [];
  const empty = !selected.items.length && !notStored.length;
  const unfilled = empty && stash;
  const sorts = sortOptions(
    house ? "house" : active === "bank" ? "bank" : mixed ? "mixed" : "location",
  );
  // The choice stays in the URL while browsing views that do not offer it.
  const sort = (sorts.find(({ value }) => value === rawSort) ?? sorts[0]).value;
  const sorted = sortItems(selected.items, sort, by);
  // The game's own layout, in place of the usual grid.
  const potions =
    active === "bank" && selected.value === potionStorage && sort === "stored";
  const sections: LogSection[] = unfilled
    ? [{ name: "", items: [], slots: stashRequirements.get(selected.value) }]
    : house
      ? sortSets(houseSets(sorted, selected.value, rows), sort, by)
      : !active && !selected.value && !isRanking(sort)
        ? tabs.map((key) => ({
            name: categoryInfo(key)[0],
            items: sorted.filter((item) => item.category === key),
          }))
        : potions
          ? potionSections(sorted)
          : active === "bank" &&
              sort === "stored" &&
              sorted.some((item) => item.tab)
            ? bankTabs(sorted)
            : [
                { name: "", items: sorted },
                ...(notStored.length
                  ? [{ name: "Not stored", items: [], slots: notStored }]
                  : []),
              ];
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
    empty
      ? ["Status", emptyLabel(selected.value)]
      : ["Entries", fmt(entries.length)],
  ];
  if (stash)
    stats.push([
      "Units filled",
      locations.filter((group) => group.items.length).length +
        "/" +
        locations.length,
    ]);
  if (mixed)
    stats.push([
      "Locations",
      fmt(new Set(entries.map((item) => item.storage)).size),
    ]);
  if (visibleSets.length)
    stats.push([
      "Sets complete",
      completedSets.length + "/" + visibleSets.length,
    ]);
  const coffer = active && selected.value === deathsCoffer;
  if (coffer)
    stats.push(["Not withdrawable", "Only pays death fees and boss instances"]);
  const owned = coffer
    ? entries
    : entries.filter((item) => item.storage !== deathsCoffer);
  if (!mixed && (!empty || observed.has(selected.value))) {
    // A storage is stamped as a whole, so all of its items agree.
    const updated =
      selected.items[0]?.updated ?? observed.get(selected.value) ?? "";
    // Non-breaking, so narrow screens wrap before the age and not inside it.
    const since = age(updated, now).replaceAll(" ", " ");
    stats.push([
      imported.has(selected.value) ? "Imported from DWMS" : "Last updated",
      updated ? updated + (since && " (" + since + ")") : "Not recorded",
    ]);
  }

  return (
    <Shell
      title={"Storage Log" + (character ? " - " + character : "")}
      bar={
        <>
          <DeathWarnings values={values} />
          <SourceSwitch />
          <Balance
            rows={rows}
            open={(search) => {
              setQuery("");
              navigate({ search: { ...search, ...kept } });
            }}
          />
        </>
      }
      source={
        <>
          {source ? "Plugin export" : "DWMS snapshot"} · {modified}
        </>
      }
    >
      <nav className="osrs-tabs-list tab-row" aria-label="Storage categories">
        {[undefined, favouritesTab, ...tabs].map((key) => (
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
                    title={
                      option.items.length ? undefined : emptyLabel(option.value)
                    }
                    aria-label={
                      option.items.length
                        ? undefined
                        : option.label + " · " + emptyLabel(option.value)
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
                  : " (" + emptyLabel(option.value).toLowerCase() + ")"),
              group: option.group,
              muted: !option.items.length,
            }))}
            value={selected.value}
            onChange={(value) => navigate({ search: selectionSearch(value) })}
          />
        }
      >
        <PaneHeading
          title={active && !favouriting ? selected.value : selected.label}
          stats={stats}
          tools={
            <div className="pane-tools">
              <PageSearch
                label="Search storage log"
                value={query}
                onChange={setQuery}
              />
              {!empty && (
                <div className="sort-row">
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
              )}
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
              navigate({
                search: (current) => ({
                  ...current,
                  value: by === "alch" ? undefined : "alch",
                }),
              })
            }
          >
            {by === "alch" ? "High alch" : "GE value"}:{" "}
            <b>{fmt(totalValue(owned, by))} GP</b>
            <ArrowLeftRight aria-hidden />
          </button>
        </PaneHeading>
        <LogEntries
          key={JSON.stringify([source, active, selected.value, term, sort])}
          character={character}
          sections={visible}
          house={house}
          unfilled={unfilled}
          counts={!active}
          vials={
            potions
              ? (selected.items.find((item) => item.item_id === "229")
                  ?.quantity ?? 0)
              : undefined
          }
          empty={
            favouriting && empty
              ? "Right-click an item to add it to your favourites"
              : empty
                ? emptyLabel(selected.value)
                : undefined
          }
          by={by}
          now={mixed ? now : undefined}
        />
      </Panes>
    </Shell>
  );
}
