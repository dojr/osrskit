/** What can be said about an item that a player still carries, for the survey. */
import type { ItemBook } from "../../shared/item-facts.ts";
import type { ItemPlan } from "./answers.ts";
import { easyToReplace, ghostStorage, worthCarrying } from "./storage-rules.ts";
import { isSpare, stacksIn, type Storages } from "./storages.ts";

export type Hint = {
  /** What to do with it, if that follows from what is known. */
  plan?: ItemPlan;
  why: string;
};

/**
 * What an item is good for, by its name. Only those that are clear for any
 * account. A few seeds are not for planting.
 */
const uses: { name: RegExp; except?: RegExp; hint: Hint }[] = [
  {
    name: / (seed|spore|sapling)$/i,
    except: /crystal|yommi/i,
    hint: { plan: "use", why: "it can be planted" },
  },
  {
    name: /^Grimy /,
    hint: { plan: "use", why: "it can be made into potions" },
  },
  {
    name: /^Raw /,
    hint: { plan: "use", why: "it can be cooked" },
  },
  {
    name: /^(?:(?:big|baby\w*|wyvern|dragon|superior dragon|drake|hydra|wyrm|lava dragon|frost dragon|ourg|dagannoth) bones|ensouled .+ head)$/i,
    hint: { plan: "use", why: "it gives Prayer experience" },
  },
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
  return uses.find(
    ({ name, except }) => name.test(item.name) && !except?.test(item.name),
  )?.hint;
}
