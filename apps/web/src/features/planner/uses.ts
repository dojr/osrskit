/** Ways to use an item up: how long each takes, and what comes of it. */
import { skills, type ItemBook, type Skill } from "@osrskit/game-data/item-facts";
import { unmet, type AccountFacts, type Needs } from "./account-facts.ts";
import { openPatches } from "./patches.ts";
import data from "./prep-facts.json" with { type: "json" };
import { coins as coinsId, label, type Stack } from "./storages.ts";

type Amount = [item: number, quantity: number];
/** What prep-facts.json has, written by scripts/update-prep-facts.ts. */
export type PrepData = {
  updated: string;
  recipes: [
    makes: number,
    quantity: number,
    /** Null if the wiki does not say. */
    ticks: number | null,
    materials: Amount[],
    needs: [skill: number, level: number, experience: number][],
    at?: string,
  ][];
  /** Seeds, and the saplings of trees. */
  plants: [
    item: number,
    patch: string,
    level: number,
    /** How many go in one patch. */
    each: number,
    minutes: number,
    experience: [planting: number, checking: number, harvesting: number],
    /** What it gives for each life of the plant. */
    crop: number | null,
    /** Of keeping a life at level 1 and 99, out of 256. */
    saves: [low: number, high: number] | null,
  ][];
  offers: [
    item: number,
    how: "bury" | "scatter" | "reanimate",
    /** Prayer, or Magic to reanimate. */
    level: number,
    experience: number,
    runes?: Amount[],
  ][];
  /** Materials that a shop has, and what one costs. */
  shops: [item: number, coins: number][];
  /** Runes, and how many trips to their altar fit in an hour. */
  altars: [rune: number, trips: number][];
  /** The Runecraft level for each rune more that an essence makes. */
  multiples: [rune: number, levels: number[]][];
};
// The file is written as PrepData, but its lists are not read as tuples.
const facts = data as unknown as PrepData;

export type Use = {
  /** Stays the same, so that an answer can say which one was chosen. */
  id: string;
  name: string;
  /** How many of the item it uses up. */
  uses: number;
  makes?: {
    id: number;
    name: string;
    quantity: number;
    /** Whether it is likely more, or else it is what to expect. */
    atLeast?: boolean;
  };
  /** What there is not enough of, and what a shop asks for one if it has it. */
  missing: {
    id: number;
    name: string;
    quantity: number;
    coins?: number;
    /** How long it takes to get, and in which way, if that is known. */
    getting?: { hours: number; how: string };
  }[];
  experience: { skill: Skill; amount: number }[];
  /** What is carried for it all the time, such as pouches. */
  brings?: { id: number; name: string }[];
  /** What is worn for it, which takes no slot. */
  wears?: { id: number; name: string }[];
  /** What else to know to do it this fast. */
  tip?: string;
  /** What the character lacks for it, to go after "needs". */
  locked: string[];
  /** Of doing it, without getting what is missing. Not set if nobody knows. */
  hours?: number;
  /** Rounds of patches, which grow for this long in between. */
  runs?: {
    /** The kind of patch, such as "herb patch". */
    patch: string;
    count: number;
    patches: number;
    growMinutes: number;
  };
};

const secondsPerTick = 0.6;
/**
 * To use notes on a banker and to note what was made, which is once for every
 * inventory and thing that is made on the way. A guess.
 */
const secondsPerBatch = 15;
/** The wiki has five to ten minutes for the ten herb patches. */
const secondsPerPatch = 45;
/** With ultracompost. Coral cannot have any. */
const lives = 6;
const livesWithoutCompost = 3;
/** With both burners lit. It offers one bone after the other by itself. */
const altar = { experience: 3.5, ticks: 5 };
const buryTicks = 2;
/** What takes long to get, as the wiki's guides for Ultimate Ironmen have it. */
const gathered = new Map<number, { anHour: number; how: string }>([
  [6693, { anHour: 20, how: "hunters' rumours" }], // Crushed nest
]);
/** How much essence each holds, from which Runecraft level. */
const pouches: { name: string; holds: [level: number, essence: number][] }[] = [
  { name: "Small pouch", holds: [[1, 3]] },
  { name: "Medium pouch", holds: [[25, 6]] },
  { name: "Large pouch", holds: [[50, 9]] },
  { name: "Giant pouch", holds: [[75, 12]] },
  {
    name: "Colossal pouch",
    holds: [
      [25, 8],
      [50, 16],
      [75, 27],
      [85, 40],
    ],
  },
];
/**
 * The Raiments of the Eye, of which the colours can be mixed. Boots have none.
 * https://oldschool.runescape.wiki/w/Raiments_of_the_Eye
 */
const raiments = [
  "Hat of the Eye",
  "Robe top of the Eye",
  "Robe bottoms of the Eye",
  "Boots of the Eye",
].map((name) => [
  name,
  ...["red", "green", "blue"].map((colour) => `${name} (${colour})`),
]);
/** How many runes more for every ten, by how many pieces are worn. */
const raimentBonus = [0, 1, 2, 3, 6];
/** Keeps pouches from wearing out. */
const pouchLantern = "Abyssal lantern (redwood logs)";
/**
 * Faster ways to an altar than the slowest one, for who has what it takes. By
 * the rune, with any one of these items. From the wiki's guide for each:
 * https://oldschool.runescape.wiki/w/Money_making_guide/Crafting_double_nature_runes_(Achievement_Diary_Cape_teleport)
 */
const shortcuts = new Map<
  number,
  { trips: number; with: string[]; tiara: string; tip: string }
>([
  [
    561, // Nature rune
    {
      trips: 120,
      with: ["Achievement diary cape (t)", "Achievement diary cape"],
      tiara: "Nature tiara",
      tip: "Teleport to Kaleb Paramaya with the cape, and to Jarr for the bank.",
    },
  ],
]);
/** What someone swaps for something else to make things of, one for one. */
const trades = new Map<number, { gets: number; with: string; needs: Needs }>([
  [
    24706, // Daeyalt shard
    {
      gets: 24704,
      with: "Noranna Tytanin",
      needs: { quests: ["Sins of the Father"] },
    },
  ],
]);
/** Only a step on the way, even if it gives experience. */
const halfway = /\(unf\)|^Mixture - /;
/** How many things can be made on the way, as from a herb to a potion. */
const mostSteps = 4;

function groupBy<T>(rows: T[], idsOf: (row: T) => number[]) {
  const groups = new Map<number, T[]>();
  for (const row of rows)
    for (const id of new Set(idsOf(row)))
      groups.set(id, [...(groups.get(id) ?? []), row]);
  return groups;
}
const recipesWith = groupBy(facts.recipes, ([, , , materials]) =>
  materials.map(([id]) => id),
);
const recipesFor = groupBy(facts.recipes, ([made]) => [made]);
const plants = new Map(facts.plants.map((plant) => [plant[0], plant]));
const offers = new Map(facts.offers.map((offer) => [offer[0], offer]));
const prices = new Map(facts.shops);
const altars = new Map(facts.altars);
const multiples = new Map(facts.multiples);

/**
 * What an item is only good for, if there is such a thing, so that it can be
 * suggested. Other materials can be there for any of several reasons.
 */
export function purposeOf(id: number, items: ItemBook) {
  const { name = "" } = items.get(id) ?? {};
  const skillsFor = (recipesWith.get(id) ?? []).flatMap(([, , , , needs]) =>
    needs.map(([skill]) => skills[skill]),
  );
  if (plants.has(id)) return "it can be planted";
  if (offers.has(id)) return "it gives Prayer experience";
  if (name.startsWith("Grimy ") && skillsFor.includes("Herblore"))
    return "it can be made into potions";
  if (name.startsWith("Raw ") && skillsFor.includes("Cooking"))
    return "it can be cooked";
}

/** How long a way to use something up takes. */
export type Takes = {
  hours: number;
  /** Whether it is longer than that, as some of it is not known. */
  open: boolean;
  /** Whether the player said so. */
  own?: boolean;
};

/** With getting what is missing. What a shop has counts as no time. */
export const takesFor = (
  { hours, missing }: Use,
  own: number | undefined,
): Takes =>
  own !== undefined
    ? { hours: own, open: false, own: true }
    : {
        hours: missing.reduce(
          (sum, { getting }) => sum + (getting?.hours ?? 0),
          hours ?? 0,
        ),
        open:
          hours === undefined ||
          missing.some(({ coins, getting }) => !coins && !getting),
      };

export type UseContext = {
  items: ItemBook;
  /** Everything that is owned, wherever it is. */
  owned: Stack[];
  /** Inventory slots that are free to work with. */
  slots: number;
  account?: AccountFacts;
};

/** Every way to use up this many of an item, the best first. */
export function usesFor(
  { id, quantity }: Stack,
  { items, owned, slots, account }: UseContext,
): Use[] {
  // Everything can be bought or charged with these, which is nothing to suggest.
  if (id === coinsId) return [];
  const trade = trades.get(id);
  /** Notes count as the item. */
  const has = (item: number) =>
    owned.reduce(
      (sum, stack) =>
        (items.get(stack.id)?.id ?? stack.id) === item
          ? sum + stack.quantity
          : sum,
      0,
    );
  /**
   * Adds a material, or what it takes to make it if that is an unfinished potion
   * that they do not have. Gives the seconds that takes.
   */
  function gather(
    materials: Map<number, number>,
    [item, count]: Amount,
  ): number {
    const recipe =
      label(item, items).includes("(unf)") && has(item) < count
        ? recipesFor.get(item)?.[0]
        : undefined;
    if (!recipe) {
      materials.set(item, (materials.get(item) ?? 0) + count);
      return 0;
    }
    const [, amount, ticks, needed] = recipe;
    const times = Math.ceil(count / amount);
    return needed.reduce(
      (sum, [part, each]) => sum + gather(materials, [part, each * times]),
      making(times, ticks ?? 1, needed),
    );
  }
  /** Seconds to do a recipe this often. */
  const making = (times: number, ticks: number, needed: Amount[]) =>
    times * Math.max(1, ticks) * secondsPerTick +
    batches(
      times,
      needed.reduce(
        (sum, [item, count]) => sum + (items.get(item)?.stackable ? 0 : count),
        0,
      ),
    ) *
      secondsPerBatch;
  const missingOf = (materials: Iterable<Amount>): Use["missing"] =>
    [...materials].flatMap(([item, needed]) => {
      const short = Math.ceil(needed) - has(item);
      const coins = prices.get(item);
      const source = gathered.get(item);
      return short > 0
        ? [
            {
              id: item,
              name: label(item, items),
              quantity: short,
              ...(coins && { coins }),
              ...(source && {
                getting: {
                  hours: short / source.anHour,
                  how: source.how,
                },
              }),
            },
          ]
        : [];
    });
  const lockedBy = (needs: Needs) =>
    account ? unmet(needs, account).map(({ what }) => what) : [];
  const batches = (actions: number, slotsEach: number) =>
    Math.ceil(
      actions / Math.max(1, Math.floor(slots / Math.max(1, slotsEach))),
    );

  /** The first of these that they have. */
  const firstOf = (names: string[]) =>
    names.flatMap((name) => items.find(name) ?? []).find(({ id }) => has(id));
  /** The pouches that they have, with how much essence fits in each. */
  const ownPouches = pouches.flatMap(({ name, holds }) => {
    const pouch = firstOf([name]);
    const level = account?.levels.Runecraft ?? 99;
    const fits = holds.findLast(([from]) => level >= from)?.[1];
    return pouch && fits ? [{ id: pouch.id, name, fits }] : [];
  });
  const ownRaiments = raiments.flatMap((colours) => firstOf(colours) ?? []);
  const wearsHat = raiments[0].some((name) =>
    ownRaiments.some((piece) => piece.name === name),
  );
  /** The fastest way to the altar of a rune, with what is taken along for it. */
  function altarRun(rune: number) {
    const shortcut = shortcuts.get(rune);
    const cape = shortcut && firstOf(shortcut.with);
    // The hat works as the tiara that it is attuned to, which no export has.
    const tiara =
      cape && !wearsHat && firstOf([shortcut.tiara, "Catalytic tiara"]);
    const lantern = ownPouches.length && firstOf([pouchLantern]);
    const named = ({ id, name }: { id: number; name: string }) => ({
      id,
      name,
    });
    return {
      trips: cape ? shortcut.trips : altars.get(rune),
      tip:
        cape &&
        shortcut.tip +
          (wearsHat
            ? ` Your Hat of the Eye has to be attuned to a ${shortcut.tiara} or a Catalytic tiara.`
            : tiara
              ? ""
              : ` You also need a ${shortcut.tiara} or a Catalytic tiara.`),
      brings: ownPouches.map(named),
      wears: [
        ...ownRaiments,
        ...(tiara ? [tiara] : []),
        ...(cape ? [cape] : []),
        ...(lantern ? [lantern] : []),
      ].map(named),
    };
  }
  /** Seconds to take this much essence to the altar of a rune. */
  function crafting(rune: number, essence: number) {
    const { trips } = altarRun(rune);
    // The runes of earlier trips are carried too, as there is no bank.
    const inventory = Math.max(1, slots - 1);
    const fits = ownPouches.reduce((sum, { fits }) => sum + fits, inventory);
    return trips && (Math.ceil(essence / fits) * 3600) / trips;
  }

  /** What has been done to all of the item, up to something that was made. */
  type Path = {
    item: number;
    quantity: number;
    uses: number;
    materials: Map<number, number>;
    levels: Partial<Record<Skill, number>>;
    experience: Map<Skill, number>;
    seconds?: number;
    steps: number;
  };
  /** How many more runes an essence makes at their level. */
  const extraRunes = (rune: number) =>
    (multiples.get(rune) ?? []).filter(
      (level) => account && (account.levels.Runecraft ?? 1) >= level,
    ).length;
  /** With what the Raiments of the Eye add, which is no more experience. */
  const withRaiments = (made: number, quantity: number) =>
    label(made, items).endsWith(" rune")
      ? Math.floor((quantity * (10 + raimentBonus[ownRaiments.length])) / 10)
      : quantity;
  function make(path: Path): Use[] {
    return (recipesWith.get(path.item) ?? []).flatMap((recipe) => {
      const [made, amount, ticks, needed, needs] = recipe;
      const each = needed.find(([item]) => item === path.item)![1];
      const times = Math.floor(path.quantity / each);
      if (!times) return [];
      const materials = new Map(path.materials);
      const gathering = needed
        .filter(([item]) => item !== path.item)
        .reduce(
          (sum, [item, count]) =>
            sum + gather(materials, [item, count * times]),
          0,
        );
      const levels = { ...path.levels };
      const experience = new Map(path.experience);
      let gained = 0;
      for (const [index, level, xp] of needs) {
        const skill = skills[index];
        levels[skill] = Math.max(level, levels[skill] ?? 1);
        experience.set(skill, (experience.get(skill) ?? 0) + xp * times);
        gained += xp;
      }
      // Runs to an altar take far longer than crafting the runes there.
      const doing =
        levels.Runecraft !== undefined
          ? crafting(made, times)
          : ticks === null
            ? undefined
            : making(times, ticks, needed);
      const next: Path = {
        item: made,
        quantity: withRaiments(made, times * (amount + extraRunes(made))),
        uses: path.steps ? path.uses : times * each,
        materials,
        levels,
        experience,
        seconds:
          doing === undefined || path.seconds === undefined
            ? undefined
            : path.seconds + gathering + doing,
        steps: path.steps + 1,
      };
      const cleaned = isGrimy(path.item);
      const onTheWay = !gained || halfway.test(label(made, items));
      return [
        ...(onTheWay
          ? []
          : [finish(next, cleaned ? "Only clean them" : undefined)]),
        ...((onTheWay || cleaned) && next.steps < mostSteps ? make(next) : []),
      ];
    });
  }
  const isGrimy = (item: number) => label(item, items).startsWith("Grimy ");
  const finish = (path: Path, does?: string): Use => {
    const name = label(path.item, items);
    const run =
      path.levels.Runecraft === undefined ? undefined : altarRun(path.item);
    return {
      id: "make-" + path.item,
      name: does ?? "Make " + name,
      uses: path.uses,
      makes: {
        id: path.item,
        name,
        quantity: path.quantity,
        // The rest of the Raiments and some lanterns give more.
        ...(run &&
          !(account && ownRaiments.length === raiments.length) && {
            atLeast: true,
          }),
      },
      missing: missingOf(path.materials),
      experience: [...path.experience]
        .filter(([, amount]) => amount > 0)
        .map(([skill, amount]) => ({ skill, amount: Math.round(amount) })),
      locked: lockedBy({ levels: path.levels, quests: trade?.needs.quests }),
      ...(path.seconds !== undefined && { hours: path.seconds / 3600 }),
      ...(run?.brings.length && { brings: run.brings }),
      ...(run?.wears.length && { wears: run.wears }),
      ...(run?.tip && { tip: run.tip }),
    };
  };

  function plant(): Use[] {
    const [, patch, level, each, growMinutes, xp, crop, saves] =
      plants.get(id) ?? [];
    const planted = Math.floor(quantity / (each ?? 1));
    if (!patch || !level || !each || !growMinutes || !xp || !planted) return [];
    const open = openPatches(patch, account);
    const farming = account?.levels.Farming ?? 99;
    const chance = saves
      ? (saves[0] + ((saves[1] - saves[0]) * (farming - 1)) / 98 + 1) / 256
      : 0;
    const most = patch === "coral nursery" ? livesWithoutCompost : lives;
    const harvested = crop ? most / (1 - chance) : 1;
    const [planting, checking, harvesting] = xp;
    return [
      {
        id: "plant",
        name: `Plant in ${patch === "anima patch" ? "the" : "every"} ${patch}`,
        uses: planted * each,
        ...(crop && {
          makes: {
            id: crop,
            name: label(crop, items),
            quantity: Math.floor(planted * harvested),
            ...(!saves && { atLeast: true }),
          },
        }),
        missing: [],
        experience: [
          {
            skill: "Farming",
            amount: Math.round(
              planted * (planting + checking + harvesting * harvested),
            ),
          },
        ],
        locked: [
          ...lockedBy({ levels: { Farming: level } }),
          ...(open ? [] : [`a ${patch} that you can get to`]),
        ],
        hours: (planted * secondsPerPatch) / 3600,
        runs: {
          patch,
          count: Math.ceil(planted / Math.max(1, open)),
          patches: open,
          growMinutes,
        },
      },
    ];
  }

  function offer(): Use[] {
    const [, how, level, xp, runes = []] = offers.get(id) ?? [];
    if (!how || !level || !xp) return [];
    const by = (
      key: string,
      name: string,
      times: number,
      seconds?: number,
    ): Use => ({
      id: key,
      name,
      uses: quantity,
      missing: missingOf(
        runes.map(([rune, count]): Amount => [rune, count * quantity]),
      ),
      experience: [
        { skill: "Prayer", amount: Math.round(xp * times * quantity) },
      ],
      locked: lockedBy({
        levels: how === "reanimate" ? { Magic: level } : { Prayer: level },
      }),
      ...(seconds && { hours: seconds / 3600 }),
    });
    const taking = (ticks: number) =>
      quantity * ticks * secondsPerTick +
      batches(quantity, items.get(id)?.stackable ? 0 : 1) * secondsPerBatch;
    if (how === "reanimate")
      return [by("reanimate", "Reanimate at the Dark Altar", 1)];
    if (how === "scatter")
      return [by("scatter", "Scatter", 1, taking(buryTicks))];
    return [
      by(
        "altar",
        "Offer at a gilded altar",
        altar.experience,
        taking(altar.ticks),
      ),
      by("bury", "Bury", 1, taking(buryTicks)),
    ];
  }

  function swap(): Use[] {
    if (!trade) return [];
    const name = label(trade.gets, items);
    return [
      {
        id: "trade",
        name: `Trade with ${trade.with} for ${name}`,
        uses: quantity,
        makes: { id: trade.gets, name, quantity },
        missing: [],
        experience: [],
        locked: lockedBy(trade.needs),
      },
    ];
  }

  const start: Path = {
    item: trade?.gets ?? id,
    quantity,
    uses: quantity,
    materials: new Map(),
    levels: {},
    experience: new Map(),
    seconds: 0,
    steps: 0,
  };
  const total = ({ experience }: Use) =>
    experience.reduce((sum, { amount }) => sum + amount, 0);
  const sorted = [...plant(), ...offer(), ...make(start), ...swap()].toSorted(
    (a, b) =>
      a.locked.length - b.locked.length ||
      total(b) - total(a) ||
      a.missing.length - b.missing.length,
  );
  // The same can be made in several ways, of which the best is enough.
  return [
    ...new Map(sorted.toReversed().map((use) => [use.id, use])).values(),
  ].toReversed();
}
