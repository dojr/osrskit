import type { Snapshot } from "../storage/data";
import { incompletePieces } from "../storage/house-sets.ts";

/**
 * Everything someone has, wherever it is kept, to paste in the Best Setup
 * calculator of https://gearscape.net. It is written as the RuneLite plugin Bank
 * Memory copies a bank, which is what GearScape expects unless told otherwise.
 * GearScape picks out the gear and boosts itself.
 */
export function gearscapeText({
  rows,
  storages,
}: Pick<Snapshot, "rows" | "storages">) {
  // Only Ultimate Ironmen have no bank. They cannot take a piece out of the
  // costume room until its whole set is in there.
  const banked = storages.some(({ name }) => name === "Bank");
  const stuck = banked ? undefined : incompletePieces(rows);
  const items = new Map<string, { name: string; quantity: number }>();
  for (const row of rows) {
    const { item_id, item_name, quantity, potion, copy } = row;
    // Potion Storage counts doses, but GearScape lists full potions.
    const id = potion ? String(potion.id) : item_id;
    // Points and other counters are not items.
    if (!id || copy || stuck?.has(row)) continue;
    const item = items.get(id);
    if (item) item.quantity += quantity;
    else items.set(id, { name: potion?.name ?? item_name, quantity });
  }
  return [
    "Item id\tItem name\tItem quantity",
    ...[...items].map(([id, { name, quantity }]) =>
      [id, name, quantity].join("\t"),
    ),
  ].join("\n");
}
