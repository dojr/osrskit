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
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { snapshot, type Item } from "./data.server";
import { Shell } from "./shell";

export const loadSnapshot = createServerFn({ method: "GET" }).handler(() =>
  snapshot(),
);
export function SnapshotError() {
  return (
    <Shell title="Storage snapshot">
      <div className="empty" role="alert">
        Could not load the snapshot. Place a valid DWMS CSV at
        data/dwms-items.csv and reload.
      </div>
    </Shell>
  );
}

type Category = [string, LucideIcon];
const categories: Record<string, Category> = {
  carryable: ["Carryable", Backpack],
  death: ["Death storage", Skull],
  coins: ["Coins & coffers", Coins],
  poh: ["House", House],
  sailing: ["Sailing", Sailboat],
  world: ["World", Globe],
  minigames: ["Minigames", Trophy],
  stash: ["STASH units", Box],
};
export function categoryInfo(key: string): Category {
  return categories[key] ?? [key, Box];
}
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
export const fmt = (n: number) => n.toLocaleString("en-US");

const relative = new Intl.RelativeTimeFormat("en");
/** Time since a DWMS "YYYY-MM-DD HH:MM UTC" stamp, or "" if it is not one. */
export function age(updated: string, now: number) {
  const time = Date.parse(updated.replace(" UTC", "Z").replace(" ", "T"));
  if (Number.isNaN(time)) return "";
  const hours = Math.floor((now - time) / 3_600_000);
  if (hours < 1) return "less than an hour ago";
  if (hours < 48) return relative.format(-hours, "hour");
  const days = Math.floor(hours / 24);
  return days < 60
    ? relative.format(-days, "day")
    : relative.format(-Math.floor(days / 30.44), "month");
}

type Storage = { category: string; name: string; items: Item[] };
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
  return [...groups.values()];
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
            <TriangleAlert aria-hidden />
            {label}
            <b>{estimate}</b>
            {/* In the hover text on wider screens, where the bar is tight. */}
            <span className="min-[761px]:sr-only">{risk}</span>
          </div>
        );
      })}
    </div>
  );
}
