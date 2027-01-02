import { worth, type PriceOf } from "../screenshots/runelite-screenshots.ts";
import { describeEvent } from "../screenshots/screenshot-list.ts";
import {
  about99,
  sameMoment,
  time,
  type Highlight,
  type TimelineShot,
} from "./timeline-types.ts";

const fmt = (count: number) => count.toLocaleString("en-US");
const compact = (value: number) =>
  value >= 1e9
    ? (value / 1e9).toFixed(2) + "B"
    : value >= 999_500
      ? (value / 1e6).toFixed(1) + "M"
      : value >= 1e4
        ? Math.round(value / 1e3) + "K"
        : value.toLocaleString("en-US");

/** Such as "4.4M GP". */
export const coins = (value: number) =>
  compact(value).replace(/\.0+(?=[MB])/, "") + " GP";

const tiers = [
  ["insane", 10_000_000],
  ["high", 1_000_000],
  ["medium", 100_000],
  ["low", 20_000],
] as const;

/** How RuneLite's Ground Items colors it, unless it is worth too little. */
export const itemTier = (value: number) =>
  tiers.find(([, above]) => value > above)?.[0];

const capeNames: Record<string, string> = {
  Construction: "Construct.",
  Ranged: "Ranging",
};
const skillcape = (skill: string) => `${capeNames[skill] ?? skill} cape`;

export function describe(
  shot: TimelineShot,
  price: PriceOf,
  pet?: string,
): Highlight {
  const { kind, title, number, value } = shot;
  const { title: name, detail } = describeEvent(shot);
  const as = (title: string, detail = "", item?: string, value?: number) => ({
    ...{ shot, title, detail, item },
    value: value || undefined,
  });
  switch (kind) {
    case "level":
      if (title === "Combat") return as("Combat level " + number);
      // Dink's way to say that it cannot go any higher.
      if (number === 127) return as(`200M ${title} XP`);
      return as(
        `${number} ${title}`,
        "",
        number === 99 ? skillcape(title) : undefined,
      );
    case about99:
      return {
        ...as(`99 ${title}`, "", skillcape(title)),
        since: shot.tier ?? undefined,
      };
    case "maxed":
      return as(title, `Total level ${fmt(number ?? 0)}`, "Max cape");
    case "boss":
      return number === 1 ? as("First " + title) : as(title, detail);
    case "clue":
      return number === 1 ? as(`First ${name}`) : as(name, detail);
    case "drop":
      // RuneLite wrote what it was worth at the time.
      return as(
        name,
        "Drop",
        title,
        value ?? (price(title) ?? 0) * (number ?? 1),
      );
    case "collection":
      return as(name, detail, title, price(title));
    case "manual":
      return as(title || "Your own screenshot");
    case "pet":
      if (title !== "Pet") return as(title, "Pet", title);
      return pet ? as(pet, "Pet", pet) : as("A new pet");
    default:
      return as(name, detail);
  }
}

/** Untradeable items that take luck or skill, as no price says so. */
const rares = [
  /^(abyssal|kq|vorkath's) head$/i,
  /^(alchemical hydra heads|hydra's (eye|fang|heart))$/i,
  /^(bludgeon (axon|claw|spine)|unsired)$/i,
  /^(noxious (blade|point|pommel)|araxyte fang)$/i,
  /^(thread of elidinis|breach of the scarab|eye of the corruptor)$/i,
  /^(jewel of (amascut|the sun)|cursed phalanx|remnant of .+)$/i,
  /^(metamorphic dust|xeric's (guard|warrior|sentinel|general|champion))$/i,
  /^(sinhaza|icthlarin's) shroud/i,
  /^(dragon defender|fighter torso|elite void (top|robe)|gauntlet cape)$/i,
  /^(avernic treads|celestial ring|imcando hammer)/i,
  /^(curved bone|dark claw|golden tench|jar of .+)$/i,
  / (vestige|champion scroll)$/i,
];

/** How much it says about a month, up to 100. Nothing for what never does. */
export function interest(shot: TimelineShot, price: PriceOf) {
  const best = worth(shot, price);
  if (best) return best;
  const { kind, title, number, value } = shot;
  // Up to what is worth uploading, which begins at 1M.
  const coinScore = (value: number) =>
    value >= 1e5 ? 5 + 40 * Math.log10(value / 1e5) : 0;
  switch (kind) {
    case "maxed":
      // Before anything else.
      return 200;
    case "boss":
      return number === 1 ? 65 : number && number % 500 === 0 ? 45 : 0;
    case "quest":
      return 30;
    case "level":
      if (title === "Combat") return number === 100 ? 45 : 8;
      if (number === 127) return 90;
      return number && number % 10 === 0 ? number / 3 : 2;
    case "clue":
      return number === 1 ? 25 : 1;
    case "drop":
      return coinScore(value ?? 0);
    case "collection":
      // As much as one of about 3M.
      return rares.some((rare) => rare.test(title))
        ? 60
        : Math.max(4, coinScore(price(title) ?? 0));
    case "manual":
      return 6;
    case "death":
      return 0;
    default:
      return 1;
  }
}

export type Ranked = { shot: TimelineShot; score: number };

// Pets are all called the same, and each level is a new one.
const sameThing = ({ kind, title, taken }: TimelineShot) =>
  kind === "pet" || kind === "level" ? taken : title;

/** The best of them, each of another moment and thing. */
export function pickApart(ranked: Ranked[], most: number) {
  const picked: TimelineShot[] = [];
  for (const { shot } of ranked) {
    if (picked.length === most) break;
    if (
      picked.every(
        (other) =>
          Math.abs(time(other) - time(shot)) > sameMoment &&
          // The same item again says less than something else.
          sameThing(other) !== sameThing(shot),
      )
    )
      picked.push(shot);
  }
  return picked;
}
