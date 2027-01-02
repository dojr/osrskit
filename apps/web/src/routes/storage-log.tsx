import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { optionalAlchParam, optionalStringParam } from "../shared/schemas";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeftRight } from "lucide-react";
import type { Snapshot } from "../features/storage/data";
import { ownedElsewhere } from "../features/storage/owned-elsewhere";
import { ExportPage } from "../features/storage/export-page";
import {
  itemKey,
  placeData,
  placeKey,
  PlaceMenu,
  useFavouritePlaces,
  useFavourites,
} from "../features/storage/favourites";
import {
  alphabetical,
  totalValue,
  type Valuation,
} from "../features/storage/log-sort";
import { stashLabel } from "../features/storage/stash";
import { categoryInfo, DeathWarnings, fmt } from "../features/storage/storage";
import { Balance, LogEntries } from "../features/storage/storage-log-entries";
import {
  buildLogSections,
  buildLogStats,
  buildStorageGroups,
  buildViewOptions,
  favouritesTab,
  filterLogSections,
  missingFavourites,
  type LogSearch,
  type ViewOption,
} from "../features/storage/storage-log-view";
import { ShareButton } from "../features/sharing/share-button";
import { loadPreview, shareMeta } from "../features/sharing/shares";
import {
  optionGroups,
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shared/shell";
import { RelativeAge } from "../shared/relative-time";
import "../features/storage/storage-log.css";

const logSearchSchema = z.object({
  overview: optionalStringParam,
  category: optionalStringParam,
  location: optionalStringParam,
  sort: optionalStringParam,
  value: optionalAlchParam,
  /** Someone's shared export, to show instead of the open one. */
  share: optionalStringParam,
});
export const Route = createFileRoute("/storage-log")({
  validateSearch: logSearchSchema,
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

function StorageLog({ character, rows, storages, values, prices }: Snapshot) {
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
  const groups = useMemo(
    () => buildStorageGroups(rows, storages, only),
    [rows, storages, only],
  );
  const elsewhere = useMemo(
    () => ownedElsewhere({ rows, storages }),
    [rows, storages],
  );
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

  // Something shared on its own does not come with the rest of the storage.
  const ready = useMemo(
    () =>
      only
        ? undefined
        : active === "stash"
          ? elsewhere.stashes()
          : active === "poh"
            ? elsewhere.costumes()
            : undefined,
    [elsewhere, active, only],
  );

  const options = buildViewOptions({
    groups,
    rows,
    tabs,
    active,
    favouriting,
    favouritePlaces: favouritePlaces.list,
    favouriteRows,
    hasFavouriteItems: favourites.list.length > 0,
    ready,
  });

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
  const suggested = selected.ready;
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
  const notStored = missingFavourites(
    favouriting,
    selected.value,
    favourites.list,
    favouriteRows,
  );
  const empty = !selected.items.length && !notStored.length;
  const unfilled = empty && stash;

  const { sorts, sort, potions, sections, unit } = buildLogSections({
    selected,
    rows,
    tabs,
    active,
    kind,
    place,
    rawSort,
    by,
    unfilled,
    house,
    mixed,
    notStored,
    elsewhere,
  });
  const visible = filterLogSections(sections, term, house, Boolean(suggested));
  const entries = visible.flatMap((section) => section.items);
  const {
    stats: baseStats,
    owned,
    updatedInfo,
  } = buildLogStats({
    empty,
    emptyText: emptyLabel(selected),
    entries,
    stash,
    groups,
    mixed,
    visible,
    house,
    place,
    selected,
    observed,
    imported,
    unit,
    unbuilt: storages.some(
      ({ name, built }) => name === place && built === false,
    ),
  });
  const stats: [string, ReactNode][] = updatedInfo
    ? [
        ...baseStats,
        [
          updatedInfo.label,
          updatedInfo.updated ? (
            <>
              {updatedInfo.updated}
              <RelativeAge
                updated={updatedInfo.updated}
                prefix=" ("
                suffix=")"
                nonBreaking
              />
            </>
          ) : (
            "Not recorded"
          ),
        ],
      ]
    : baseStats;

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
                void navigate({ search: { ...search, ...kept } });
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
                          option.items.length || option.ready
                            ? "osrs-list-item"
                            : "osrs-list-item muted"
                        }
                        title={
                          option.items.length || option.ready
                            ? undefined
                            : emptyLabel(option)
                        }
                        aria-label={
                          option.items.length || option.ready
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
              className={
                empty && !suggested ? "pane-picker muted" : "pane-picker"
              }
              label={menuLabel}
              options={options.map((option) => ({
                value: option.value,
                label:
                  option.label +
                  (option.items.length || option.ready
                    ? ""
                    : " (" + emptyLabel(option).toLowerCase() + ")"),
                group: option.group,
                muted: !option.items.length && !option.ready,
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
          {suggested ? (
            suggested.contested && (
              <div>
                Some of these need the same item, so you can't do them all.
              </div>
            )
          ) : (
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
              <b>
                {prices ? fmt(totalValue(owned, by)) + " GP" : "Loading..."}
              </b>
              <ArrowLeftRight aria-hidden />
            </button>
          )}
        </PaneHeading>
        <LogEntries
          key={JSON.stringify([active, selected.value, sort])}
          term={term}
          character={character}
          sections={visible}
          house={house || Boolean(suggested)}
          unfilled={unfilled || (active === "stash" && Boolean(suggested))}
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
              : suggested && !suggested.sections.length
                ? active === "stash"
                  ? "You don't have what any unfilled unit needs"
                  : "You don't have what any set is missing"
                : empty && !suggested
                  ? emptyLabel(selected)
                  : undefined
          }
          by={by}
          showUpdated={mixed}
        />
      </Panes>
    </Shell>
  );
}
