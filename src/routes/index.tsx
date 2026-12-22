import { createFileRoute, Link } from "@tanstack/react-router";

import { useState, useRef, useEffect, useMemo } from "react";
import {
  BookOpen,
  Puzzle,
  Coins,
  Search,
  ChevronDown,
  ChevronRight,
  X,
  Shield,
  Layers,
  ArrowLeft,
  LayoutGrid,
  List,
} from "lucide-react";
import {
  categories,
  categoryInfo,
  fmt,
  Sprite,
  StorageIcon,
  groupItems,
  DeathWarnings,
  loadSnapshot,
  SnapshotError,
  type Storage,
} from "../storage";

export const Route = createFileRoute("/")({
  loader: () => loadSnapshot(),
  component: Dashboard,
  errorComponent: SnapshotError,
});

function Contents({
  storage,
  focused,
  open,
}: {
  storage: Storage;
  focused: boolean;
  open: () => void;
}) {
  const { name, items, category } = storage;
  const title = (
    <>
      <StorageIcon storage={storage} />
      {name}
      <span className="count">{fmt(items.length)}</span>
    </>
  );
  return (
    <section>
      <h2>
        {focused ? (
          title
        ) : (
          <button onClick={open}>
            {title}
            <ChevronRight />
          </button>
        )}
      </h2>
      <ul>
        {items.map((r, i) => (
          <li
            key={r.item_name + "-" + r.item_id + "-" + i}
            title={r.item_name + (r.item_id ? " (#" + r.item_id + ")" : "")}
          >
            <span className="sprite">
              <Sprite
                id={r.item_id || r.iconId}
                fallback={categoryInfo(category)[1]}
              />
            </span>
            <span className="name">{r.item_name}</span>
            <strong
              className={
                r.quantity >= 10000000
                  ? "large"
                  : r.quantity >= 100000
                    ? "medium"
                    : undefined
              }
            >
              {fmt(r.quantity)}
              {category === "coins" && " GP"}
            </strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Selection = { category: string; location?: string };
const initial: Selection = { category: "carryable" };
function Dashboard() {
  const { rows, modified, values } = Route.useLoaderData();
  const storages = useMemo(() => groupItems(rows), [rows]);
  const [browse, setBrowse] = useState(initial);
  const [searchScope, setSearchScope] = useState<Selection>({
    category: "all",
  });
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [list, setList] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const balance = useRef<HTMLDetailsElement>(null);
  const term = query.trim().toLowerCase();
  const { category, location } = term ? searchScope : browse;

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key === "/" && document.activeElement !== input.current) {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === "Escape") {
        if (balance.current?.open) balance.current.open = false;
        else setQuery("");
      }
    }
    function dismiss(e: MouseEvent) {
      if (balance.current && !balance.current.contains(e.target as Node))
        balance.current.open = false;
    }
    document.addEventListener("keydown", shortcut);
    document.addEventListener("click", dismiss);
    return () => {
      document.removeEventListener("keydown", shortcut);
      document.removeEventListener("click", dismiss);
    };
  }, []);

  function select(next: Selection) {
    if (term) setSearchScope(next);
    else setBrowse(next);
    window.scrollTo(0, 0);
  }
  function openStorage(next: Selection) {
    setQuery("");
    setNote("");
    setBrowse(next);
    if (balance.current) balance.current.open = false;
    window.scrollTo(0, 0);
  }

  const matches =
    !note && !term
      ? storages
      : storages
          .map((s) => ({
            ...s,
            items: s.items.filter(
              (r) =>
                (!note || note === r.noted) &&
                (!term ||
                  [r.item_name, r.item_id, r.storage].some((value) =>
                    value.toLowerCase().includes(term),
                  )),
            ),
          }))
          .filter((s) => !term || s.items.length || s.name === location);
  const locations = matches.filter(
    (s) => category === "all" || s.category === category,
  );
  const visible = locations.filter(
    (s) => s.items.length && (!location || s.name === location),
  );
  const stacks = (groups: Storage[]) =>
    groups.reduce((total, s) => total + s.items.length, 0);
  const money = rows.filter(
    (r) =>
      r.category === "coins" || (r.category === "death" && r.item_id === "995"),
  );

  const tabs = [
    ...new Set([...Object.keys(categories), ...rows.map((r) => r.category)]),
  ];

  return (
    <>
      <header>
        <div className="bar">
          <div className="brand">
            <img src="/vault.svg" alt="" />
            OSRSKit
          </div>
          <div className="search">
            <Search />
            <input
              ref={input}
              placeholder="Search by item, ID or location"
              aria-label="Search all storages"
              value={query}
              onChange={(e) => {
                if (!term) {
                  setSearchScope({ category: "all" });
                  setNote("");
                }
                setQuery(e.target.value);
                window.scrollTo(0, 0);
              }}
            />
            {query ? (
              <button aria-label="Clear search" onClick={() => setQuery("")}>
                <X />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <details ref={balance}>
            <summary>
              <Sprite id="995" fallback={Coins} />
              {fmt(money.reduce((s, r) => s + r.quantity, 0))} GP
              <ChevronDown />
            </summary>
            <div className="money">
              <h3>Coin balances</h3>
              {money.map((r, i) => (
                <button
                  key={i}
                  onClick={() =>
                    openStorage({ category: r.category, location: r.storage })
                  }
                >
                  {r.storage}
                  <b>{fmt(r.quantity)}</b>
                </button>
              ))}
            </div>
          </details>
          <div className="profile">
            <Sprite id="12813" fallback={Shield} />
            <div>
              Magitek<small>Ultimate Ironman</small>
            </div>
          </div>
        </div>
      </header>
      <main>
        <div className="vault-links">
          <DeathWarnings values={values} />
          <div className="kit-links">
            <Link className="switch-view" to="/plugins">
              <Puzzle size={20} />
              Plugins
            </Link>
            <Link className="switch-view" to="/storage-log">
              <Sprite id="22711" fallback={BookOpen} />
              Storage Log
            </Link>
          </div>
        </div>
        <nav aria-label="Storage categories">
          {tabs.map((key) => {
            const [title, Icon, iconId] = categoryInfo(key);
            const count = stacks(
              key === "all"
                ? matches
                : matches.filter((s) => s.category === key),
            );
            return (
              <button
                key={key}
                aria-pressed={key === category}
                onClick={() => select({ category: key })}
              >
                <Sprite id={iconId} fallback={Icon} />
                {title}
                <span>{fmt(count)}</span>
              </button>
            );
          })}
        </nav>
        <div className="workspace">
          <aside>
            <h3>
              Locations <span>{locations.length}</span>
            </h3>
            <div className="choices" key={category}>
              <button
                aria-pressed={!location}
                onClick={() => select({ category })}
              >
                <Sprite id="22711" fallback={Layers} />
                All locations<span>{fmt(stacks(locations))}</span>
              </button>
              {locations.map((s) => (
                <button
                  key={s.category + s.name}
                  aria-pressed={location === s.name}
                  onClick={() => select({ category, location: s.name })}
                >
                  <StorageIcon storage={s} />
                  {s.name}
                  <span>{fmt(s.items.length)}</span>
                </button>
              ))}
            </div>
            <select
              aria-label="Storage location"
              value={location ?? ""}
              onChange={(e) =>
                select({ category, location: e.target.value || undefined })
              }
            >
              <option value="">All locations ({locations.length})</option>
              {locations.map((s) => (
                <option key={s.category + s.name} value={s.name}>
                  {s.name} ({fmt(s.items.length)})
                </option>
              ))}
            </select>
            <footer>
              DWMS snapshot<small>{modified}</small>
            </footer>
          </aside>
          <div className="contents">
            <div className="toolbar">
              {location ? (
                <button className="back" onClick={() => select({ category })}>
                  <ArrowLeft />
                  All locations
                </button>
              ) : (
                <h1>
                  {term
                    ? "Search results"
                    : category === "all"
                      ? "All storages"
                      : categoryInfo(category)[0]}
                </h1>
              )}
              <span aria-live="polite">
                {fmt(stacks(visible))}{" "}
                {stacks(visible) === 1 ? "entry" : "entries"}
              </span>
              <select
                aria-label="Note status"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              >
                <option value="">All forms</option>
                <option value="True">Noted</option>
                <option value="False">Unnoted</option>
              </select>
              <div className="views">
                <button
                  aria-label="Grid view"
                  aria-pressed={!list}
                  onClick={() => setList(false)}
                >
                  <LayoutGrid />
                </button>
                <button
                  aria-label="List view"
                  aria-pressed={list}
                  onClick={() => setList(true)}
                >
                  <List />
                </button>
              </div>
            </div>
            <div className={list ? "list" : "grid"}>
              {visible.map((s) => (
                <Contents
                  key={s.category + s.name}
                  storage={s}
                  focused={!!location && !term && !note}
                  open={() =>
                    openStorage({ category: s.category, location: s.name })
                  }
                />
              ))}
            </div>
            {!visible.length && (
              <div className="empty">
                {term || note ? "No matching items" : "No recorded items here"}
                <button onClick={() => openStorage({ category: "all" })}>
                  Show all storages
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
