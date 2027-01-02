/**
 * Compares rare drops with what is expected from their rates, which come from
 * the OSRS Wiki. `scripts/drop-rates.ts` makes the list of them.
 */
import { addTracker, decodeKill, type Source } from "./loot-data.ts";

export type Rate = {
  /** An item, or several that are only given one of each at first. */
  name: string;
  /** Every item ID that counts, with the one to show an icon of first. */
  ids: number[];
  /** The chance of each roll is 1 in this many. */
  oneIn: number;
  /** For each kill, if it is not just one. */
  rolls?: number;
};
/** By the name RuneLite gives the source, in lower case. */
export type DropRates = Record<string, Rate[]>;

export const ratesOf = (
  rates: DropRates,
  { type, name }: Pick<Source, "type" | "name">,
) =>
  // Players can be called anything.
  type !== "PLAYER" && Object.hasOwn(rates, name.toLowerCase())
    ? rates[name.toLowerCase()]
    : undefined;

const unfair: [names: string, reason: string][] = [
  [
    "Chambers of Xeric|Theatre of Blood|Tombs of Amascut|Fractured Archive|The Fractured Archive",
    "the chance in a raid depends on your points, your team and its difficulty",
  ],
  [
    "Nex|The Nightmare|The Hueycoatl|Branda the Fire Queen|Eldric the Ice King|Yama|Zalcano|Callisto|Venenatis|Vet'ion|Vet'ion Reborn",
    "the chance depends on your share of the damage",
  ],
  ["Barrows", "the chance depends on how many brothers you killed"],
  ["Lunar Chest", "the chance depends on which moons you killed"],
  ["Fortis Colosseum", "the chance depends on the wave you stopped at"],
  ["Doom of Mokhaiotl", "the chance depends on how deep you went"],
  [
    "The Gauntlet|The Corrupted Gauntlet",
    "failed runs give loot too, and look the same as the others",
  ],
  [
    "Duke Sucellus|The Leviathan|The Whisperer|Vardorvis",
    "awakened kills have better chances, and look the same as the others",
  ],
  ["Maggot King", "taking the eggs replaces the normal drops"],
  [
    "Supply crate (Wintertodt)|Reward cart (Wintertodt)|Reward pool (Tempoross)|Guardians of the Rift",
    "you can get several rewards at once",
  ],
];
/** Why a source's luck cannot be told, if it is one that players may look for. */
export function whyUnfair(name: string) {
  if (name.startsWith("Clue Scroll"))
    return "caskets do not all have the same number of rewards";
  return unfair.find(([names]) =>
    names.toLowerCase().split("|").includes(name.toLowerCase()),
  )?.[1];
}

/** The chance of at most `most` successes in this many tries: the binomial CDF. */
export function chanceUpTo(most: number, tries: number, chance: number) {
  if (most < 0) return 0;
  if (most >= tries) return 1;
  // In logarithms, as the first terms can be too small for a number.
  const odds = Math.log(chance) - Math.log1p(-chance);
  let term = tries * Math.log1p(-chance);
  let sum = Math.exp(term);
  for (let i = 0; i < most; i++) {
    term += Math.log((tries - i) / (i + 1)) + odds;
    sum += Math.exp(term);
  }
  return Math.min(1, sum);
}

export type Luck = {
  rate: Rate;
  got: number;
  expected: number;
  /** The part of players with as many kills who got more, and who got fewer. */
  more: number;
  fewer: number;
};
export function luckOf(rate: Rate, kills: number, got: number): Luck {
  const tries = kills * (rate.rolls ?? 1);
  const chance = 1 / rate.oneIn;
  return {
    rate,
    got,
    expected: tries * chance,
    more: 1 - chanceUpTo(got, tries, chance),
    fewer: chanceUpTo(got - 1, tries, chance),
  };
}

/** The luck with each of a source's rare drops. */
export function sourceLuck({ log, tracker }: Source, rates: Rate[]): Luck[] {
  // From one of the plugins, so that the drops are from the kills beside them.
  const tracked = addTracker(tracker ?? []);
  const totals = (tracked?.kills ?? 0) > (log?.kills ?? 0) ? tracked : log;
  if (!totals?.kills) return [];
  const quantities = new Map(totals.items);
  return rates.map((rate) =>
    luckOf(
      rate,
      totals.kills,
      rate.ids.reduce((sum, id) => sum + (quantities.get(id) ?? 0), 0),
    ),
  );
}

/** For sorting, from -1 for the driest to 1, in the order that luckText gives. */
export function luckScore({ more, fewer }: Luck) {
  if (Math.max(more, fewer) < 0.5) return (fewer - more) / 2;
  return more > fewer ? -more : fewer;
}

/** Rounded down, so that it never claims more than it is. */
function percent(part: number) {
  if (part > 0.999) return "over 99.9%";
  const digits = part >= 0.99 ? 10 : 1;
  return Math.floor(part * 100 * digits) / digits + "%";
}
export function luckText({ got, more, fewer }: Luck): {
  text: string;
  kind?: "dry" | "lucky";
} {
  if (Math.max(more, fewer) < 0.5)
    return { text: got ? "About average" : "Too early to tell" };
  return more > fewer
    ? { text: "Drier than " + percent(more) + " of players", kind: "dry" }
    : { text: "Luckier than " + percent(fewer) + " of players", kind: "lucky" };
}

/** The chance for a whole kill, such as "1/512". */
export const rateText = ({ oneIn, rolls = 1 }: Rate) => {
  const kills = oneIn / rolls;
  return (
    "1/" +
    kills.toLocaleString("en-US", {
      maximumFractionDigits: kills < 100 ? 1 : 0,
    })
  );
};
export const expectedText = (expected: number) =>
  expected.toLocaleString("en-US", {
    maximumFractionDigits: expected < 0.1 ? 2 : expected < 100 ? 1 : 0,
  });

/* ---------- Dry streaks ---------- */

export type DryStreak = {
  rate: Rate;
  kills: number;
  /** How many of the drop those kills would give on average. */
  expected: number;
  /** When the first and last of those kills were, in log time, if known. */
  from: number;
  to: number;
};
/** The driest streak in a source's kills, which are encoded and in order. */
export function driestStreak(kills: string[], rates: Rate[]) {
  let driest: DryStreak | undefined;
  const items = new Map<number, Rate>();
  for (const rate of rates) for (const id of rate.ids) items.set(id, rate);
  /** Where each drop's streak started. */
  const starts = new Map(rates.map((rate) => [rate, 0]));
  function end(rate: Rate, at: number) {
    const start = starts.get(rate)!;
    const length = at - start;
    const expected = (length * (rate.rolls ?? 1)) / rate.oneIn;
    if (expected > (driest?.expected ?? 0))
      driest = {
        rate,
        kills: length,
        expected,
        from: decodeKill(kills[start]).time,
        to: decodeKill(kills[at - 1]).time,
      };
    starts.set(rate, at + 1);
  }
  kills.forEach((text, i) => {
    for (const [id] of decodeKill(text).items) {
      const rate = items.get(id);
      // The same kill can drop two of them.
      if (rate && starts.get(rate)! <= i) end(rate, i);
    }
  });
  for (const rate of rates) end(rate, kills.length);
  return driest;
}
