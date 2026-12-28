import { compareStashes, stashLabel, stashParts } from "../features/storage/stash";
import requirements from "../features/storage/stash-requirements.json";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Item, Snapshot } from "../features/storage/data";
import { ExportPage } from "../features/storage/export-page";
import {
  optionGroups,
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shared/shell";
import { ShareButton } from "../features/sharing/share-dialog";
import { loadPreview, shareMeta } from "../features/sharing/shares";
import { age, useNow } from "../shared/time";
import {
  categoryInfo,
  combineItems,
  currentItem,
  DeathWarnings,
  fmt,
  groupItems,
  ItemGrid,
  PotionList,
} from "../features/storage/storage";
import {
  ItemMenu,
  itemKey,
  parsePlace,
  placeData,
  placeKey,
  PlaceMenu,
  useFavouritePlaces,
  useFavourites,
  type Place,
} from "../features/storage/favourites";
import { houseSets, type LogSection, type MissingPiece } from "../features/storage/house-sets";
import {
  alphabetical,
  bankTabs,
  isRanking,
  balances,
  deathsCoffer,
  itemValue,
  potionSections,
  potionStorage,
  sortItems,
  sortOptions,
  sortSets,
  totalValue,
  type Valuation,
} from "../features/storage/log-sort";
import "../features/storage/storage-log.css";

type LogSearch = {
  category?: string;
  location?: string;
  overview?: string;
  sort?: string;
  value?: "alch";
  /** Someone's shared export, to show instead of the open one. */
  share?: string;
};
export const Route = createFileRoute("/storage-log")({
  validateSearch: (search: Record<string, unknown>): LogSearch => ({
    overview: typeof search.overview === "string" ? search.overview : undefined,
    category: typeof search.category === "string" ? search.category : undefined,
    location: typeof search.location === "string" ? search.location : undefined,
    sort: typeof search.sort === "string" ? search.sort : undefined,
    value: search.value === "alch" ? "alch" : undefined,
    share: typeof search.share === "string" ? search.share : undefined,
  }),
  loaderDeps: ({ search: { share } }) => ({ share }),
  loader: ({ deps }) => loadPreview(deps.share),
  // A link's preview never changes.
  staleTime: Infinity,
  head: ({ match, loaderData }) => ({
    meta: [
      { title: "Storage Log | OSRSKit" },
      ...shareMeta(match.search.share, loaderData),
    ],
  }),
  component: () => (
    <ExportPage title="Storage Log">
      {(data) => <StorageLog {...data} />}
    </ExportPage>
  ),
});

// A single icon can represent several alternatives.
const stashRequirements = new Map(
  Object.entries(requirements).map(([unit, pieces]) => [
    stashLabel("STASH #" + unit),
    Object.entries(pieces).map(([name, id]) => ({ name, id: String(id) })),
  ]),
);

/** Enough to fill a screen. */
const drawnAtOnce = 500;

function LogEntries({
  term,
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
  now?: number;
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
          {sections.map(({ name, items, slots }) => {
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
      <div className="log-detail-slot">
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
                  !item.parts &&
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

const favouritesTab = "favourites";

type ViewOption = {
  value: string;
  label: string;
  group?: string;
  items: Item[];
  /** What the option lists. The catch-alls are not a place. */
  place?: Place;
};

function StorageLog({ character, rows, storages, values, prices }: Snapshot) {
  const now = useNow();
  const {
    category,
    location: rawLocation,
    overview,
    sort: rawSort,
    value,
    share,
  } = Route.useSearch();
  // Carried between views.
  const kept = { sort: rawSort, value, share };
  const by: Valuation = value ?? "price";
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState("");
  // Set when only this location was shared, so there is nothing to browse.
  const only =
    share && storages.length === 1 && rows.length ? storages[0] : undefined;
  const groups = useMemo(() => {
    const groups = groupItems(rows);
    const key = (group: { category: string; name: string }) =>
      group.category + "/" + group.name;
    if (only) return groups.filter((group) => key(group) === key(only));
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
  }, [rows, storages, only]);
  // Links may predate a boat's name or a STASH unit's label.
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
  const favouritePlaces = useFavouritePlaces(character);
  const favouriteItems = new Set(favourites.list.map(itemKey));
  const favouriteRows = rows.filter(
    (item) => !item.copy && favouriteItems.has(itemKey(item)),
  );
  const favouriting = !only && category === favouritesTab;
  const active = only
    ? only.category
    : category && (favouriting || tabs.includes(category))
      ? category
      : groups.find((group) => group.name === location)?.category;
  const categoryOption = (key: string): ViewOption => ({
    value: key,
    label: categoryInfo(key)[0],
    items: rows.filter((item) => item.category === key),
    place: { category: key },
  });
  function favouriteOptions(): ViewOption[] {
    const byLabel = (a: ViewOption, b: ViewOption) =>
      alphabetical.compare(a.label, b.label);
    const places = favouritePlaces.list.map((key): ViewOption => {
      const place = parsePlace(key);
      if (place.name === undefined)
        return { ...categoryOption(key), group: "Categories" };
      // Kept when it is not in the export, so it can still be removed.
      const { category, name, items } = groups.find(
        (group) => placeKey(group) === key,
      ) ?? { category: place.category, name: place.name, items: [] };
      return {
        value: key,
        label: name,
        group: "Locations",
        items,
        place: { category, name },
      };
    });
    const all: ViewOption = {
      value: "",
      label: "All favorite items",
      items: combineItems(favouriteRows),
    };
    return [
      // With only places added, open the first of those.
      ...(favourites.list.length || !places.length ? [all] : []),
      ...places.filter(({ place }) => !place?.name).sort(byLabel),
      ...places.filter(({ place }) => place?.name).sort(byLabel),
    ];
  }
  function locationOptions(): ViewOption[] {
    const stash = active === "stash";
    return groups
      .filter((group) => group.category === active)
      .sort((a, b) =>
        stash
          ? compareStashes(a.name, b.name)
          : alphabetical.compare(a.name, b.name),
      )
      .map(({ category, name, items }) => {
        const [group, label] = stash ? stashParts(name) : [undefined, name];
        return { value: name, label, group, items, place: { category, name } };
      });
  }
  const options: ViewOption[] = favouriting
    ? favouriteOptions()
    : active
      ? locationOptions()
      : [
          {
            value: "",
            label: "All locations",
            items: rows.filter((item) => !item.copy),
          },
          ...tabs.map(categoryOption),
        ];
  const emptyLabel = ({ value, place }: ViewOption) =>
    favouriting && !value
      ? favourites.list.length
        ? "Not stored"
        : "No favourites yet"
      : place?.name === undefined
        ? "Nothing recorded"
        : place.category === "stash"
          ? "Unfilled"
          : observed.has(place.name)
            ? "Empty"
            : "Nothing recorded";
  const selected =
    options.find(
      (option) =>
        option.value ===
        (favouriting
          ? (rawLocation ?? "")
          : active
            ? (location ?? "")
            : overview),
    ) ??
    options.find((option) => option.items.length) ??
    options[0];
  // Set when a single location is selected, which may have its own layout.
  const { category: kind, name: place } = selected.place?.name
    ? selected.place
    : {};
  const stash = kind === "stash";
  // Bank Coins are part of the bank, so they are not in the export themselves.
  const shareable =
    !share && kind && place && selected.items.length
      ? storages.find(
          ({ category, name }) => category === kind && name === place,
        )
      : undefined;
  const selectionSearch = (value: string): LogSearch =>
    active
      ? { category: active, location: value || undefined, ...kept }
      : { overview: value || undefined, ...kept };
  const menuLabel = favouriting
    ? "Favourites"
    : active
      ? "Storage location"
      : "Category overview";
  const locationLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    locationLink.current?.scrollIntoView({ block: "nearest" });
  }, [active, selected.value]);

  const term = query.trim().toLowerCase();
  const house = kind === "poh";
  // Listed by item, so locations are mixed until one is chosen.
  const mixed = !place;
  const notStored =
    favouriting && !selected.value
      ? favourites.list.filter(
          (piece) =>
            !favouriteRows.some((row) => itemKey(row) === itemKey(piece)),
        )
      : [];
  const empty = !selected.items.length && !notStored.length;
  const unfilled = empty && stash;
  const sorts = sortOptions(
    house ? "house" : kind === "bank" ? "bank" : mixed ? "mixed" : "location",
  );
  // The choice stays in the URL while browsing views that do not offer it.
  const sort = (sorts.find(({ value }) => value === rawSort) ?? sorts[0]).value;
  const sorted = sortItems(selected.items, sort, by);
  // The game's own layout, in place of the usual grid.
  const potions =
    kind === "bank" && place === potionStorage && sort === "stored";
  const sections: LogSection[] = unfilled
    ? [{ name: "", items: [], slots: stashRequirements.get(place ?? "") }]
    : house
      ? sortSets(houseSets(sorted, place ?? "", rows), sort, by)
      : !active && !selected.value && !isRanking(sort)
        ? tabs.map((key) => ({
            name: categoryInfo(key)[0],
            items: sorted.filter((item) => item.category === key),
          }))
        : potions
          ? potionSections(sorted)
          : kind === "bank" &&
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
        : [
            item.item_name,
            item.item_id,
            ...(item.parts ?? [item]).map((part) => part.storage),
          ];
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
    empty ? ["Status", emptyLabel(selected)] : ["Entries", fmt(entries.length)],
  ];
  if (stash) {
    const units = groups.filter((group) => group.category === "stash");
    stats.push([
      "Units filled",
      units.filter((unit) => unit.items.length).length + "/" + units.length,
    ]);
  }
  if (mixed)
    stats.push([
      "Locations",
      fmt(
        new Set(
          entries.flatMap((item) =>
            (item.parts ?? [item]).map((part) => part.storage),
          ),
        ).size,
      ),
    ]);
  if (visibleSets.length)
    stats.push([
      "Sets complete",
      completedSets.length + "/" + visibleSets.length,
    ]);
  const coffer = place === deathsCoffer;
  if (coffer)
    stats.push(["Not withdrawable", "Only pays death fees and boss instances"]);
  const owned = coffer
    ? entries
    : entries.filter((item) => item.storage !== deathsCoffer);
  if (place && (!empty || observed.has(place))) {
    // A storage is stamped as a whole, so all of its items agree.
    const updated = selected.items[0]?.updated ?? observed.get(place) ?? "";
    // Non-breaking, so narrow screens wrap before the age and not inside it.
    const since = age(updated, now).replaceAll(" ", " ");
    stats.push([
      imported.has(place) ? "Imported" : "Last updated",
      updated ? updated + (since && " (" + since + ")") : "Not recorded",
    ]);
  }

  return (
    <Shell
      title={"Storage Log" + (character ? " - " + character : "")}
      barStart={
        <>
          {!only && (
            <Balance
              rows={rows}
              open={(search) => {
                setQuery("");
                navigate({ search: { ...search, ...kept } });
              }}
            />
          )}
          <DeathWarnings values={values} prices={prices} />
        </>
      }
      fromExport
    >
      {!only && (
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
      )}
      <Panes
        label={menuLabel}
        list={
          !only && (
            <PlaceMenu character={character}>
              <div className="osrs-list" key={active ?? "all"}>
                {optionGroups(options).map(([group, items]) => (
                  <section key={group ?? ""}>
                    {group && <h2>{group}</h2>}
                    {items.map((option) => (
                      <Link
                        key={option.value}
                        {...(option.place &&
                          placeData(
                            placeKey(option.place),
                            option.place.name ?? option.label,
                          ))}
                        className={
                          option.items.length
                            ? "osrs-list-item"
                            : "osrs-list-item muted"
                        }
                        title={
                          option.items.length ? undefined : emptyLabel(option)
                        }
                        aria-label={
                          option.items.length
                            ? undefined
                            : option.label + " · " + emptyLabel(option)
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
            </PlaceMenu>
          )
        }
        picker={
          !only && (
            <OptionSelect
              className={empty ? "pane-picker muted" : "pane-picker"}
              label={menuLabel}
              options={options.map((option) => ({
                value: option.value,
                label:
                  option.label +
                  (option.items.length
                    ? ""
                    : " (" + emptyLabel(option).toLowerCase() + ")"),
                group: option.group,
                muted: !option.items.length,
              }))}
              value={selected.value}
              onChange={(value) => navigate({ search: selectionSearch(value) })}
            />
          )
        }
      >
        <PaneHeading
          title={place ?? selected.label}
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
              {shareable && <ShareButton key={place} place={shareable} />}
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
            <b>{prices ? fmt(totalValue(owned, by)) + " GP" : "Loading..."}</b>
            <ArrowLeftRight aria-hidden />
          </button>
        </PaneHeading>
        <LogEntries
          key={JSON.stringify([active, selected.value, sort])}
          term={term}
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
            favouriting && !options.some((option) => option.place) && empty
              ? "Right-click an item, category or location to add it to your favourites"
              : empty
                ? emptyLabel(selected)
                : undefined
          }
          by={by}
          now={mixed ? now : undefined}
        />
      </Panes>
    </Shell>
  );
}
