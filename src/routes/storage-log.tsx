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
import "../storage-log.css";

type LogSearch = { category?: string; location?: string };
export const Route = createFileRoute("/storage-log")({
  validateSearch: (search: Record<string, unknown>): LogSearch => ({
    category: typeof search.category === "string" ? search.category : undefined,
    location: typeof search.location === "string" ? search.location : undefined,
  }),
  head: () => ({ meta: [{ title: "Magitek | Storage Log" }] }),
  loader: () => loadSnapshot(),
  shouldReload: false,
  component: StorageLog,
  errorComponent: SnapshotError,
});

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
  items: Item[];
  inspect: (item: Item) => void;
}) {
  return (
    <div className="log-grid">
      {items.map((item, i) => {
        const {
          item_name,
          item_id,
          iconId,
          category,
          quantity: n,
          storage,
        } = item;
        const id = item_id || iconId;
        const label = item_name + " × " + fmt(n) + " · " + storage;
        return (
          <button
            key={i}
            aria-label={label}
            title={label}
            onMouseEnter={() => inspect(item)}
            onFocus={() => inspect(item)}
            onClick={() => inspect(item)}
          >
            <Sprite id={id} fallback={categoryInfo(category)[1]} />
            {!id && <span>{item_name}</span>}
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

function LogEntries({ items }: { items: Item[] }) {
  const [item, inspect] = useState<Item>();
  if (!items.length)
    return <div className="log-empty">No matching entries</div>;
  return (
    <>
      <ItemGrid items={items} inspect={inspect} />
      <div className="log-detail">
        {item ? (
          <>
            <b>{item.item_name}</b> × {fmt(item.quantity)}{" "}
            <span>
              {item.storage}
              {item.item_id && " · #" + item.item_id}
            </span>
          </>
        ) : (
          "Select an item to see its quantity and location."
        )}
      </div>
    </>
  );
}

function StorageLog() {
  const { rows, values, modified } = Route.useLoaderData();
  const { category, location } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState("");
  const groups = useMemo(
    () => groupItems(rows).sort((a, b) => alphabetical.compare(a.name, b.name)),
    [rows],
  );
  const tabs = [...new Set(rows.map((r) => r.category))].sort((a, b) =>
    alphabetical.compare(categoryInfo(a)[0], categoryInfo(b)[0]),
  );
  const active = category && tabs.includes(category) ? category : undefined;
  const locations = groups.filter((s) => !active || s.category === active);
  const selected = locations.find((s) => s.name === location);
  const locationLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    locationLink.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const term = query.trim().toLowerCase();
  const entries = locations
    .flatMap((s) => (selected && s !== selected ? [] : s.items))
    .filter(
      (item) =>
        !term ||
        [item.item_name, item.item_id, item.storage].some((text) =>
          text.toLowerCase().includes(term),
        ),
    )
    .sort(
      (a, b) =>
        alphabetical.compare(a.item_name, b.item_name) ||
        alphabetical.compare(a.storage, b.storage),
    );
  const allLabel = active ? categoryInfo(active)[0] : "All items";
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
              {key ? categoryInfo(key)[0] : "All A-Z"}
            </Link>
          ))}
        </div>
        <div className="log-body">
          <div
            className="log-locations"
            role="navigation"
            aria-label="Alphabetical locations"
            key={active ?? "all"}
          >
            <Link
              to="/storage-log"
              search={{ category: active }}
              activeOptions={{ exact: true }}
              aria-current={!selected ? "page" : undefined}
            >
              All locations <span>{locations.length}</span>
            </Link>
            {locations.map((s) => (
              <Link
                key={s.category + s.name}
                to="/storage-log"
                search={{ category: active, location: s.name }}
                activeOptions={{ exact: true }}
                aria-current={s === selected ? "page" : undefined}
                ref={s === selected ? locationLink : undefined}
              >
                {s.name}
              </Link>
            ))}
          </div>
          <select
            className="log-select"
            aria-label="Storage location"
            value={selected?.name ?? ""}
            onChange={(e) =>
              navigate({
                search: {
                  category: active,
                  location: e.target.value || undefined,
                },
              })
            }
          >
            <option value="">All locations ({locations.length})</option>
            {locations.map((s) => (
              <option key={s.category + s.name}>{s.name}</option>
            ))}
          </select>
          <div className="log-items">
            <div className="log-heading">
              <h2>{selected?.name ?? allLabel}</h2>
              <div>
                Entries <b>{fmt(entries.length)}</b> · Locations{" "}
                <b>{new Set(entries.map((item) => item.storage)).size}</b>
              </div>
            </div>
            <LogEntries
              key={JSON.stringify([active, selected?.name, term])}
              items={entries}
            />
          </div>
        </div>
      </div>
      <div className="log-source">DWMS snapshot · {modified}</div>
    </main>
  );
}
