import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { WindowClose } from "@/components/ui/window";
import type { Item } from "../features/storage/data";
import { CopyPath, CopyPathItem, localPath, pasteHint } from "../shared/copy-path";
import { ItemMenu } from "../features/storage/favourites";
import type { MissingPiece } from "../features/storage/house-sets";
import { onPhone, showPlayer, useLinkedFile } from "../features/storage/linked-file";
import { NameForm } from "../shared/name-form";
import {
  alphabetical,
  itemValue,
  sortItems,
  totalValue,
  type Valuation,
} from "../features/storage/log-sort";
import { decodeKill, logTime } from "../features/loot/loot-data";
import { chosenFiles } from "../features/loot/loot-files";
import {
  killBars,
  lootEntry,
  lootItems,
  lootSorts,
  lootTabs,
  sortClues,
  sortEntries,
  type FindItem,
  type LootEntry,
  type LootTab,
} from "../features/loot/loot-sources";
import {
  addLoot,
  dismissStatus,
  downloadLoot,
  ensureLoot,
  forgetLoot,
  openLoot,
  saveName,
  useLoot,
} from "../features/loot/loot-state";
import { loadKills, type Loot } from "../features/loot/loot-store";
import { findPlayer } from "../features/storage/players";
import { loadItems, type ItemList } from "../shared/prices";
import {
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shared/shell";
import { fmt, ItemGrid } from "../features/storage/storage";
import "../features/storage/storage-log.css";
import "../features/loot/loot.css";

type LootSearch = {
  character?: string;
  tab?: LootTab;
  /** A source's ID, or `allItems`. */
  source?: string;
  sort?: string;
  /** How a source's items are sorted, apart from the list of sources. */
  items?: string;
  value?: "alch";
};
const text = (value: unknown) =>
  typeof value === "string" && value ? value : undefined;
export const Route = createFileRoute("/loot")({
  validateSearch: (search: Record<string, unknown>): LootSearch => ({
    character: text(search.character),
    tab:
      typeof search.tab === "string" && Object.hasOwn(lootTabs, search.tab)
        ? (search.tab as LootTab)
        : undefined,
    source: text(search.source),
    sort: text(search.sort),
    items: text(search.items),
    value: search.value === "alch" ? "alch" : undefined,
  }),
  head: () => ({ meta: [{ title: "Loot | OSRSKit" }] }),
  // Before the page is shown when coming from another one. When the site is
  // opened here, the server cannot know, so the page reads it itself.
  loader: async () => {
    if (!import.meta.env.SSR) await ensureLoot();
  },
  component: LootPage,
});

const trackerPath = "~/.runelite/profiles2/$rsprofile--1.properties";
const loggerPath = "~/.runelite/loots";

const allItems = "items";
const itemSorts = [
  { value: "value", label: "Value" },
  { value: "quantity", label: "Quantity" },
  { value: "name", label: "Name" },
] as const;

const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const timeLabel = new Intl.DateTimeFormat("en-US", { timeStyle: "short" });

/** Splits "hash-Game Mode". Hashes can start with a minus. */
function splitCharacter(key: string) {
  const [, hash = key, mode] = /^(-?\d+)-(.+)$/.exec(key) ?? [];
  return { hash, mode };
}
function characterLabel(key: string, names: Loot["characters"]) {
  const { hash, mode } = splitCharacter(key);
  // Old logs are in folders named after a login, which may be an email address.
  const name =
    names[hash] ??
    (/^-?\d+$/.test(hash) ? "Account " + hash.slice(-4) : "Old account");
  return name + (mode ? " (" + mode + ")" : "");
}

/** Buttons for picking files, for when they cannot be dragged. */
function useFilePickers() {
  const folder = useRef<HTMLInputElement>(null);
  const profile = useRef<HTMLInputElement>(null);
  const backup = useRef<HTMLInputElement>(null);
  const input = (ref: typeof folder, label: string, props: object) => (
    <input
      ref={ref}
      type="file"
      hidden
      aria-label={label}
      onChange={(event) => {
        const { files } = event.target;
        if (files?.length) void addLoot(chosenFiles(files));
        // So the same files can be picked again.
        event.target.value = "";
      }}
      {...props}
    />
  );
  return {
    inputs: (
      <>
        {input(folder, "Loots folder", { webkitdirectory: "" })}
        {input(profile, "Loot Tracker file", { accept: ".properties" })}
        {input(backup, "Loot backup", { accept: ".json,application/json" })}
      </>
    ),
    pickFolder: () => folder.current?.click(),
    pickProfile: () => profile.current?.click(),
    pickBackup: () => backup.current?.click(),
  };
}

/** Where one kind of loot is, with buttons to get it. */
function LootSection({
  title,
  children,
  path,
  choose,
}: {
  title: string;
  children: ReactNode;
  path: string;
  choose: ReactNode;
}) {
  return (
    <section>
      <h2 className="osrs-text-bold">{title}</h2>
      <p>{children}</p>
      {!onPhone() && <code>{localPath(path)}</code>}
      <div className="loot-buttons">
        {choose}
        {!onPhone() && <CopyPath path={localPath(path)} />}
      </div>
    </section>
  );
}

function Welcome({
  busy,
  pickFolder,
  pickProfile,
  pickBackup,
}: {
  busy?: boolean;
  pickFolder: () => void;
  pickProfile: () => void;
  pickBackup: () => void;
}) {
  return (
    <div className="loot-welcome">
      <h1 className="osrs-text-bold">Drop your loot here</h1>
      <p>
        Browse your RuneLite loot by boss, monster and item. Add either of
        these, or both for the fullest record.
      </p>
      <LootSection
        title="Loot Tracker"
        path={trackerPath}
        choose={
          <Button size="sm" disabled={busy} onClick={pickProfile}>
            Choose file
          </Button>
        }
      >
        RuneLite's own totals for each monster, and your character names.
      </LootSection>
      <LootSection
        title="Loot Logger"
        path={loggerPath}
        choose={
          <Button size="sm" disabled={busy} onClick={pickFolder}>
            Choose folder
          </Button>
        }
      >
        Every kill with its date and drops, if you use the Loot Logger plugin.
      </LootSection>
      {!onPhone() && (
        <p className="loot-hint">
          Both are in a hidden folder. Copy a path, press its Choose button,
          then {pasteHint("file or folder")} You can also drop the whole{" "}
          <b>.runelite</b> folder here. Only these two are read.
        </p>
      )}
      <section>
        <h2 className="osrs-text-bold">Backup</h2>
        <p>Loot you downloaded from this page before.</p>
        <div className="loot-buttons">
          <Button size="sm" disabled={busy} onClick={pickBackup}>
            Choose backup
          </Button>
        </div>
      </section>
      <p className="loot-hint">
        Your loot stays in this browser and isn't uploaded.
      </p>
      <Link to="/faq" className="loot-help">
        Need help? Read the FAQ
      </Link>
    </div>
  );
}

/** Sources with their kills and value, each opening its loot. */
const SourceTable = memo(function SourceTable({
  entries,
  by,
  count,
  search,
  open,
}: {
  entries: LootEntry[];
  by: Valuation;
  count: string;
  search: LootSearch;
  open: () => void;
}) {
  return (
    <table className="loot-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>{count}</th>
          <th>{by === "alch" ? "High alch" : "GE value"}</th>
          <th>Last looted</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.id}>
            <td>
              <Link
                to="/loot"
                search={{ ...search, source: entry.id }}
                onClick={open}
              >
                {entry.name}
              </Link>
            </td>
            <td>{fmt(entry.kills)}</td>
            <td>{fmt(totalValue(entry.items, by))}</td>
            <td>{entry.last ? dateLabel.format(entry.last) : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
});

function KillChart({
  days,
  count,
  inspect,
}: {
  days: [number, number][];
  count: string;
  inspect: (detail: ReactNode) => void;
}) {
  const bars = useMemo(() => killBars(days), [days]);
  // One bar would only repeat the total.
  if (bars.length < 2) return null;
  const most = Math.max(...bars.map(({ kills }) => kills));
  const short = (label: string) => label.replace("Week of ", "");
  return (
    <section>
      <h2 className="log-title osrs-text-bold">{count} over time</h2>
      <div className="loot-chart">
        <span className="loot-chart-most">{fmt(most)}</span>
        <div className="loot-bars">
          {bars.map(({ label, kills }) => {
            const show = () =>
              inspect(
                <span>
                  <b>{label}</b> · {fmt(kills)} {count.toLowerCase()}
                </span>,
              );
            return (
              <button
                key={label}
                aria-label={label + ": " + fmt(kills)}
                onMouseEnter={show}
                onFocus={show}
                onClick={show}
              >
                <span style={{ height: (kills / most) * 100 + "%" }} />
              </button>
            );
          })}
        </div>
        <div className="loot-chart-ends">
          <span>{short(bars[0].label)}</span>
          <span>{short(bars[bars.length - 1].label)}</span>
        </div>
      </div>
    </section>
  );
}

const killsShown = 25;
function LatestKills({
  entry,
  find,
  by,
  inspect,
}: {
  entry: LootEntry;
  find: FindItem;
  by: Valuation;
  inspect: (item: Item | MissingPiece) => void;
}) {
  const [kills, setKills] = useState<string[]>();
  const [shown, setShown] = useState(killsShown);
  const { key, log } = entry.source;
  useEffect(() => {
    let current = true;
    if (log)
      loadKills(key).then(
        (kills) => current && setKills(kills),
        () => current && setKills([]),
      );
    return () => {
      current = false;
    };
  }, [key, log]);
  const latest = useMemo(
    () =>
      (kills?.slice(-shown) ?? []).reverse().map((text) => {
        const { time, kc, items } = decodeKill(text);
        const at = time && logTime(time);
        return {
          date: at ? dateLabel.format(at) : "No date",
          time: at ? timeLabel.format(at) : "",
          kc,
          items: sortItems(lootItems(items, entry.name, find), "value", by),
        };
      }),
    [kills, shown, entry.name, find, by],
  );
  return (
    <section>
      <h2 className="log-title osrs-text-bold">Latest loot</h2>
      {!log ? (
        <p className="loot-none">
          Loot Tracker only keeps totals. Loot Logger records each kill.
        </p>
      ) : (
        latest.map(({ date, time, kc, items }, i) => (
          <section className="log-set" key={i}>
            <h2>
              {date}
              {time && <small>{time}</small>}
              {kc > 0 && <small>Kill count: {fmt(kc)}</small>}
            </h2>
            <ItemGrid items={items} inspect={inspect} />
          </section>
        ))
      )}
      {kills && kills.length > shown && (
        <div className="loot-more">
          <Button size="sm" onClick={() => setShown(shown + killsShown)}>
            Show more
          </Button>
        </div>
      )}
    </section>
  );
}

/** Items on their own, or with a source's kills under them. */
function LootView({
  items,
  entry,
  count,
  character,
  find,
  by,
  searching,
}: {
  items: Item[];
  entry?: LootEntry;
  count: string;
  character: string;
  find: FindItem;
  by: Valuation;
  searching: boolean;
}) {
  const [detail, setDetail] = useState<ReactNode>();
  const inspect = useCallback(
    (item: Item | MissingPiece) => {
      if ("id" in item) return;
      const value = itemValue(item, by);
      setDetail(
        <>
          <span>
            <b>{item.item_name}</b> × {fmt(item.quantity)}
            {value > 0 &&
              item.item_id !== "995" &&
              " · " + fmt(value) + (by === "alch" ? " GP high alch" : " GP")}
          </span>
          <span>#{item.item_id}</span>
        </>,
      );
    },
    [by],
  );
  if (!items.length) return <div className="empty">No matching items</div>;
  return (
    <>
      <ScrollArea className="pane-scroll">
        <ItemMenu character={character}>
          <ItemGrid items={items} inspect={inspect} />
          {entry && !searching && (
            <>
              {entry.source.log && (
                <KillChart
                  days={entry.source.log.days}
                  count={count}
                  inspect={setDetail}
                />
              )}
              <LatestKills
                entry={entry}
                find={find}
                by={by}
                inspect={inspect}
              />
            </>
          )}
        </ItemMenu>
      </ScrollArea>
      <div className="log-detail-slot">
        <div className="log-detail">
          {detail ?? "Select an item to see its quantity and value."}
        </div>
      </div>
    </>
  );
}

/** The last list, so that coming back to the page does not wait for it. */
let lastList: ItemList | undefined;
/** Names and prices, asked for again each minute until all are available. */
function useItemList() {
  const [list, setList] = useState(lastList);
  const complete = list?.complete ?? false;
  const load = () =>
    void loadItems().then((next) => {
      lastList = next;
      setList(next);
    });
  useEffect(load, []);
  useEffect(() => {
    if (complete) return;
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [complete]);
  return list;
}

function LootPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { loot, status } = useLoot();
  const list = useItemList();
  const [query, setQuery] = useState("");
  useEffect(() => void openLoot(), []);

  const { inputs, pickFolder, pickProfile, pickBackup } = useFilePickers();

  const characters = useMemo(() => {
    const last = new Map<string, number>();
    for (const { character, log, tracker } of loot?.sources ?? [])
      last.set(
        character,
        Math.max(
          last.get(character) ?? 0,
          log?.last ?? 0,
          ...(tracker ?? []).map(({ last }) => last),
        ),
      );
    return [...last].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  }, [loot]);
  // Whoever is picked on the other pages, unless this one was asked for someone.
  // One that they do not have loot of leaves it at the latest.
  const { players, player, status: opening } = useLinkedFile();
  const shownName = players.find(({ id }) => id === player)?.name;
  const named = characters.map((key) => ({
    key,
    name: loot ? characterLabel(key, loot.characters) : undefined,
  }));
  const character =
    characters.find((key) => key === search.character) ??
    (shownName && findPlayer(named, shownName)?.key) ??
    characters[0];

  const find = useCallback<FindItem>(
    (id) => list?.find(id, loot?.items[id]) ?? ["Item " + id],
    [list, loot],
  );
  const everything = useMemo(
    () =>
      (loot?.sources ?? [])
        .filter((source) => source.character === character)
        .map((source) => lootEntry(source, find)),
    [loot, character, find],
  );

  const notice = status && (
    <div className="loot-notice loot-status" role="status">
      <span>{status.text}</span>
      {!status.busy && (
        <WindowClose aria-label="Close message" onClick={dismissStatus} />
      )}
    </div>
  );

  // Hidden until it is known which of the two sizes is next, and whose loot it is.
  if (
    !loot ||
    (character &&
      !search.character &&
      (opening === "starting" || opening === "reopening"))
  )
    return (
      <Shell title="Loot" closable className="page-waiting">
        {null}
      </Shell>
    );
  if (!character)
    return (
      <Shell title="Loot" closable className="page-fitted">
        {inputs}
        {notice}
        <Welcome
          busy={status?.busy}
          pickFolder={pickFolder}
          pickProfile={pickProfile}
          pickBackup={pickBackup}
        />
      </Shell>
    );
  if (!list)
    return (
      <Shell title="Loot" closable>
        {notice}
        <div className="empty">Loading…</div>
      </Shell>
    );

  const by: Valuation = search.value ?? "price";
  const label = characterLabel(character, loot.characters);
  const { hash } = splitCharacter(character);
  const tabs = (Object.keys(lootTabs) as LootTab[]).filter((key) =>
    everything.some((entry) => entry.tab === key),
  );
  const tab = search.tab && tabs.includes(search.tab) ? search.tab : undefined;
  const sort =
    lootSorts.find(({ value }) => value === search.sort)?.value ?? "value";
  const itemSort =
    itemSorts.find(({ value }) => value === search.items)?.value ?? "value";
  const listed = sortEntries(
    everything.filter((entry) => !tab || entry.tab === tab),
    sort,
    by,
  );
  const entry = listed.find(({ id }) => id === search.source);
  const combined = !entry && search.source === allItems;
  const overview = !entry && !combined;
  const count = entry
    ? lootTabs[entry.tab].count
    : tab
      ? lootTabs[tab].count
      : "Times looted";
  // Carried between views.
  const kept: LootSearch = {
    character: search.character,
    tab,
    sort: search.sort,
    items: search.items,
    value: search.value,
  };

  const term = query.trim().toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(term);
  const shownEntries =
    overview && term
      ? listed.filter(
          ({ name, items }) =>
            matches(name) || items.some((item) => matches(item.item_name)),
        )
      : listed;
  const allStacks = () => {
    const totals = new Map<number, number>();
    for (const { stacks } of listed)
      for (const [id, quantity] of stacks)
        totals.set(id, (totals.get(id) ?? 0) + quantity);
    return lootItems([...totals], tab ? lootTabs[tab].label : "All loot", find);
  };
  const items = overview
    ? []
    : sortItems(entry?.items ?? allStacks(), itemSort, by).filter(
        (item) => matches(item.item_name) || item.item_id === term,
      );

  const kills = (entries: LootEntry[]) =>
    entries.reduce((total, { kills }) => total + kills, 0);
  const value = overview
    ? shownEntries.reduce(
        (total, { items }) => total + totalValue(items, by),
        0,
      )
    : totalValue(items, by);
  const stats: [string, ReactNode][] = entry
    ? [
        [
          count,
          fmt(entry.kills) +
            (entry.source.log && entry.undated > 0
              ? " (" + fmt(entry.undated) + " only in Loot Tracker)"
              : ""),
        ],
        ...(entry.first && entry.last
          ? ([
              [
                "Looted",
                dateLabel.format(entry.first) +
                  " to " +
                  dateLabel.format(entry.last),
              ],
            ] as [string, ReactNode][])
          : []),
      ]
    : [
        combined
          ? ["Items", fmt(items.length)]
          : ["Sources", fmt(shownEntries.length)],
        [count, fmt(kills(overview ? shownEntries : listed))],
      ];
  const options = [
    { value: "", label: "Overview" },
    { value: allItems, label: "All items" },
    // The table beside it follows the chosen sort.
    ...(tab === "clues" ? sortClues(shownEntries) : shownEntries).map(
      ({ id, name }) => ({ value: id, label: name }),
    ),
  ];
  const selected = entry?.id ?? (combined ? allItems : "");
  const select = (source: string) => {
    setQuery("");
    navigate({ search: { ...kept, source: source || undefined } });
  };
  const change = (next: LootSearch) =>
    navigate({ search: (current) => ({ ...current, ...next }) });

  return (
    <Shell
      title={"Loot - " + label}
      closable
      bar={
        <>
          {characters.length > 1 && (
            <OptionSelect
              className="character-select"
              label="Character"
              options={characters
                .map((key) => ({
                  value: key,
                  label: characterLabel(key, loot.characters),
                }))
                .sort((a, b) => alphabetical.compare(a.label, b.label))}
              value={character}
              onChange={(key) => {
                setQuery("");
                // The other pages follow, if they are open there.
                const open = findPlayer(
                  players,
                  characterLabel(key, loot.characters),
                );
                if (open) void showPlayer(open.id);
                navigate({
                  search: { ...kept, tab: undefined, character: key },
                });
              }}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              className={buttonVariants({ size: "sm" })}
              disabled={status?.busy}
            >
              Loot files
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={pickProfile}>
                Add Loot Tracker file
              </DropdownMenuItem>
              <DropdownMenuItem onClick={pickFolder}>
                Add Loot Logger folder
              </DropdownMenuItem>
              <DropdownMenuItem onClick={pickBackup}>
                Add backup
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {!onPhone() && (
                <>
                  <CopyPathItem
                    path={localPath(trackerPath)}
                    title={
                      "Press Add Loot Tracker file, then " + pasteHint("file")
                    }
                  >
                    Copy Loot Tracker path
                  </CopyPathItem>
                  <CopyPathItem
                    path={localPath(loggerPath)}
                    title={
                      "Press Add Loot Logger folder, then " +
                      pasteHint("folder")
                    }
                  >
                    Copy Loot Logger path
                  </CopyPathItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onClick={() => void downloadLoot()}>
                Download backup
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (
                    confirm(
                      "Remove all loot from this browser? Your RuneLite files are not changed, but they may no longer have all of it. Download a backup first to keep everything.",
                    )
                  )
                    void forgetLoot().then(() => navigate({ search: {} }));
                }}
              >
                Clear saved loot
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
      footer={
        <>
          <span>Saved in this browser only</span>
          <span>Drop newer files to update</span>
          {!list.priced && <span>Prices unavailable, retrying</span>}
        </>
      }
    >
      {inputs}
      {notice}
      {!loot.characters[hash] && (
        <NameForm
          key={hash}
          className="loot-notice"
          label="Loot Logger does not save character names. Who is this?"
          save={(name) => void saveName(hash, name)}
        />
      )}
      <nav className="osrs-tabs-list tab-row" aria-label="Loot categories">
        {[undefined, ...tabs].map((key) => (
          <Link
            key={key ?? "all"}
            className={tabClass}
            to="/loot"
            search={{ ...kept, tab: key }}
            aria-current={tab === key ? "page" : undefined}
            data-active={tab === key || undefined}
            onClick={() => setQuery("")}
          >
            {key ? lootTabs[key].label : "All"}
          </Link>
        ))}
      </nav>
      <Panes
        label="Loot sources"
        list={
          <div className="osrs-list" key={tab ?? "all"}>
            {options.map((option) => (
              <Link
                key={option.value}
                className="osrs-list-item"
                to="/loot"
                search={{ ...kept, source: option.value || undefined }}
                aria-current={option.value === selected ? "page" : undefined}
                data-selected={option.value === selected || undefined}
                onClick={() => setQuery("")}
              >
                {option.label}
              </Link>
            ))}
          </div>
        }
        picker={
          <OptionSelect
            className="pane-picker"
            label="Loot source"
            options={options}
            value={selected}
            onChange={select}
          />
        }
      >
        <PaneHeading
          title={
            entry?.name ??
            (tab ? lootTabs[tab].label : "All loot") +
              (combined ? " - All items" : "")
          }
          stats={stats}
          tools={
            <div className="pane-tools">
              <PageSearch
                label={overview ? "Search sources and items" : "Search items"}
                value={query}
                onChange={setQuery}
              />
              <div className="sort-row">
                <span>Sort:</span>
                {overview ? (
                  <OptionSelect
                    label="Sort sources by"
                    options={[...lootSorts]}
                    value={sort}
                    onChange={(sort) => change({ sort })}
                  />
                ) : (
                  <OptionSelect
                    label="Sort items by"
                    options={[...itemSorts]}
                    value={itemSort}
                    onChange={(items) => change({ items })}
                  />
                )}
              </div>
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
              change({ value: by === "alch" ? undefined : "alch" })
            }
          >
            {by === "alch" ? "High alch" : "GE value"}: <b>{fmt(value)} GP</b>
            <ArrowLeftRight aria-hidden />
          </button>
        </PaneHeading>
        {!overview ? (
          <LootView
            key={JSON.stringify([character, tab, selected])}
            items={items}
            entry={entry}
            count={count}
            character={loot.characters[hash] ?? ""}
            find={find}
            by={by}
            searching={!!term}
          />
        ) : shownEntries.length ? (
          <ScrollArea className="pane-scroll" key={tab ?? "all"}>
            <SourceTable
              entries={shownEntries}
              by={by}
              count={count}
              search={kept}
              open={() => setQuery("")}
            />
          </ScrollArea>
        ) : (
          <div className="empty">No matching sources</div>
        )}
      </Panes>
    </Shell>
  );
}
