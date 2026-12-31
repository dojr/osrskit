import type { Snapshot } from "../storage/data";
import { formatQuantity } from "../../lib/osrs";
import { deathsCoffer, itemValue } from "../storage/log-sort";

/** What chats such as Discord show with a link. */
export type Preview = {
  title: string;
  description: string;
  /** The most valuable first. `icon` is the ID of the item it shows. */
  items: { icon: number; quantity: number }[];
};

/** Four rows of eight, which stay readable at the size chats show them. */
export const previewItems = 32;

/** How a quantity is written on an icon. A single item has none. */
export const quantityText = (quantity: number) =>
  quantity > 1 ? formatQuantity(quantity).text : "";

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Sums up a shared export, or the only location in it. */
export function summarize(
  { character, rows, prices }: Pick<Snapshot, "character" | "rows" | "prices">,
  place?: string,
): Preview {
  const entries = rows.filter((item) => !item.copy);
  // As on the page, money that cannot be withdrawn is not part of the total.
  const owned = place
    ? entries
    : entries.filter((item) => item.storage !== deathsCoffer);
  const stacks = new Map<
    string,
    { name: string; icon: number; quantity: number; value: number }
  >();
  for (const item of owned) {
    const icon = item.potion?.id ?? Number(item.item_id || item.iconId || 0);
    const name = item.potion?.name ?? item.item_name;
    const key = icon ? String(icon) : name;
    const stack = stacks.get(key) ?? { name, icon, quantity: 0, value: 0 };
    stack.quantity += item.quantity;
    stack.value += itemValue(item, "price");
    stacks.set(key, stack);
  }
  // Ones without a price stay in the order they are stored in.
  const ranked = [...stacks.values()].sort((a, b) => b.value - a.value);
  const total = ranked.reduce((sum, { value }) => sum + value, 0);
  const names = ranked.slice(0, 4).map(({ name }) => name);
  return {
    title: (place ?? "Storage Log") + (character ? " - " + character : ""),
    description:
      entries.length.toLocaleString("en-US") +
      (entries.length === 1 ? " item" : " items") +
      (total && prices?.complete
        ? " worth " + compact.format(total) + " GP"
        : "") +
      (names.length ? ": " + names.join(", ") : "") +
      (ranked.length > names.length ? " and more" : ""),
    items: ranked
      .filter(({ icon }) => icon)
      .slice(0, previewItems)
      .map(({ icon, quantity }) => ({ icon, quantity })),
  };
}
