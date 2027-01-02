import type { Item, Snapshot } from "../storage/data";
import { faceValue } from "../storage/log-sort.ts";
import { stashUnits, withinReach } from "../storage/owned-elsewhere.ts";
import { tax } from "./ge-tax.ts";

/** Where some of an item is. */
type Pile = { category: string; storage: string; quantity: number; gp: number };
/** An item with everywhere it is kept, fullest first. */
export type Stack = {
  key: string;
  name: string;
  /** For its icon. */
  id: string;
  /** Set for potions, which are counted in doses. */
  doses: boolean;
  quantity: number;
  gp: number;
  /** What one is worth. Doses have none, as it depends on the vial they are in. */
  price?: number;
  alch?: number;
  piles: Pile[];
};

// Jewellery has its charges written the same way, but is not a drink.
const drink =
  /potion|brew|mix$|antidote|antipoison|anti-venom|antifire|restore|^super |serum|balm|^guthix (rest|balance)|remedy|energy|essence|dressing|overload/i;
/** A potion's name without its dose, which is 0 for anything else. */
export function potionDose(name: string): [name: string, dose: number] {
  const [, base = "", dose] = /^(.+?) ?\(([1-4])\)$/.exec(name) ?? [];
  return drink.test(base) ? [base, Number(dose)] : [name, 0];
}

const sum = <T>(list: T[], of: (entry: T) => number) =>
  list.reduce((total, entry) => total + of(entry), 0);

/** Adds up each item across storages, and a potion's doses. */
export function stackUp(rows: Item[]): Stack[] {
  // Notes have an ID of their own, and some items are only known by name.
  const ids = new Map(
    rows
      .filter(({ item_id, noted }) => item_id && noted !== "True")
      .map(({ item_name, item_id }) => [item_name, item_id]),
  );
  const found = new Map<string, { name: string; items: Item[] }>();
  for (const item of rows) {
    const [name, dose] = potionDose(item.item_name);
    const own = item.noted === "True" ? "" : item.item_id;
    const key = dose ? name : own || (ids.get(name) ?? name);
    const entry = found.get(key) ?? { name, items: [] };
    entry.items.push(item);
    found.set(key, entry);
  }
  return [...found].map(([key, { name, items }]) => {
    const doseOf = (item: Item) => potionDose(item.item_name)[1];
    const piles = new Map<string, Pile>();
    for (const item of items) {
      const { category, storage, quantity, price = 0 } = item;
      const at = category + "/" + storage;
      const pile = piles.get(at) ?? { category, storage, quantity: 0, gp: 0 };
      pile.quantity += quantity * (doseOf(item) || 1);
      pile.gp += quantity * price;
      piles.set(at, pile);
    }
    // Shown as its fullest dose, like Potion Storage does.
    const fullest = items.reduce((a, b) => (doseOf(b) > doseOf(a) ? b : a));
    const kept = items.find(({ potion }) => potion)?.potion;
    const doses = doseOf(fullest) > 0;
    return {
      key,
      name,
      id: String(kept?.id ?? (fullest.item_id || (fullest.iconId ?? ""))),
      doses,
      price: doses ? undefined : items.find(({ price }) => price)?.price,
      alch: doses ? undefined : items.find(({ alch }) => alch)?.alch,
      quantity: sum([...piles.values()], (pile) => pile.quantity),
      gp: sum([...piles.values()], (pile) => pile.gp),
      piles: [...piles.values()].sort((a, b) => b.quantity - a.quantity),
    };
  });
}

type Stored = Pick<Snapshot, "rows" | "storages">;
const isBanked = ({ storages }: Stored) =>
  storages.some(({ name }) => name === "Bank");
/** What can be used, apart from what is on show or stored as a costume. */
const usable = (stored: Stored) =>
  withinReach(stored).filter(({ category }) => category !== "poh");

// These hold some of an item so that it is at hand where it is needed, and
// moving that to the bank would undo it.
const atHand = new Set([
  "Equipment",
  // Loaded to be used from there.
  "Bolt Pouch",
  "Bottomless Compost Bucket",
  "Bow String Spool",
  "Chugging Barrel",
  "Dizana's Quiver",
  "Essence Pouches",
  "Flamtaer Bag",
  "Forestry Kit",
  "Gnomish Firelighter",
  "Huntsman's Kit",
  "Master Scroll Book",
  "Rune Pouch",
  "Tackle Box",
  // Handed in for the activity there.
  "Annette (Drift Nets)",
  "Blast Furnace",
  "Canoe Axe Storage",
  "Compost Bins",
  "Drew (Sandstorm Grinder)",
  "Elnock Inquisitor",
  "Eyatlalli",
  "Log Storage",
  "Nulodion (Dwarf Cannon)",
  "Pickaxe Statue (ToA)",
  "Tool Leprechaun",
  "Vyre Well",
]);

/** What is not with the rest of it. */
export type Split = Stack & { away: number };
/**
 * Items kept in several places, with the most valuable to bring together first.
 * Money, death storage, STASH units, Grand Exchange offers and the house are left
 * out, as `usable` does, and so is what is with the player or where it is used.
 */
export function splitUp(stored: Stored): Split[] {
  // Ultimate Ironmen have no bank, so their inventory is a storage like others.
  const banked = isBanked(stored);
  const rows = usable(stored).filter(
    ({ storage, item_id }) =>
      !faceValue(item_id) &&
      !atHand.has(storage) &&
      !(banked && storage === "Inventory"),
  );
  return stackUp(rows)
    .filter(({ piles }) => piles.length > 1)
    .map((stack) => ({ ...stack, away: stack.gp - stack.piles[0].gp }))
    .sort(
      (a, b) =>
        b.away - a.away ||
        b.piles.length - a.piles.length ||
        a.name.localeCompare(b.name, "en"),
    );
}

export type Alch = Stack & { price: number; alch: number; profit: number };
/**
 * Items that bring in more from High Level Alchemy than from the Grand Exchange,
 * by what the whole stack would make. A cast costs a nature rune, and its fire
 * runes are taken to come from a staff. Items without both prices are left out,
 * which untradeable ones never have.
 */
export function betterAlched(stored: Stored, nature?: number): Alch[] {
  if (!nature) return [];
  // Worn items are in use.
  const rows = usable(stored).filter(
    ({ storage, item_id }) => storage !== "Equipment" && !faceValue(item_id),
  );
  return stackUp(rows)
    .flatMap((stack) => {
      const { id, price, alch } = stack;
      if (!price || !alch) return [];
      const profit = alch - nature - (price - tax(Number(id), price));
      return profit > 0 ? [{ ...stack, price, alch, profit }] : [];
    })
    .sort((a, b) => b.profit * b.quantity - a.profit * a.quantity);
}

const costumes =
  /^POH (Armour Case|Cape Rack|Fancy Dress Box|Magic Wardrobe|Toy Box|Treasure Chest)/;
const checked = "Check or empty it once.";
const shop = "Open its reward shop.";
// How the plugin records what it cannot read on its own, from its README:
// https://github.com/dojr/osrskit-plugin
const howTo: Record<string, string> = {
  "Coal Bag": checked,
  "Gem Bag": checked,
  "Gem Pouch": checked,
  "Gem Satchel": checked,
  "Gem Tote": checked,
  "Gem Sack": checked,
  "Log Basket": checked,
  "Fish Barrel": checked,
  "Flamtaer Bag": checked,
  "Shade Coffin": checked,
  "Heavy Bonesack": checked,
  "Death's Coffer": "Open the coffer or Death's Office.",
  "House Tip Jar": "Use it in your own house.",
  "Potion Storage": "Open your bank.",
  "Motherlode Mine Sack": "Go inside the Motherlode Mine.",
  "Canoe Axe Storage": "Store an axe at a canoe station, or take it back.",
  "Compost Bins": "Walk up to your compost bins.",
  "Drew (Sandstorm Grinder)": "Ask Drew how much he has for you.",
  Eyatlalli: "Log in again, as the game says so then.",
  Nest: "Put an item in, or take one out.",
  "Nulodion (Dwarf Cannon)": "Get a decayed cannon back from Nulodion.",
  "Mage Training Arena": "Go to its lobby, or open its reward shop.",
  "POH Cape Hanger": "Go to your own house.",
  "POH Menagerie": "Go to your own house.",
};
export const costumeHowTo =
  "Open any costume furniture in your own house, which records all of it.";
const howToSee = (category: string, name: string) =>
  howTo[name] ??
  (costumes.test(name)
    ? costumeHowTo
    : category === "minigames"
      ? shop
      : category === "poh"
        ? "Open it in your own house."
        : "Open it in game.");

/** A storage to have a look at. The name is only a place if it is listed. */
export type Visit = {
  category: string;
  name: string;
  /** What to do for the plugin to see it, if it never has. */
  how?: string;
  updated?: string;
  imported?: boolean;
};
/** How many storages to suggest going back to, if not seen for a week. */
const revisits = 10;

/** Storages the plugin has never seen inside, and those it saw longest ago. */
export function unseen({ rows, storages }: Stored, now: number) {
  const recent = new Date(now - 7 * 24 * 60 * 60_000).toISOString();
  const filled = new Set(rows.map(({ storage }) => storage));
  // The plugin lists every storage, seen or not. Other exports, such as a CSV or
  // a single shared location, only have what is not empty.
  const complete = storages.some(({ name }) => !filled.has(name));
  // Only worth a visit after dying, which the player would know about.
  const places = storages.filter(({ category }) => category !== "death");
  const never: Visit[] = places
    .filter(({ observed }) => !observed)
    .map(({ category, name }) => ({
      category,
      name,
      how: howToSee(category, name),
    }));
  // Units are only in the export once they have been seen.
  const seen = new Set(storages.map(({ name }) => name));
  const units = [...stashUnits.keys()].filter((name) => !seen.has(name)).length;
  if (complete && units)
    never.push({
      category: "stash",
      name: `${units} of ${stashUnits.size} units`,
      how: "Open the STASH chart in your house, or the noticeboard in Watson's.",
    });
  const old = places
    .flatMap(({ category, name, observed, updated, imported }) =>
      // The chart updates all units at once.
      category !== "stash" &&
      observed &&
      updated &&
      // "YYYY-MM-DD HH:MM UTC" sorts as text.
      updated < recent.replace("T", " ")
        ? [{ category, name, updated, imported }]
        : [],
    )
    .sort((a, b) => a.updated.localeCompare(b.updated, "en"))
    .slice(0, revisits);
  return { complete, never, old };
}

/** Something taken on every trip. Kept by name, as its doses and notes differ in ID. */
export type Supply = { name: string; id: string; perTrip: number };

const kinds = [
  { kind: "Potions", perTrip: 16, is: ({ doses }: Stack) => doses },
  {
    kind: "Runes",
    perTrip: 200,
    is: ({ name }: Stack) => / rune$/i.test(name),
  },
  {
    kind: "Food",
    perTrip: 10,
    is: ({ name }: Stack) =>
      /^(shrimps|trout|salmon|tuna|jug of wine|(cooked )?karambwan|lobster|bass|swordfish|monkfish|shark|sea turtle|manta ray|dark crab|anglerfish|cooked moonlight antelope|cooked sunlight antelope|purple sweets|.* (pizza|pie|potato|cake))$/i.test(
        name,
      ) && !/^(uncooked|unfinished|raw) /i.test(name),
  },
  {
    kind: "Ammunition",
    perTrip: 200,
    is: ({ name }: Stack) =>
      /( arrow| dart| javelin| bolts( \([^u].*)?|cannonball|chinchompa)$/i.test(
        name,
      ),
  },
];
/** What a stack is taken for, and how many of it to start from. */
export function supplyKind(stack: Stack) {
  const { kind, perTrip } = kinds.find(({ is }) => is(stack)) ?? {
    kind: "Other",
    perTrip: 1,
  };
  return { kind, perTrip };
}
export const supplyKinds = [...kinds.map(({ kind }) => kind), "Other"];

/** Everything that could be taken on a trip, by name. */
export const suppliesIn = (stored: Stored) =>
  stackUp(usable(stored)).sort((a, b) => a.name.localeCompare(b.name, "en"));

/**
 * How many whole trips each supply lasts, and all of them together. Those without
 * an amount are not counted.
 */
export function runway(supplies: Supply[], stacks: Stack[]) {
  const byName = new Map(stacks.map((stack) => [stack.name, stack]));
  const lines = supplies.map((supply) => {
    const stack = byName.get(supply.name);
    const trips =
      supply.perTrip > 0
        ? Math.floor((stack?.quantity ?? 0) / supply.perTrip)
        : undefined;
    return { supply, stack, trips };
  });
  // The sort is stable, so the one added first wins a tie.
  const [first] = lines
    .flatMap((line) =>
      line.trips === undefined ? [] : [{ ...line, trips: line.trips }],
    )
    .sort((a, b) => a.trips - b.trips);
  return { lines, first };
}
