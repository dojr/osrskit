/** What can be said about an item that a player still carries, for the survey. */
import type { ItemBook } from "@osrskit/game-data/item-facts";
import type { ItemPlan } from "./answers.ts";
import { easyToReplace, ghostStorage, worthCarrying } from "./storage-rules.ts";
import { isSpare, stacksIn, type Storages } from "./storages.ts";
import { purposeOf } from "./uses.ts";

export type Hint = {
  /** What to do with it, if that follows from what is known. */
  plan?: ItemPlan;
  why: string;
};

/** What to carry an item for, by its name, if that is clear for any account. */
const reasons: { name: RegExp; hint: Hint }[] = [
  {
    name: /^(?:prayer|prayer regeneration|(?:divine )?(?:super combat|ranging|magic)|super restore|sanfew serum|saradomin brew|extended stamina|stamina|antidote\+\+|anti-venom\+)(?: potion)? ?\(\d\)$/i,
    hint: { plan: "keep", why: "it helps on trips" },
  },
  {
    name: /^(?:air|water|earth|fire|mind|body|cosmic|chaos|nature|law|death|blood|soul|astral|wrath|aether|sunfire) rune$/i,
    hint: { plan: "keep", why: "spells need it" },
  },
  { name: /^Blighted /, hint: { why: "it only works in the Wilderness" } },
];

/** What to suggest for an item, or nothing if only the player can say. */
export function hintFor(
  id: number,
  storages: Storages,
  items: ItemBook,
): Hint | undefined {
  const item = items.get(id);
  if (!item) return;
  const again = easyToReplace.get(item.id);
  if (again) return { plan: "discard", why: again };
  if (!worthCarrying.has(item.id) && isSpare(item.id, storages, items))
    return { plan: "discard", why: "the house already has one" };
  const container = Object.entries(ghostStorage).find(([, { items }]) =>
    items.includes(item.name),
  );
  if (container && stacksIn(storages, container[0]).length)
    return { plan: "keep", why: "there are things in it" };
  const purpose = purposeOf(item.id, items);
  return purpose
    ? { plan: "use", why: purpose }
    : reasons.find(({ name }) => name.test(item.name))?.hint;
}
