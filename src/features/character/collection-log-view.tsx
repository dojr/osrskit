import { getRouteApi, Link } from "@tanstack/react-router";
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  optionGroups,
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../../shared/shell";
import { RelativeAge } from "../../shared/relative-time";
import type { Item } from "../storage/data";
import { formatTimestamp } from "../storage/export-file";
import { ItemMenu } from "../storage/favourites";
import type { MissingPiece } from "../storage/house-sets";
import { currentItem, fmt, ItemGrid } from "../storage/storage";
import {
  isComplete,
  logPages,
  logProgress,
  obtainedOf,
  searchLog,
  type LogItem,
  type LogPage,
} from "./character";
import {
  ProfileBar,
  ProfileFooter,
  ProfileLookup,
  ProfileStatus,
} from "./profile-bar";
import { useProfileCharacter, useRuneProfile } from "./runeprofile";

const route = getRouteApi("/collection-log");

const unread = "Not synced yet";
const progress = (page: LogPage) =>
  page.observed ? obtainedOf(page) + "/" + page.items.length : unread;

const pageOption = (page: LogPage) => ({
  value: page.tab + "/" + page.name,
  label: page.name,
  note: progress(page),
  muted: !page.observed,
});

/** A page's items as the grid draws them, with the missing ones dimmed. */
const slotsOf = (page: LogPage, items: LogItem[]) =>
  items.map(({ id, name, quantity }): Item | MissingPiece =>
    quantity
      ? {
          category: "log",
          storage: page.name,
          item_id: String(id),
          item_name: name,
          noted: "False",
          quantity,
          updated: "",
        }
      : { id: String(id), name, unread: !page.observed },
  );

/** A page with the slots to draw, which may be only some of its items. */
type ShownPage = { page: LogPage; slots: (Item | MissingPiece)[] };

const SyncNote = () => (
  <>
    Open the Collection Log in game with the RuneProfile plugin on to sync your
    items and kill counts.
  </>
);

/** One page's items, or how to get them. */
function PageItems({
  shown: { page, slots },
  inspect,
}: {
  shown: ShownPage;
  inspect: (item: Item | MissingPiece) => void;
}) {
  return (
    <>
      {!page.observed && (
        <p className="log-note">
          {unread}. <SyncNote />
        </p>
      )}
      {slots.length > 0 && <ItemGrid items={slots} inspect={inspect} />}
    </>
  );
}

/** Where someone has an item now, as the open storage export says. */
function storedIn(rows: Item[], id: string, name: string) {
  const places = new Map<string, number>();
  for (const row of rows)
    if (!row.copy && (row.item_id === id || row.item_name === name))
      places.set(row.storage, (places.get(row.storage) ?? 0) + row.quantity);
  return [...places]
    .map(([place, quantity]) =>
      quantity > 1 ? place + " (" + fmt(quantity) + ")" : place,
    )
    .join(", ");
}

function ItemDetail({
  item,
  rows,
  children,
}: {
  item?: Item | MissingPiece;
  rows: Item[];
  /** What to say before an item is selected. */
  children: ReactNode;
}) {
  if (!item) return <span>{children}</span>;
  const missing = "id" in item;
  const [id, name] = missing
    ? [item.id, item.name]
    : [item.item_id, item.item_name];
  const places = rows.length ? storedIn(rows, id, name) : "";
  return (
    <>
      <span>
        <b>{name}</b>{" "}
        {missing
          ? "· " + (item.unread ? unread : "Not obtained")
          : "× " + fmt(item.quantity)}
      </span>
      {rows.length > 0 && (places || !missing) && (
        <span>{places ? "Stored in " + places : "Not in your storage"}</span>
      )}
    </>
  );
}

/** Kept from redrawing while typing, as a search can find the whole log. */
const SearchResults = memo(function SearchResults({
  character,
  results,
  show,
  reset,
  inspect,
}: {
  character?: string;
  results: ShownPage[];
  show?: "missing";
  reset: () => void;
  inspect: (item: Item | MissingPiece) => void;
}) {
  return results.map((shown) => {
    const { tab, name } = shown.page;
    return (
      <section key={tab + "/" + name}>
        <h2 className="log-title osrs-text-bold">
          <Link
            to="/collection-log"
            search={{ character, tab, page: name, show }}
            onClick={reset}
          >
            {name}
          </Link>{" "}
          <b>{progress(shown.page)}</b>
        </h2>
        <PageItems shown={shown} inspect={inspect} />
      </section>
    );
  });
});

function LogPages({
  character,
  requested,
  rows,
  pages,
}: {
  character: string;
  requested?: string;
  rows: Item[];
  pages: LogPage[];
}) {
  const { tab: wantedTab, page: wantedPage, show } = route.useSearch();
  const navigate = route.useNavigate();
  const [query, setQuery] = useState("");
  const [picked, inspect] = useState<Item | MissingPiece>();
  const missing = show === "missing";
  const typed = query.trim().toLowerCase();
  // Results can wait for a pause in typing.
  const term = useDeferredValue(typed);
  const results = useMemo(
    () =>
      term
        ? searchLog(pages, term, missing).map(({ page, items }) => ({
            page,
            slots: slotsOf(page, items),
          }))
        : [],
    [pages, term, missing],
  );

  const tabs = [...new Set(pages.map(({ tab }) => tab))];
  const tab = wantedTab && tabs.includes(wantedTab) ? wantedTab : tabs[0];
  const inTab = pages.filter((page) => page.tab === tab);
  const listed = term
    ? results.map(({ page }) => page)
    : inTab.filter((page) => !missing || !isComplete(page));
  const selected =
    inTab.find(({ name }) => name === wantedPage) ?? listed[0] ?? inTab[0];
  const shown = useMemo(
    () => ({
      page: selected,
      slots: slotsOf(
        selected,
        selected.items.filter(({ quantity }) => !missing || !quantity),
      ),
    }),
    [selected, missing],
  );
  const item = currentItem(
    picked,
    term ? results.flatMap(({ slots }) => slots) : shown.slots,
  );

  /** Leaves the search, and forgets an item from another page. */
  const reset = useCallback(() => {
    setQuery("");
    inspect(undefined);
  }, []);

  const current = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [selected.tab, selected.name, term]);

  const left = pages.filter(({ observed }) => !observed).length;
  const found = results.flatMap(({ page, slots }) =>
    page.observed ? slots : [],
  );
  const done = isComplete(selected);
  const read = selected.updatedAt && formatTimestamp(selected.updatedAt);
  const stats: [string, ReactNode][] = term
    ? [
        ["Pages", fmt(results.length)],
        missing
          ? ["Missing items", fmt(found.length)]
          : [
              "Obtained",
              found.filter((slot) => !("id" in slot)).length +
                "/" +
                found.length,
            ],
      ]
    : [
        [
          "Obtained",
          <span
            className={
              done
                ? "log-complete"
                : selected.observed && !obtainedOf(selected)
                  ? "log-nothing"
                  : undefined
            }
          >
            {progress(selected)}
          </span>,
        ],
        ...selected.counts.map(({ name, count }): [string, ReactNode] => [
          name,
          fmt(count),
        ]),
      ];
  if (!term && selected.observed && read)
    stats.push([
      "Synced",
      <>
        {read}
        <RelativeAge updated={read} prefix=" (" suffix=")" nonBreaking />
      </>,
    ]);
  return (
    <>
      <nav
        className="osrs-tabs-list tab-line"
        aria-label="Collection Log categories"
      >
        {tabs.map((name) => {
          const active = !term && name === tab;
          return (
            <Link
              key={name}
              className={tabClass}
              to="/collection-log"
              search={{ character: requested, tab: name, show }}
              aria-current={active ? "page" : undefined}
              data-active={active || undefined}
              onClick={reset}
            >
              {name}
            </Link>
          );
        })}
      </nav>
      <Panes
        label="Collection Log pages"
        list={
          <div className="osrs-list" key={term ? "search" : tab}>
            {optionGroups(
              listed.map((page) => ({
                page,
                group: term ? page.tab : undefined,
              })),
            ).map(([group, entries]) => (
              <section key={group ?? ""}>
                {group && <h2>{group}</h2>}
                {entries.map(({ page }) => {
                  const active = !term && page === selected;
                  return (
                    <Link
                      key={page.name}
                      className={
                        "osrs-list-item" +
                        (isComplete(page)
                          ? " log-complete"
                          : page.observed
                            ? ""
                            : " muted")
                      }
                      title={progress(page)}
                      to="/collection-log"
                      search={{
                        character: requested,
                        tab: page.tab,
                        page: page.name,
                        show,
                      }}
                      aria-current={active ? "page" : undefined}
                      data-selected={active || undefined}
                      ref={active ? current : undefined}
                      onClick={reset}
                    >
                      {page.name}
                    </Link>
                  );
                })}
              </section>
            ))}
          </div>
        }
        picker={
          <OptionSelect
            className="pane-picker"
            label="Collection Log page"
            options={[
              ...(term
                ? [{ value: "", label: "Search results" }]
                : listed.includes(selected)
                  ? []
                  : [pageOption(selected)]),
              ...listed.map((page) => ({
                ...pageOption(page),
                group: term ? page.tab : undefined,
              })),
            ]}
            value={term ? "" : pageOption(selected).value}
            onChange={(value) => {
              const page = listed.find(
                (page) => pageOption(page).value === value,
              );
              if (!page) return;
              reset();
              void navigate({
                search: {
                  character: requested,
                  tab: page.tab,
                  page: page.name,
                  show,
                },
              });
            }}
          />
        }
      >
        <PaneHeading
          title={term ? "Search results" : selected.name}
          stats={stats}
          tools={
            <div className="pane-tools">
              <PageSearch
                label="Search items and pages"
                value={query}
                onChange={setQuery}
              />
              <div className="sort-row">
                <span>Show:</span>
                <OptionSelect
                  label="Which items to show"
                  options={[
                    { value: "", label: "All items" },
                    { value: "missing", label: "Missing items" },
                  ]}
                  value={show ?? ""}
                  onChange={(value) =>
                    void navigate({
                      search: (last) => ({
                        ...last,
                        show: value === "missing" ? value : undefined,
                      }),
                    })
                  }
                />
              </div>
            </div>
          }
        />
        {term ? (
          results.length ? (
            <ScrollArea className="pane-scroll" key={term + "/" + show}>
              <ItemMenu character={character}>
                <SearchResults
                  character={requested}
                  results={results}
                  show={show}
                  reset={reset}
                  inspect={inspect}
                />
              </ItemMenu>
            </ScrollArea>
          ) : (
            <div className="empty">No matching items or pages</div>
          )
        ) : shown.slots.length ? (
          <ScrollArea
            className="pane-scroll"
            key={[selected.tab, selected.name, show].join("/")}
          >
            <ItemMenu character={character}>
              <PageItems shown={shown} inspect={inspect} />
            </ItemMenu>
          </ScrollArea>
        ) : selected.observed ? (
          <div className="empty">Nothing is missing here</div>
        ) : (
          <div className="empty open-file">
            <h2 className="osrs-text-bold">{unread}</h2>
            <p>
              <SyncNote />
            </p>
          </div>
        )}
        <div className="log-detail-slot">
          <div className="log-detail">
            <ItemDetail item={item} rows={rows}>
              {left
                ? "Collection Log isn't synced on RuneProfile yet. Open it in game with the RuneProfile plugin on."
                : rows.length
                  ? "Select an item to see where you have it."
                  : "Select an item to see its count."}
            </ItemDetail>
          </div>
        </div>
      </Panes>
    </>
  );
}

export function CollectionLogView() {
  const { character: requested } = route.useSearch();
  const navigate = route.useNavigate();
  const {
    waiting,
    active,
    lookupName,
    openCharacters,
    syncStorage,
    storageRows,
  } = useProfileCharacter(requested);
  const { state, refresh } = useRuneProfile(lookupName);
  const profile = state.status === "ready" ? state.profile : undefined;
  const log = profile?.log;
  const pages = useMemo(() => (log ? logPages(log) : []), [log]);

  const pick = (name: string) => {
    syncStorage(name);
    void navigate({
      search: (last) => ({ ...last, character: name }),
    });
  };

  if (waiting) {
    return (
      <Shell title="Collection Log" closable className="page-waiting">
        {null}
      </Shell>
    );
  }

  const overall = log && logProgress(log);
  const shownName = profile?.username ?? active?.name;

  return (
    <Shell
      title={
        "Collection Log" +
        (overall
          ? " - " + fmt(overall.obtained) + "/" + fmt(overall.total)
          : shownName
            ? " - " + shownName
            : "")
      }
      closable
      bar={
        <ProfileBar
          current={shownName}
          openCharacters={openCharacters}
          onPick={pick}
          onRefresh={refresh}
          refreshing={state.status === "ready" && state.refreshing}
          canRefresh={Boolean(lookupName)}
        />
      }
      footer={
        profile && (
          <ProfileFooter
            username={profile.username}
            updatedAt={profile.updatedAt}
          />
        )
      }
    >
      {!active ? (
        <ProfileLookup
          title="Look up a Collection Log"
          description="Browse any player's Collection Log from RuneProfile, and see where your own items are stored."
          openCharacters={openCharacters}
          onPick={pick}
        />
      ) : state.status === "ready" ? (
        pages.length ? (
          <LogPages
            // A search and a picked item belong to the character they were for.
            key={state.profile.username}
            character={state.profile.username}
            requested={requested}
            rows={storageRows}
            pages={pages}
          />
        ) : (
          <div className="empty open-file">
            <h2 className="osrs-text-bold">No Collection Log synced</h2>
            <p>
              <SyncNote />
            </p>
          </div>
        )
      ) : (
        <ProfileStatus
          active={active}
          state={state.status === "idle" ? { status: "loading" } : state}
          onPick={pick}
          onRetry={refresh}
        />
      )}
    </Shell>
  );
}
