import { optionGroups } from "../../shared/shell";
import type { Item, Snapshot } from "./data";
import { itemKey, parsePlace, placeKey, type Place } from "./favourites";
import { houseSets, type LogSection, type MissingPiece } from "./house-sets";
import {
  alphabetical,
  bankTabs,
  deathsCoffer,
  isRanking,
  potionSections,
  potionStorage,
  sortItems,
  sortOptions,
  sortSets,
  type Valuation,
} from "./log-sort";
import {
  shortOf,
  stashUnits,
  type OwnedElsewhere,
  type Ready,
} from "./owned-elsewhere";
import { compareStashes, stashParts } from "./stash";
import { categoryInfo, combineItems, fmt, groupItems } from "./storage";

export type LogSearch = {
  category?: string;
  location?: string;
  overview?: string;
  sort?: string;
  value?: "alch";
  /** Someone's shared export, to show instead of the open one. */
  share?: string;
};

export type ViewOption = {
  value: string;
  label: string;
  group?: string;
  items: Item[];
  /** What the option lists. The catch-alls are not a place. */
  place?: Place;
  /** Set for the list of what can be filled or completed. */
  ready?: Ready;
};

export const favouritesTab = "favourites";

/** What the list of what can be filled or completed is called in the URL. */
const readyView = "ready";

/** How many are ready, as opposed to an item short. */
function readyOption(active: string, ready: Ready): ViewOption {
  const count = ready.sections.filter(
    ({ group }) => group !== shortOf.stash && group !== shortOf.poh,
  ).length;
  return {
    value: readyView,
    label: (active === "stash" ? "Can fill" : "Can complete") + ` (${count})`,
    items: [],
    ready,
  };
}

export type StorageGroup = { category: string; name: string; items: Item[] };

export function buildStorageGroups(
  rows: Item[],
  storages: Snapshot["storages"],
  only?: Snapshot["storages"][number],
): StorageGroup[] {
  const groups = groupItems(rows);
  const key = (group: { category: string; name: string }) =>
    group.category + "/" + group.name;
  if (only) return groups.filter((group) => key(group) === key(only));
  const recorded = new Set(groups.map(key));
  const units = [...stashUnits.keys()].map((name) => ({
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
}

export function buildViewOptions({
  groups,
  rows,
  tabs,
  active,
  favouriting,
  favouritePlaces,
  favouriteRows,
  hasFavouriteItems,
  ready,
}: {
  groups: StorageGroup[];
  rows: Item[];
  tabs: string[];
  active?: string;
  favouriting: boolean;
  favouritePlaces: string[];
  favouriteRows: Item[];
  hasFavouriteItems: boolean;
  /** What can be filled or completed in the active category, if anything. */
  ready?: Ready;
}): ViewOption[] {
  const categoryOption = (key: string): ViewOption => ({
    value: key,
    label: categoryInfo(key)[0],
    items: rows.filter((item) => item.category === key),
    place: { category: key },
  });

  if (favouriting) {
    const byLabel = (a: ViewOption, b: ViewOption) =>
      alphabetical.compare(a.label, b.label);
    const places = favouritePlaces.map((key): ViewOption => {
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
      ...(hasFavouriteItems || !places.length ? [all] : []),
      ...places.filter(({ place }) => !place?.name).sort(byLabel),
      ...places.filter(({ place }) => place?.name).sort(byLabel),
    ];
  }

  if (active) {
    const stash = active === "stash";
    const places = groups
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
    return ready ? [readyOption(active, ready), ...places] : places;
  }

  return [
    {
      value: "",
      label: "All locations",
      items: rows.filter((item) => !item.copy),
    },
    ...tabs.map(categoryOption),
  ];
}

export function buildLogSections({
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
}: {
  selected: ViewOption;
  rows: Item[];
  tabs: string[];
  active?: string;
  kind?: string;
  place?: string;
  rawSort?: string;
  by: Valuation;
  unfilled: boolean;
  house: boolean;
  mixed: boolean;
  notStored: MissingPiece[];
  elsewhere: OwnedElsewhere;
}) {
  const sorts = sortOptions(
    house ? "house" : kind === "bank" ? "bank" : mixed ? "mixed" : "location",
  );
  // The choice stays in the URL while browsing views that do not offer it.
  const sort = (sorts.find(({ value }) => value === rawSort) ?? sorts[0]).value;
  const sorted = sortItems(selected.items, sort, by);
  // The game's own layout, in place of the usual grid.
  const potions =
    kind === "bank" && place === potionStorage && sort === "stored";

  const unit = unfilled && place ? elsewhere.requirementsOf(place) : undefined;
  const sections: LogSection[] = unfilled
    ? [{ name: "", items: [], slots: unit?.pieces }]
    : selected.ready
      ? selected.ready.sections
      : house
        ? elsewhere.annotate(
            sortSets(houseSets(sorted, place ?? "", rows), sort, by),
          )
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

  return { sorts, sort, potions, sections, unit };
}

export function filterLogSections(
  sections: LogSection[],
  term: string,
  house: boolean,
  suggested: boolean,
): LogSection[] {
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
  return sections
    .flatMap((section) => {
      if (
        !term ||
        ((house || suggested) &&
          [section.name, section.note].join(" ").toLowerCase().includes(term))
      )
        return [section];
      if (section.slots) return section.slots.some(matches) ? [section] : [];
      const items = section.items.filter(matches);
      return items.length ? [{ ...section, items }] : [];
    })
    .filter((section) => section.items.length || section.slots);
}

export function buildLogStats({
  empty,
  emptyText,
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
  unbuilt,
}: {
  empty: boolean;
  emptyText: string;
  entries: Item[];
  stash: boolean;
  groups: StorageGroup[];
  mixed: boolean;
  visible: LogSection[];
  house: boolean;
  place?: string;
  selected: ViewOption;
  observed: Map<string, string | undefined>;
  imported: Set<string>;
  /** The selected STASH unit, when nothing is in it. */
  unit?: ReturnType<OwnedElsewhere["requirementsOf"]>;
  /** Whether the selected place is a STASH unit that is not built. */
  unbuilt: boolean;
}): {
  stats: [string, string][];
  owned: Item[];
  updatedInfo?: { label: string; updated: string };
} {
  const visibleSets = visible.filter((section) => house && section.slots);
  const completedSets = visibleSets.filter((section) =>
    section.slots?.every((piece) => !("id" in piece)),
  );
  const suggested = Boolean(selected.ready);
  const stats: [string, string][] = suggested
    ? optionGroups(visible).map(([group, found]) => [
        group ?? "",
        fmt(found.length),
      ])
    : [
        empty
          ? ["Status", unit && unbuilt ? "Not built yet" : emptyText]
          : ["Entries", fmt(entries.length)],
      ];
  if (unit)
    stats.push([
      "You have",
      `${unit.sources.length - unit.missing}/${unit.sources.length} items`,
    ]);
  if (stash) {
    const units = groups.filter((group) => group.category === "stash");
    stats.push([
      "Units filled",
      units.filter((unit) => unit.items.length).length + "/" + units.length,
    ]);
  }
  if (mixed && !suggested)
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
  let updatedInfo: { label: string; updated: string } | undefined;
  if (place && (!empty || observed.has(place))) {
    // A storage is stamped as a whole, so all of its items agree.
    const updated = selected.items[0]?.updated ?? observed.get(place) ?? "";
    updatedInfo = {
      label: imported.has(place) ? "Imported" : "Last updated",
      updated,
    };
  }
  return { stats, owned, updatedInfo };
}

export function missingFavourites(
  favouriting: boolean,
  selectedValue: string,
  favourites: MissingPiece[],
  favouriteRows: Item[],
) {
  return favouriting && !selectedValue
    ? favourites.filter(
        (piece) =>
          !favouriteRows.some((row) => itemKey(row) === itemKey(piece)),
      )
    : [];
}
