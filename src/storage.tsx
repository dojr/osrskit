import { compareStashes } from "./stash";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  Backpack,
  Coins,
  Skull,
  House,
  Sailboat,
  Globe,
  Trophy,
  Box,
  Package,
  Layers,
  Shirt,
  type LucideIcon,
} from "lucide-react";
import { ListItemMedia } from "@/components/ui/list";
import { snapshot, type Item } from "./data.server";
import { Shell } from "./shell";

export const loadSnapshot = createServerFn({ method: "GET" }).handler(() =>
  snapshot(),
);
export function SnapshotError() {
  return (
    <Shell title="Storage snapshot" closable={false}>
      <div className="empty" role="alert">
        Could not load the snapshot. Place a valid DWMS CSV at
        data/dwms-items.csv and reload.
      </div>
    </Shell>
  );
}

type Category = [string, LucideIcon, string];
export const categories: Record<string, Category> = {
  carryable: ["Carryable", Backpack, "11941"],
  death: ["Death storage", Skull, "964"],
  coins: ["Coins & coffers", Coins, "995"],
  poh: ["House", House, "8013"],
  sailing: ["Sailing", Sailboat, "4253"],
  world: ["World", Globe, "2574"],
  minigames: ["Minigames", Trophy, "27783"],
  stash: ["STASH units", Box, "8148"],
  all: ["All", Layers, "22711"],
};
export function categoryInfo(key: string): Category {
  return categories[key] ?? [key, Box, ""];
}
const containerIcons: Record<string, string> = {
  Inventory: "12514",
  Equipment: "1119",
  "Looting Bag": "11941",
  "Rune Pouch": "12791",
  "Bolt Pouch": "9433",
  "Seed Box": "13639",
  "Herb Sack": "13226",
  "Bottomless Compost Bucket": "22994",
  "Bow String Spool": "31052",
  "Chugging Barrel": "30000",
  "Forestry Kit": "28136",
  "Huntsman's Kit": "29309",
  "Master Scroll Book": "21389",
  "Tackle Box": "25580",
  "POH Armour Case": "9859",
  "POH Cape Rack": "9843",
  "POH Fancy Dress Box": "9865",
  "POH Magic Wardrobe": "9852",
  "POH Spice Rack": "24479",
  "POH Toy Box": "9849",
};
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
export const fmt = (n: number) => n.toLocaleString("en-US");

export type Storage = { category: string; name: string; items: Item[] };
export function groupItems(rows: Item[]) {
  const groups = new Map<string, Storage>();
  for (const item of rows) {
    const key = item.category + "/" + item.storage;
    if (!groups.has(key))
      groups.set(key, {
        category: item.category,
        name: item.storage,
        items: [],
      });
    groups.get(key)!.items.push(item);
  }
  const order = Object.keys(categories);
  const priority = [
    "Inventory",
    "Equipment",
    "Looting Bag",
    "Rune Pouch",
    "Seed Box",
    "Herb Sack",
  ];
  const rank = (name: string) =>
    priority.includes(name) ? priority.indexOf(name) : priority.length;
  return [...groups.values()].sort(
    (a, b) =>
      order.indexOf(a.category) - order.indexOf(b.category) ||
      (a.category === "stash"
        ? compareStashes(a.name, b.name)
        : rank(a.name) - rank(b.name)),
  );
}
export function Sprite({
  id,
  fallback: Fallback = Package,
}: {
  id?: string;
  fallback?: LucideIcon;
}) {
  const [failed, setFailed] = useState(false);
  if (!id || failed) return <Fallback />;
  return (
    <img
      loading="lazy"
      alt=""
      src={"https://static.runelite.net/cache/item/icon/" + id + ".png"}
      onError={() => setFailed(true)}
    />
  );
}
export function StorageIcon({ storage }: { storage: Storage }) {
  const [, Icon, categoryId] = categoryInfo(storage.category);
  const id = storage.name.startsWith("POH Treasure Chest")
    ? "9862"
    : (containerIcons[storage.name] ?? categoryId);
  return (
    <ListItemMedia>
      <Sprite id={id} fallback={storage.name === "Equipment" ? Shirt : Icon} />
    </ListItemMedia>
  );
}

export function DeathWarnings({
  values,
}: {
  values: Awaited<ReturnType<typeof snapshot>>["values"];
}) {
  const locations = Object.entries(values);
  if (!locations.length) return null;
  return (
    <div className="alerts">
      {locations.map(([name, { gp, unpriced }]) => {
        const bank = name.startsWith("Deathbank");

        const estimate = gp
          ? compact.format(gp) + (unpriced.length ? "+" : "") + " GP"
          : "GP unknown";
        const label = name.replace(/^Active /, "");
        const risk = bank
          ? "Unsafe death wipes items"
          : "Retrieve before expiry";
        const detail = gp
          ? "Estimated value: " + fmt(gp) + " GP"
          : "Value unavailable";
        return (
          <div
            key={name}
            className={bank ? "alert" : "alert pile"}
            title={[
              label,
              detail,
              risk,
              unpriced.length ? "Unpriced: " + unpriced.join(", ") : "",
            ]
              .filter(Boolean)
              .join("\n")}
          >
            {label}
            <b>{estimate}</b>
            <span>{risk}</span>
          </div>
        );
      })}
    </div>
  );
}
