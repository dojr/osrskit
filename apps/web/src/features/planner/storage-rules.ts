/**
 * What an Ultimate Ironman can and cannot do with each storage.
 *
 * From the OSRS Wiki by its contributors, under CC BY-NC-SA 3.0:
 * https://oldschool.runescape.wiki/w/Ultimate_Ironman_Guide/Item_Management
 * https://oldschool.runescape.wiki/w/Item_Retrieval_Service
 * https://oldschool.runescape.wiki/w/Looting_bag
 * https://oldschool.runescape.wiki/w/Cargo_hold
 * https://oldschool.runescape.wiki/w/Moon_equipment
 * https://oldschool.runescape.wiki/w/Barrows_equipment
 * https://oldschool.runescape.wiki/w/Horn_of_Plenty
 * https://oldschool.runescape.wiki/w/Accursed_sceptre
 */
import type { ItemBook, ItemFacts } from "@osrskit/game-data/item-facts";

export const inventorySize = 28;
export const bagSize = 28;
/** The bag itself, closed and open. */
export const lootingBags = [11941, 22586];
/** What a new looting bag costs, in either kind of points. */
export const bagPrices = [
  { points: "LMS points", amount: 1 },
  { points: "Slayer reward points", amount: 10 },
];

/** Minutes of being logged in before a deathpile is gone. */
export const pileMinutes = 60;
/** The longest a trip can be to still leave time to get back to a pile. */
export const pileTripMinutes = 45;

/**
 * Costs in coins to get items back. Quests and the Volcanic Mine, which takes
 * numulite, are left out. Zulrah gives them back in its own order, so nothing
 * can be picked out.
 */
export const deathbankCosts: Record<string, number> = {
  "Alchemical Hydra": 100_000,
  "Grotesque Guardians": 50_000,
  "Hallowed Sepulchre": 25_000,
  Hespori: 25_000,
  "The Mimic": 90_000,
  Nex: 100_000,
  "The Nightmare": 60_000,
  "Phosani's Nightmare": 60_000,
  "Theatre of Blood": 100_000,
  Vorkath: 100_000,
  Zulrah: 0,
};
export const givesBackAllAtOnce = "Zulrah";
/** The cheapest one that gives back what is picked and needs no quest. */
export const easiestDeathbank = {
  name: "Hespori",
  needs: { levels: { Farming: 65 } },
};

export type GhostStorage = "yes" | "no" | "unknown";
/**
 * Whether a new one still has what the lost one had in it. It has to be lost to
 * a pile or deathbank that runs out, with "Always empty on death" turned off.
 * Destroying it deletes what is in it. By the name of the container.
 */
export const ghostStorage: Record<
  string,
  { items: string[]; works: GhostStorage }
> = {
  "Rune Pouch": { items: ["Rune pouch", "Divine rune pouch"], works: "yes" },
  "Seed Box": { items: ["Seed box", "Open seed box"], works: "yes" },
  "Herb Sack": {
    items: [
      "Herb sack",
      "Open herb sack",
      "Silklined herb sack",
      "Open silklined herb sack",
    ],
    works: "yes",
  },
  "Bolt Pouch": { items: ["Bolt pouch"], works: "yes" },
  "Flamtaer Bag": { items: ["Flamtaer bag"], works: "yes" },
  "Tackle Box": { items: ["Tackle box"], works: "yes" },
  "Huntsman's Kit": { items: ["Huntsman's kit"], works: "yes" },
  "Master Scroll Book": {
    items: ["Master scroll book", "Master scroll book (empty)"],
    works: "yes",
  },
  "Forestry Kit": {
    items: ["Forestry kit", "Forestry basket", "Open forestry basket"],
    works: "yes",
  },
  "Chugging Barrel": { items: ["Chugging barrel"], works: "yes" },
  "Bow String Spool": { items: ["Bow string spool"], works: "yes" },
  "Plank Sack": { items: ["Plank sack"], works: "no" },
  "Essence Pouches": {
    items: [
      "Small pouch",
      "Medium pouch",
      "Large pouch",
      "Giant pouch",
      "Colossal pouch",
    ],
    works: "no",
  },
  "Shade Coffin": {
    items: [
      "Broken coffin",
      "Bronze coffin",
      "Steel coffin",
      "Black coffin",
      "Silver coffin",
      "Gold coffin",
    ],
    works: "no",
  },
  "Coal Bag": { items: ["Coal bag", "Open coal bag"], works: "unknown" },
  "Gem Bag": { items: ["Gem bag", "Open gem bag"], works: "unknown" },
  "Fish Barrel": {
    items: [
      "Fish barrel",
      "Open fish barrel",
      "Fish sack barrel",
      "Open fish sack barrel",
    ],
    works: "unknown",
  },
};

/** What fits in containers that are carried, by the name of the container. */
export const capacity: Record<
  string,
  {
    takes: (item: ItemFacts) => boolean;
    /** How many kinds, and how many of each, with the item that holds them. */
    kinds: (container: string) => number;
    each: (container: string) => number;
  }
> = {
  "Rune Pouch": {
    takes: ({ name, stackable, tradeable }) =>
      stackable && tradeable && /^\w+ rune$/i.test(name),
    kinds: (container) => (/^Divine/.test(container) ? 4 : 3),
    each: () => 16_000,
  },
  "Seed Box": {
    takes: ({ name, stackable }) =>
      stackable && / (seed|spore|frag)$/i.test(name) && !/^Yommi/.test(name),
    kinds: () => 6,
    each: () => 2_147_483_647,
  },
  "Herb Sack": {
    takes: ({ name, noted }) => !noted && /^Grimy /.test(name),
    kinds: () => Infinity,
    each: (container) => (/silklined/i.test(container) ? 100 : 30),
  },
};

/** What a shop always has, for things that are used up. By ID. */
export const shopStock = new Map([
  [554, "from rune shops, which have up to 5,000 at a time"], // Fire rune
  [564, "from Amlodd in Prifddinas, who has up to 250 at a time"], // Cosmic rune
]);

/** Storages in the world that hold a single tool. */
export const toolStores: Record<
  string,
  { takes: RegExp; holds: string; quest?: string }
> = {
  "Pickaxe Statue (ToA)": {
    takes: /\bpickaxe\b/i,
    holds: "one pickaxe",
    quest: "Beneath Cursed Sands",
  },
  "Canoe Axe Storage": {
    takes:
      /^(bronze|iron|steel|black|mithril|adamant|rune|dragon|infernal|crystal|3rd age|gilded)( felling)? axe\b/i,
    holds: "one axe",
  },
};

/**
 * Where to get a new one of something that costs little or nothing to replace
 * and does not hold anything, by ID.
 */
export const easyToReplace = new Map(
  (
    [
      [[26914, 26990, 26992, 26994], "the Lumbridge Guide has another"], // Amulet of the Eye
      [[22081], "Ava has another"], // Locator orb
      [
        [4083, 4084], // Sled
        "Dunstan makes another for an iron bar, maple or yew logs, rope, swamp tar, a bucket of wax and a cake tin",
      ],
      [[4657], "Rasolo has another"], // Ring of visibility
      [[25818], "Commander Fullore has another at Kourend Castle"], // Book of the Dead
      [[31803], "there is another in the cargo hold of your boat"], // Spyglass
      // Raw trout, salmon, tuna, lobster, bass, swordfish, monkfish and shark
      [
        [335, 331, 359, 377, 363, 371, 7944, 383],
        "it is cheap and easy to get more",
      ],
    ] satisfies [number[], string][]
  ).flatMap(([ids, how]) => ids.map((id) => [id, how] as const)),
);

/**
 * What is of use to carry even if the house has another. The Construction cape
 * teleports home.
 */
export const worthCarrying = new Set([9789, 9790]);

/** Another form of an item, which a looting bag does take. */
export type Form = {
  id: number;
  /** The most it costs in coins, and at an armour stand in the house. */
  coins: number;
  standCoins: number;
  /** What has to be done, after the name of the item. */
  how: string;
  /** The container this empties for good. */
  loses?: string;
  /**
   * What comes out of it, with the least there can be. Storages do not say how
   * much it is, but any amount takes one slot.
   */
  gives?: { id: number; quantity: number };
};
const barrowsRepairs: Partial<Record<string, number>> = {
  weapon: 100_000,
  body: 90_000,
  legs: 80_000,
  head: 60_000,
};
const moonRepair = 1_500_000;
const hornOfPlenty = "Horn of Plenty";
/** Weapons that hold revenant ether, of which 1,000 only turns them on. */
const etherWeapon =
  /^(?:Craw's bow|Webweaver bow|Viggora's chainmace|Ursine chainmace|(?:Thammaron's|Accursed) sceptre(?: \(a\))?)$/;
/**
 * What a worn down, charged or put together item can be made into to be tradeable. At an
 * armour stand every Smithing level takes 0.5% off a repair.
 */
export function tradeableForm(
  item: ItemFacts,
  items: ItemBook,
  smithing = 1,
): Form | undefined {
  if (item.tradeable) return;
  if (item.name === "Chugging barrel") {
    const apart = items.find("Chugging barrel (disassembled)");
    return (
      apart && {
        id: apart.id,
        coins: 0,
        standCoins: 0,
        how: "has to be taken apart",
        loses: "Chugging Barrel",
      }
    );
  }
  const isHorn = item.name === hornOfPlenty;
  if (isHorn || etherWeapon.test(item.name)) {
    const empty = items.find(
      isHorn
        ? `${hornOfPlenty} (empty)`
        : item.name.replace(/(?: \((a)\))?$/, " ($1u)"),
    );
    const charge = items.find(isHorn ? "Gryphon feather" : "Revenant ether");
    if (!empty?.tradeable || !charge) return;
    return {
      id: empty.id,
      coins: 0,
      standCoins: 0,
      how: "has to be uncharged",
      gives: { id: charge.id, quantity: isHorn ? 1 : 1_000 },
    };
  }
  const barrows = /^(.+) (?:100|75|50|25)$/.exec(item.name)?.[1];
  const moon = /^(?:Blood|Blue|Eclipse) Moon (?:helm|chestplate|tassets)$/i;
  const full = barrows ?? (moon.test(item.name) ? item.name : undefined);
  const price = barrows ? barrowsRepairs[item.slot ?? ""] : moonRepair;
  const whole = full && items.find(full);
  if (!whole || !price || !whole.tradeable || whole.slot !== item.slot) return;
  return {
    id: whole.id,
    coins: price,
    standCoins: (price * (200 - smithing)) / 200,
    how: "has to be repaired",
  };
}

/** What fits in a cargo hold, besides the kinds below. Never as notes. */
const cargo = new Set(
  (
    "Sailing cape|Sailing cape(t)|Sailing hood|Captain's log|Spyglass|Current duck|" +
    "Crowbar|Fishbowl helmet|Beer glass|Grog|Cider|Whirlpool surprise|" +
    "Kraken ink stout|Perildance bitter|Trawler's trust|Horizon's lure|" +
    "Fish offcuts|Fine fish offcuts|Camphor crate|Ice cooler|" +
    "Raw giant krill|Giant blue krill|Raw haddock|Golden haddock|" +
    "Raw yellowfin|Orangefin|Raw halibut|Huge halibut|Raw bluefin|Purplefin|" +
    "Raw marlin|Swift marlin|Small fishing net|Big fishing net|Fishing rod|" +
    "Fishing bait|Lobster pot|Harpoon|Karambwan vessel|Raw karambwanji|" +
    "Sandworms|Raw shrimps|Raw anchovies|Raw sardine|Shrimps|Anchovies|" +
    "Sardine|Raw herring|Raw mackerel|Raw cod|Herring|Mackerel|Cod|Raw bass|" +
    "Raw tuna|Raw swordfish|Bass|Tuna|Swordfish|Raw lobster|Raw karambwan|" +
    "Raw anglerfish|Lobster|Cooked karambwan|Anglerfish|Raw monkfish|" +
    "Raw shark|Monkfish|Shark"
  ).split("|"),
);
const cargoKinds = /salvage$|repair kit$|cannonball$|^Crate of |^Fish crate \(/;
export const fitsInCargo = (name: string) =>
  cargo.has(name) || cargoKinds.test(name);

/** What is lost when a boat is summoned or recovered with it in the hold. */
export const lostWithBoat = (name: string) =>
  /salvage$|^Crate of |^Fish crate \((?!empty)|^Raw |^(Giant blue krill|Golden haddock|Orangefin|Huge halibut|Purplefin|Swift marlin|Shrimps|Anchovies|Sardine|Herring|Mackerel|Cod|Bass|Tuna|Swordfish|Lobster|Cooked karambwan|Anglerfish|Monkfish|Shark)$/.test(
    name,
  );
