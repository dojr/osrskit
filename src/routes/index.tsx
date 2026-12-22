import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Coins,
  LayoutGrid,
  Rows3,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ItemSlot } from "@/components/ui/item-slot";
import {
  List,
  ListItem,
  ListItemContent,
  ListItemMedia,
  ListItemTitle,
} from "@/components/ui/list";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Item } from "../data.server";
import {
  OptionSelect,
  PageSearch,
  PaneHeading,
  Panes,
  Shell,
  tabClass,
} from "../shell";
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

const amount = (item: Item) =>
  fmt(item.quantity) + (item.category === "coins" ? " GP" : "");

function Contents({
  storage,
  focused,
  list,
  open,
}: {
  storage: Storage;
  focused: boolean;
  list: boolean;
  open: () => void;
}) {
  const { name, items, category } = storage;
  const entries = items.map((item, i) => ({
    item,
    key: item.item_name + "-" + item.item_id + "-" + i,
    label:
      item.item_name +
      " × " +
      amount(item) +
      (item.item_id ? " (#" + item.item_id + ")" : ""),
    icon: (
      <Sprite
        id={item.item_id || item.iconId}
        fallback={categoryInfo(category)[1]}
      />
    ),
  }));
  return (
    <section>
      {!focused && (
        <h2>
          <button className="vault-title" onClick={open}>
            <StorageIcon storage={storage} />
            {name} <b>{fmt(items.length)}</b>
            <ChevronRight />
          </button>
        </h2>
      )}
      {list ? (
        <List className="vault-rows">
          {entries.map(({ item, key, label, icon }) => (
            <ListItem key={key} title={label}>
              <ListItemMedia>{icon}</ListItemMedia>
              <ListItemContent>
                <ListItemTitle>{item.item_name}</ListItemTitle>
              </ListItemContent>
              <b>{amount(item)}</b>
            </ListItem>
          ))}
        </List>
      ) : (
        <ul className="vault-grid">
          {entries.map(({ item, key, label, icon }) => (
            <li key={key} title={label}>
              <ItemSlot quantity={item.quantity}>{icon}</ItemSlot>
              {item.item_name}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Selection = { category: string; location?: string };
const initial: Selection = { category: "carryable" };
const noteForms = [
  { value: "", label: "All forms" },
  { value: "True", label: "Noted" },
  { value: "False", label: "Unnoted" },
];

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
  const term = query.trim().toLowerCase();
  const { category, location } = term ? searchScope : browse;

  function search(next: string) {
    if (next && !term) {
      setSearchScope({ category: "all" });
      setNote("");
    }
    setQuery(next);
  }
  function select(next: Selection) {
    if (term) setSearchScope(next);
    else setBrowse(next);
  }
  function openStorage(next: Selection) {
    setQuery("");
    setNote("");
    setBrowse(next);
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
  const options = [
    { value: "", label: "All locations", count: stacks(locations) },
    ...locations.map((s) => ({
      value: s.name,
      label: s.name,
      count: s.items.length,
    })),
  ];
  const selectLocation = (value: string) =>
    select({ category, location: value || undefined });
  const shown = stacks(visible);
  const title =
    location ??
    (term
      ? "Search results"
      : category === "all"
        ? "All storages"
        : categoryInfo(category)[0]);

  return (
    <Shell
      title="Item Vault - Magitek"
      closable={false}
      search={
        <PageSearch
          label="Search all storages"
          value={query}
          onChange={search}
        />
      }
      bar={
        <DropdownMenu>
          <DropdownMenuTrigger
            className={buttonVariants({ size: "sm" }) + " balance"}
          >
            {fmt(money.reduce((s, r) => s + r.quantity, 0))} GP
            <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {money.map((r, i) => (
              <DropdownMenuItem
                key={i}
                className="balance-row"
                onClick={() =>
                  openStorage({ category: r.category, location: r.storage })
                }
              >
                {r.storage} <b>{fmt(r.quantity)}</b>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      }
      alerts={<DeathWarnings values={values} />}
      source={"DWMS snapshot · " + modified}
    >
      <nav className="osrs-tabs-list tab-row" aria-label="Storage categories">
        {tabs.map((key) => {
          const count = stacks(
            key === "all" ? matches : matches.filter((s) => s.category === key),
          );
          return (
            <button
              key={key}
              className={count ? tabClass : tabClass + " muted"}
              title={fmt(count) + (count === 1 ? " entry" : " entries")}
              aria-pressed={key === category}
              data-active={key === category || undefined}
              onClick={() => select({ category: key })}
            >
              {categoryInfo(key)[0]}
            </button>
          );
        })}
      </nav>
      <Panes
        label="Locations"
        list={
          <List key={category}>
            {options.map(({ value, label, count }, i) => (
              <ListItem
                key={i}
                selected={value === (location ?? "")}
                onClick={() => selectLocation(value)}
              >
                {label} <b>{fmt(count)}</b>
              </ListItem>
            ))}
          </List>
        }
        picker={
          <OptionSelect
            className="pane-picker"
            label="Storage location"
            options={options.map(({ value, label, count }) => ({
              value,
              label: label + " (" + fmt(count) + ")",
            }))}
            value={location ?? ""}
            onChange={selectLocation}
          />
        }
      >
        <PaneHeading title={title} stats={[["Entries", fmt(shown)]]}>
          <div className="vault-tools">
            <OptionSelect
              label="Note status"
              options={noteForms}
              value={note}
              onChange={setNote}
            />
            <Button
              variant="tile"
              size="icon-sm"
              aria-label="Grid view"
              aria-pressed={!list}
              onClick={() => setList(false)}
            >
              <LayoutGrid />
            </Button>
            <Button
              variant="tile"
              size="icon-sm"
              aria-label="List view"
              aria-pressed={list}
              onClick={() => setList(true)}
            >
              <Rows3 />
            </Button>
          </div>
        </PaneHeading>
        {visible.length ? (
          <ScrollArea
            className="pane-scroll"
            key={JSON.stringify([category, location, term, note])}
          >
            {visible.map((s) => (
              <Contents
                key={s.category + s.name}
                storage={s}
                focused={!!location && !term && !note}
                list={list}
                open={() =>
                  openStorage({ category: s.category, location: s.name })
                }
              />
            ))}
          </ScrollArea>
        ) : (
          <div className="empty">
            {term || note ? "No matching items" : "No recorded items here"}
            <Button size="sm" onClick={() => openStorage({ category: "all" })}>
              Show all storages
            </Button>
          </div>
        )}
      </Panes>
    </Shell>
  );
}
