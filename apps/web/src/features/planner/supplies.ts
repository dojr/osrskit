/**
 * Picks the potions for a trip and works out how long the prayer in them lasts.
 * It is a start for the player to change, as how much anyone needs differs.
 *
 * From the OSRS Wiki by its contributors, under CC BY-NC-SA 3.0:
 * https://oldschool.runescape.wiki/w/Prayer
 * https://oldschool.runescape.wiki/w/Prayer_potion
 * https://oldschool.runescape.wiki/w/Super_restore
 * https://oldschool.runescape.wiki/w/Prayer_regeneration_potion
 * https://oldschool.runescape.wiki/w/Chugging_barrel
 * https://oldschool.runescape.wiki/w/Bluefin
 */
import type { ItemBook } from "@osrskit/game-data/item-facts";
import type { Stack, Storages } from "./storages.ts";

export const styles = ["melee", "ranged", "magic"] as const;
export type Style = (typeof styles)[number];

/** These are not used up, so one is enough for any number of trips. */
export const hearts = ["Saturated heart", "Imbued heart"];
/** What raises the levels of a style, the best first. */
export const boosts: Record<Style, string[]> = {
  melee: ["Divine super combat potion(4)", "Super combat potion(4)"],
  ranged: ["Divine ranging potion(4)", "Ranging potion(4)"],
  magic: [...hearts, "Divine magic potion(4)", "Magic potion(4)"],
};
export const regeneration = "Prayer regeneration potion(4)";
/** Not blighted ones, as those only work in the Wilderness. */
export const prayerPotions = ["Prayer potion(4)", "Super restore(4)"];

/** What the model should know about supplies, whatever the grind is. */
export const supplyAdvice = [
  "Take a boost for every style that is used: a super combat potion for melee, a ranging potion for ranged, and a heart or magic potion for magic.",
  "One prayer regeneration potion restores 264 prayer points over 32 minutes, more than two prayer potions, so take one before anything else for prayer. It is too slow to do without prayer potions, and a second only helps on trips over 32 minutes.",
  "Prayer bonus from gear makes every point last longer: at +30 it lasts twice as long.",
  "A chugging barrel only works at a bank, so it does not count as supplies. Use it right before leaving.",
  "Bluefin heals 22 and also restores 5 prayer points.",
];

/**
 * Potions for the empty slots of a trip. Whatever they leave is for food.
 * Potions that no storage has are left out, and noted ones count.
 */
export function suggestPotions({
  slots,
  styles,
  prayerShare,
  setup,
  storages,
  items,
}: {
  slots: number;
  styles: Style[];
  /** How much of what the other potions leave is for prayer, up to 1. */
  prayerShare: number;
  /** What is brought anyway, which can have a boost in it. */
  setup: Stack[];
  storages: Storages;
  items: ItemBook;
}): Stack[] {
  const picked: Stack[] = [];
  let left = slots;
  const has = (name: string) =>
    [...storages.places.values()]
      .flatMap(({ stacks }) => stacks)
      .filter(({ id }) => items.get(id)?.name === name)
      .reduce((sum, { quantity }) => sum + quantity, 0);
  function take(name: string, wanted: number) {
    const quantity = Math.min(wanted, left, has(name));
    if (quantity <= 0) return 0;
    picked.push({ id: items.find(name)!.id, quantity });
    left -= quantity;
    return quantity;
  }
  for (const style of styles) {
    const best = boosts[style].find((name) => has(name));
    const brought = setup.some(({ id }) =>
      boosts[style].includes(items.get(id)?.name ?? ""),
    );
    if (best && !brought) take(best, 1);
  }
  take(regeneration, 1);
  let prayer = Math.round(left * prayerShare);
  for (const name of prayerPotions) prayer -= take(name, prayer);
  return picked;
}

/** Minutes to the bank for new supplies and back. A guess that players change. */
export const usualReset = 5;

/** How fast these drain prayer, next to each other. */
export const drains = {
  /** Protection from one style. */
  protection: 12,
  /** The best one for damage: Piety, Rigour or Augury. */
  damage: 24,
};

/**
 * Minutes until prayer runs out, without anything that drops on the way. The
 * points of a regeneration potion only count as far as there is time for them.
 */
export function prayerMinutes({
  level,
  bonus,
  drain,
  potions,
  regenerations,
}: {
  level: number;
  /** Prayer bonus of what is worn. */
  bonus: number;
  /** What the prayers that are on drain together. */
  drain: number;
  /** Prayer potions of 4 doses. A super restore gives a little more. */
  potions: number;
  regenerations: number;
}) {
  const aMinute = (drain * 100) / (60 + 2 * bonus);
  const points = level + potions * 4 * (Math.floor(level / 4) + 7);
  const slow = { points: 264 * regenerations, minutes: 32 * regenerations };
  const during = points / (aMinute - 264 / 32);
  return during > 0 && during <= slow.minutes
    ? during
    : (points + slow.points) / aMinute;
}
