import { memo, useState, type ComponentType } from "react";
import {
  Backpack,
  Coins,
  Skull,
  Star,
  House,
  Sailboat,
  Globe,
  Landmark,
  Trophy,
  Box,
  Package,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { ItemSlot } from "@/components/ui/item-slot";
import { itemData, itemKey } from "./favourites";
import { deathsCoffer } from "./log-sort";
import type { MissingPiece } from "./house-sets";
import type { Item, Snapshot } from "./data";

type Category = [string, LucideIcon];
const categories: Record<string, Category> = {
  favourites: ["Favourites", Star],
  bank: ["Bank", Landmark],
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

/**
 * Combines stacks of the same item, listing where each part is as the location.
 * Death's Coffer stays separate, as its coins cannot be withdrawn.
 */
export function combineItems(rows: Item[]) {
  const stacks = new Map<string, Item[]>();
  for (const item of rows) {
    const key =
      (item.storage === deathsCoffer ? "coffer/" : "item/") + itemKey(item);
    stacks.set(key, [...(stacks.get(key) ?? []), item]);
  }
  return [...stacks.values()].map((stack): Item => {
    if (stack.length === 1) return stack[0];
    const parts = stack.toSorted((a, b) => b.quantity - a.quantity);
    return {
      ...parts[0],
      quantity: parts.reduce((total, { quantity }) => total + quantity, 0),
      storage: parts
        .map(({ storage, quantity }) => storage + " (" + fmt(quantity) + ")")
        .join(", "),
      // Ranked by its latest change. "YYYY-MM-DD HH:MM UTC" sorts as text.
      updated:
        parts
          .map(({ updated }) => updated)
          .sort()
          .at(-1) ?? "",
      parts,
    };
  });
}

/**
 * The inspected item as it is now, since the export may have changed since it
 * was picked. Nothing if it is no longer listed.
 */
export function currentItem(
  picked: Item | MissingPiece | undefined,
  listed: (Item | MissingPiece)[],
) {
  if (!picked || listed.includes(picked)) return picked;
  return listed.find((item) => {
    if (itemKey(item) !== itemKey(picked)) return false;
    if ("id" in item || "id" in picked) return "id" in item && "id" in picked;
    // Combined stacks name every location, with quantities that change.
    return item.parts
      ? picked.parts !== undefined
      : item.storage === picked.storage;
  });
}

export function Sprite({
  id,
  fallback: Fallback = Package,
}: {
  id?: string;
  fallback?: ComponentType;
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
// Keep the icon grid stable while inspecting different entries.
export const ItemGrid = memo(function ItemGrid({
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
        const locked = !missing && item.storage === deathsCoffer;
        const label = missing
          ? item.name +
            " · " +
            (item.unread ? "Not synced yet" : (item.owned ?? "Missing"))
          : item.item_name +
            " × " +
            fmt(n) +
            " · " +
            item.storage +
            (locked ? " (not withdrawable)" : "");
        return (
          <button
            key={i}
            className={
              missing
                ? item.unread
                  ? "log-unread"
                  : item.owned
                    ? "log-missing log-owned"
                    : "log-missing"
                : locked
                  ? "log-locked"
                  : undefined
            }
            aria-label={label}
            title={label}
            {...itemData(item)}
            onMouseEnter={() => inspect(item)}
            onFocus={() => inspect(item)}
            onClick={() => inspect(item)}
          >
            <ItemSlot quantity={n}>
              <Sprite
                id={id}
                fallback={missing ? undefined : categoryInfo(item.category)[1]}
              />
            </ItemSlot>
          </button>
        );
      })}
    </div>
  );
});

/** Potion Storage's own list, with two potions to a row. */
export const PotionList = memo(function PotionList({
  items,
  inspect,
}: {
  items: Item[];
  inspect: (item: Item) => void;
}) {
  return (
    <div className="potion-list">
      {items.map((item) => {
        // The game leaves a space before the dose, unlike the item's name.
        const name = (item.potion?.name ?? item.item_name).replace(
          /\s*(\(\d\))$/,
          " $1",
        );
        // Unfinished potions and weapon poisons are not counted in doses.
        const doses = Number(/\((\d)\)$/.exec(name)?.[1]);
        return (
          <button
            key={item.item_id}
            {...itemData(item)}
            data-item-name={name}
            onMouseEnter={() => inspect(item)}
            onFocus={() => inspect(item)}
            onClick={() => inspect(item)}
          >
            <span className="potion-icon">
              <Sprite id={String(item.potion?.id ?? item.item_id)} />
            </span>
            <span>
              {name}
              <span className="potion-count">
                <span>
                  {doses ? "Doses" : "Quantity"}: {fmt(item.quantity)}
                </span>
                {doses > 1 && (
                  <span title={"Full " + doses + "-dose potions"}>
                    Potions: {fmt(Math.floor(item.quantity / doses))}
                  </span>
                )}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
});

export function DeathWarnings({
  values,
  prices,
}: Pick<Snapshot, "values" | "prices">) {
  const locations = Object.entries(values);
  if (!locations.length) return null;
  return (
    <div className="alerts">
      {locations.map(([name, { gp, unpriced }]) => {
        const bank = name.startsWith("Deathbank");

        const estimate = !prices
          ? "Loading..."
          : gp
            ? compact.format(gp) + (unpriced.length ? "+" : "") + " GP"
            : "GP unknown";
        const label = name.replace(/^Active /, "");
        const risk = bank
          ? "Unsafe death wipes items"
          : "Retrieve before expiry";
        const detail = !prices
          ? "Loading value"
          : gp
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
              prices && unpriced.length
                ? "Unpriced: " + unpriced.join(", ")
                : "",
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
