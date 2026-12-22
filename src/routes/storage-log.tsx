import { compareStashes, stashLabel } from "../stash";
import requirements from "../stash-requirements.json";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Search, X } from "lucide-react";
import { memo, useMemo, useState, useRef, useEffect } from "react";
import type { Item } from "../data.server";
import {
  categoryInfo,
  DeathWarnings,
  fmt,
  groupItems,
  loadSnapshot,
  SnapshotError,
  Sprite,
} from "../storage";
import { houseSets, type LogSection, type MissingPiece } from "../house-sets";
import "../storage-log.css";

type LogSearch = { category?: string; location?: string; overview?: string };
export const Route = createFileRoute("/storage-log")({
  validateSearch: (search: Record<string, unknown>): LogSearch => ({
    overview: typeof search.overview === "string" ? search.overview : undefined,
    category: typeof search.category === "string" ? search.category : undefined,
    location: typeof search.location === "string" ? search.location : undefined,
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

const alphabetical = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});
const quantity = (n: number) =>
  n >= 10_000_000
    ? Math.floor(n / 1_000_000) + "M"
    : n >= 100_000
      ? Math.floor(n / 1000) + "K"
      : n.toString();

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
            <Sprite
              id={id}
              fallback={missing ? undefined : categoryInfo(item.category)[1]}
            />
            {!id && !missing && <span>{item.item_name}</span>}
            {n !== 1 && (
              <strong
                className={
                  n >= 10_000_000
                    ? "large"
                    : n >= 100_000
                      ? "medium"
                      : undefined
                }
              >
                {quantity(n)}
              </strong>
            )}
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
}: {
  sections: LogSection[];
  house: boolean;
  unfilled: boolean;
}) {
  const [item, inspect] = useState<Item | MissingPiece>();
  if (!sections.length)
    return <div className="log-empty">No matching entries</div>;
  return (
    <>
      <div className="log-results">
        {sections.map(({ name, items, slots }) => {
          const grid = (
            <ItemGrid key={name} items={slots ?? items} inspect={inspect} />
          );
          if (!name) return grid;
          if (house)
            return (
              <div
                className={items.length ? "log-set" : "log-set log-set-empty"}
                key={name}
              >
                <h3>{name}</h3>
                {grid}
              </div>
            );
          return (
            <section key={name}>
              <h3>
                {name} <span>{fmt(items.length)}</span>
              </h3>
              {grid}
            </section>
          );
        })}
      </div>
      <div className="log-detail">
        {item && "id" in item ? (
          <>
            <b>{item.name}</b> ·{" "}
            {house ? "Missing from this set" : "Required for this STASH"}{" "}
            {house && <span>#{item.id}</span>}
          </>
        ) : item ? (
          <>
            <b>{item.item_name}</b> × {fmt(item.quantity)}{" "}
            <span>
              {item.storage}
              {item.item_id && " · #" + item.item_id}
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

function StorageLog() {
  const { rows, values, modified } = Route.useLoaderData();
  const { category, location: rawLocation, overview } = Route.useSearch();
  const location = rawLocation && stashLabel(rawLocation);
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const groups = groupItems(rows);
    const filled = new Set(
      groups
        .filter((group) => group.category === "stash")
        .map((group) => group.name),
    );
    for (const name of stashRequirements.keys()) {
      if (!filled.has(name))
        groups.push({ category: "stash", name, items: [] });
    }
    return groups;
  }, [rows]);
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
    ? locations.map((group) => ({
        value: group.name,
        label: group.name,
        items: group.items,
      }))
    : [
        { value: "", label: "All locations", items: rows },
        ...tabs.map((key) => ({
          value: key,
          label: categoryInfo(key)[0],
          items: rows.filter((item) => item.category === key),
        })),
      ];
  const isUnfilled = (option: { items: Item[] }) =>
    active === "stash" && !option.items.length;
  const selected =
    options.find((option) => option.value === (active ? location : overview)) ??
    options[0];
  const selectionSearch = (value: string): LogSearch =>
    active
      ? { category: active, location: value }
      : { overview: value || undefined };
  const menuLabel = active ? "Storage location" : "Category overview";
  const locationLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    locationLink.current?.scrollIntoView({ block: "nearest" });
  }, [active, selected.value]);

  const term = query.trim().toLowerCase();
  const sorted = selected.items.toSorted(
    (a, b) =>
      alphabetical.compare(a.item_name, b.item_name) ||
      alphabetical.compare(a.storage, b.storage),
  );
  const house = active === "poh";
  const unfilled = isUnfilled(selected);
  const sections: LogSection[] = unfilled
    ? [{ name: "", items: [], slots: stashRequirements.get(selected.value) }]
    : house
      ? houseSets(sorted, selected.value, rows)
      : !active && !selected.value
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
  return (
    <main className="log-page">
      <div className="vault-links">
        <Link to="/" className="switch-view">
          <ArrowLeft />
          Item Vault
        </Link>
        <DeathWarnings values={values} />
      </div>
      <div className="log-frame">
        <div className="log-title">
          <div className="search">
            <Search />
            <input
              type="search"
              aria-label="Search storage log"
              placeholder="Search storage log"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <h1>
            Storage Log <span>- Magitek</span>
          </h1>
          <Link to="/" className="log-close" aria-label="Close storage log">
            <X />
          </Link>
        </div>
        <div
          className="log-tabs"
          role="navigation"
          aria-label="Storage categories"
        >
          {[undefined, ...tabs].map((key) => (
            <Link
              key={key ?? "all"}
              to="/storage-log"
              search={{ category: key }}
              activeOptions={{ exact: true }}
              aria-current={active === key ? "page" : undefined}
              onClick={() => setQuery("")}
            >
              {key ? categoryInfo(key)[0] : "All"}
            </Link>
          ))}
        </div>
        <div className="log-body">
          <div
            className="log-locations"
            role="navigation"
            aria-label={menuLabel}
            key={active ?? "all"}
          >
            {options.map((option) => (
              <Link
                key={option.value}
                className={isUnfilled(option) ? "log-unfilled" : undefined}
                aria-label={
                  isUnfilled(option) ? option.label + " · Unfilled" : undefined
                }
                to="/storage-log"
                search={selectionSearch(option.value)}
                activeOptions={{ exact: true }}
                aria-current={option === selected ? "page" : undefined}
                ref={option === selected ? locationLink : undefined}
              >
                {option.label}
              </Link>
            ))}
          </div>
          <select
            className={unfilled ? "log-select log-unfilled" : "log-select"}
            aria-label={menuLabel}
            value={selected.value}
            onChange={(e) =>
              navigate({ search: selectionSearch(e.target.value) })
            }
          >
            {options.map((option) => (
              <option
                key={option.value}
                value={option.value}
                className={isUnfilled(option) ? "log-unfilled" : undefined}
              >
                {option.label}
                {isUnfilled(option) && " (unfilled)"}
              </option>
            ))}
          </select>
          <div className="log-items">
            <div className="log-heading">
              <h2>{selected.label}</h2>
              <div>
                {unfilled ? (
                  "Unfilled"
                ) : (
                  <>
                    Entries <b>{fmt(entries.length)}</b>
                  </>
                )}
                {active === "stash" && (
                  <>
                    {" "}
                    · Units filled{" "}
                    <b>
                      {locations.filter((group) => group.items.length).length}/
                      {locations.length}
                    </b>
                  </>
                )}
                {!active && (
                  <>
                    {" "}
                    · Locations{" "}
                    <b>{new Set(entries.map((item) => item.storage)).size}</b>
                  </>
                )}
                {visibleSets.length > 0 && (
                  <>
                    {" "}
                    · Sets complete{" "}
                    <b>
                      {completedSets.length}/{visibleSets.length}
                    </b>
                  </>
                )}
              </div>
            </div>
            <LogEntries
              key={JSON.stringify([active, selected.value, term])}
              sections={visible}
              house={house}
              unfilled={unfilled}
            />
          </div>
        </div>
      </div>
      <div className="log-source">OSRSKit · DWMS snapshot · {modified}</div>
    </main>
  );
}
