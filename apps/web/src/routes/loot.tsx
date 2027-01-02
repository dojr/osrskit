import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { z } from "zod";
import { useShallow } from "zustand/react/shallow";
import { optionalAlchParam, optionalNonEmptyParam } from "../shared/schemas";
import { formatLocalMediumDate } from "../shared/time";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { WindowClose } from "@/components/ui/window";
import { CopyPathItem, localPath, pasteHint } from "../shared/copy-path";
import {
  onPhone,
  showPlayer,
  useLinkedFile,
} from "../features/storage/linked-file";
import { NameForm } from "../shared/name-form";
import {
  alphabetical,
  sortItems,
  totalValue,
  type Valuation,
} from "../features/storage/log-sort";
import {
  characterLabel,
  loggerPath,
  LootWelcome,
  splitCharacter,
  trackerPath,
  useFilePickers,
} from "../features/loot/loot-pickers";
import {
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
  dismissStatus,
  downloadLoot,
  ensureLoot,
  forgetLoot,
  openLoot,
  saveName,
  useLoot,
} from "../features/loot/loot-state";
import {
  statsTab,
  statsViews,
  type StatsView,
} from "../features/loot/loot-log";
import { LootStats } from "../features/loot/loot-stats";
import {
  LootView,
  SourceTable,
  ValueToggle,
  type LootSearch,
} from "../features/loot/loot-view";
import { findPlayer } from "../features/storage/players";
import { useItemList } from "../shared/prices";
import {
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shared/shell";
import { fmt } from "../features/storage/storage";
import "../features/storage/storage-log.css";
import "../features/loot/loot.css";
import "../features/loot/loot-stats.css";

const lootTabKeys = Object.keys(lootTabs) as [LootTab, ...LootTab[]];
const statsViewKeys = Object.keys(statsViews) as [StatsView, ...StatsView[]];
const lootSearchSchema = z.object({
  character: optionalNonEmptyParam,
  tab: z
    .enum([...lootTabKeys, statsTab])
    .optional()
    .catch(undefined),
  view: z.enum(statsViewKeys).optional().catch(undefined),
  /** A source's ID, or `allItems`. */
  source: optionalNonEmptyParam,
  sort: optionalNonEmptyParam,
  /** How a source's items are sorted, apart from the list of sources. */
  items: optionalNonEmptyParam,
  value: optionalAlchParam,
});

export const Route = createFileRoute("/loot")({
  validateSearch: lootSearchSchema,
  head: () => ({ meta: [{ title: "Loot | OSRSKit" }] }),
  // Before the page is shown when coming from another one. When the site is
  // opened here, the server cannot know, so the page reads it itself.
  loader: async () => {
    if (!import.meta.env.SSR) await ensureLoot();
  },
  component: LootPage,
});

const allItems = "items";
const itemSorts = [
  { value: "value", label: "Value" },
  { value: "quantity", label: "Quantity" },
  { value: "name", label: "Name" },
] as const;

function LootPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { loot, status } = useLoot(
    useShallow((s) => ({ loot: s.loot, status: s.status })),
  );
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
  const { players, player, opening } = useLinkedFile(
    useShallow((s) => ({
      players: s.players,
      player: s.player,
      opening: s.status,
    })),
  );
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
        <LootWelcome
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
  const { hash, mode } = splitCharacter(character);
  const specialMode = mode !== undefined;
  const tabs = (Object.keys(lootTabs) as LootTab[]).filter((key) =>
    everything.some((entry) => entry.tab === key),
  );
  const tab = tabs.find((key) => key === search.tab);
  const onStats = search.tab === statsTab;
  const tabLinks: [LootSearch["tab"], string][] = [
    [undefined, "All"],
    ...tabs.map((key): [LootTab, string] => [key, lootTabs[key].label]),
    [statsTab, "Stats"],
  ];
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

  const change = (next: LootSearch) =>
    navigate({ search: (current) => ({ ...current, ...next }) });
  const valueToggle = (value: number) => (
    <ValueToggle
      value={value}
      by={by}
      toggle={() => void change({ value: by === "alch" ? undefined : "alch" })}
    />
  );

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
                formatLocalMediumDate(entry.first) +
                  " to " +
                  formatLocalMediumDate(entry.last),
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
    void navigate({ search: { ...kept, source: source || undefined } });
  };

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
                void navigate({
                  search: {
                    ...kept,
                    tab: onStats ? statsTab : undefined,
                    view: onStats ? search.view : undefined,
                    character: key,
                  },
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
        {tabLinks.map(([key, label]) => {
          const current = key === (onStats ? statsTab : tab);
          return (
            <Link
              key={label}
              className={tabClass}
              to="/loot"
              search={{ ...kept, tab: key }}
              aria-current={current ? "page" : undefined}
              data-active={current || undefined}
              onClick={() => setQuery("")}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      {onStats ? (
        <LootStats
          key={"stats/" + character}
          character={character}
          entries={everything}
          find={find}
          by={by}
          toggle={valueToggle}
          specialMode={specialMode}
          name={loot.characters[hash] && label}
          view={search.view ?? "records"}
          search={{ ...kept, tab: statsTab }}
          select={(view) => void change({ view })}
        />
      ) : (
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
            {valueToggle(value)}
          </PaneHeading>
          {!overview ? (
            <LootView
              key={JSON.stringify([character, tab, selected])}
              items={items}
              entry={entry}
              count={count}
              character={loot.characters[hash] ?? ""}
              specialMode={specialMode}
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
      )}
    </Shell>
  );
}
