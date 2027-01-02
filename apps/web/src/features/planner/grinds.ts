/**
 * What there is to know about each grind, for the planner and the model.
 *
 * Written from the OSRS Wiki by its contributors, under CC BY-NC-SA 3.0, and
 * from what players corrected. The numbers are for the code. The advice is what
 * the model gets to read, so it has to be short, and right for any account.
 */
import type { Skill } from "@osrskit/game-data/item-facts";
import type { Activity } from "./check.ts";

type Common = {
  activity: Activity;
  /** Wiki pages this is from, and when they were read. */
  sources: string[];
  read: string;
  /** Not needed, but it goes badly without. */
  recommended: Partial<Record<Skill, number>>;
  /** Ways to get there, the best first. */
  travel: { how: string; brings: string[] }[];
  spells: {
    name: string;
    level: number;
    quest: string;
    runes: Record<string, number>;
  }[];
  /** Gear that goes together, and what it is good for. */
  setups: { for: string; gear: string[] }[];
  advice: string[];
  /**
   * What only the player knows. The planner asks before it plans anything, the
   * most important first, and remembers.
   */
  ask: string[];
};

/** Killing something, for what it drops. */
export type Hunt = Common & {
  counts: "kills";
  /** What it is done for, with the chance of each per kill. */
  wants: { item: string; chance: number; makes: string[] }[];
  /** Kills an hour, and for whom. */
  rate: { perHour: number; with: string };
  /**
   * How much of the room for supplies is for prayer potions, once there is one
   * for each style and one to regenerate prayer. The rest is for food. It
   * depends on whether a damage prayer, such as Piety, is always on.
   */
  prayerShare: { always: number; partly: number };
  /** The Slayer task it counts for, which limits how many are killed at once. */
  task?: {
    name: string;
    /** The fewest and most of a task from Duradel, and with it extended. */
    amount: [number, number];
    extended: [number, number];
    /** What extends it, and the Slayer points that costs. */
    unlock: string;
    points: number;
  };
};

/** Training a skill. */
export type Training = Common & {
  counts: "xp";
  skill: Skill;
  /** XP an hour from each level, the lowest first. Not known below that. */
  rates: [level: number, xpAnHour: number][];
  /** How many slots are empty in the setup that those rates are for. */
  slots: number;
};
export type Grind = Hunt | Training;

export const grindNames = [
  "Tormented Demons",
  "Guardians of the Rift",
] as const;
export type GrindName = (typeof grindNames)[number];

export const grinds: Record<GrindName, Grind> = {
  "Tormented Demons": {
    counts: "kills",
    activity: {
      name: "Tormented Demons",
      unsafe: true,
      needs: { quests: ["While Guthix Sleeps"] },
    },
    sources: [
      "https://oldschool.runescape.wiki/w/Tormented_Demon",
      "https://oldschool.runescape.wiki/w/Tormented_Demon/Strategies",
      "https://oldschool.runescape.wiki/w/Money_making_guide/Killing_Tormented_Demons",
      "https://oldschool.runescape.wiki/w/Slayer_task/Greater_demons",
    ],
    read: "2026-12-27",
    recommended: {
      Attack: 75,
      Strength: 75,
      Defence: 70,
      Hitpoints: 75,
      Prayer: 70,
    },
    wants: [
      {
        item: "Tormented synapse",
        chance: 1 / 500,
        makes: ["Emberlight", "Scorching bow", "Purging staff"],
      },
      { item: "Burning claw", chance: 499 / 250_000, makes: ["Burning claws"] },
    ],
    rate: {
      perHour: 55,
      with: "very good gear, so expect fewer with a budget setup",
    },
    travel: [
      {
        how: "A teleport scroll that 1 in 12 kills drops two of. A master scroll book holds them.",
        brings: ["Guthixian temple teleport"],
      },
      {
        how: "A games necklace to Tears of Guthix. Use a lit sapphire lantern on a light creature there, go south through the chasm and climb the two walls.",
        brings: ["Games necklace(8)", "Sapphire lantern"],
      },
    ],
    spells: [
      {
        name: "Dark Demonbane",
        level: 82,
        quest: "A Kingdom Divided",
        runes: { "Fire rune": 7, "Soul rune": 2 },
      },
      {
        name: "Mark of Darkness",
        level: 59,
        quest: "A Kingdom Divided",
        runes: { "Cosmic rune": 1, "Soul rune": 1 },
      },
    ],
    setups: [
      {
        for: "melee and magic at once",
        gear: [
          "Blue Moon helm",
          "Blue Moon chestplate",
          "Blue Moon tassets",
          "Blue Moon spear",
        ],
      },
      {
        for: "melee and ranged at once",
        gear: [
          "Eclipse Moon helm",
          "Eclipse Moon chestplate",
          "Eclipse Moon tassets",
          "Eclipse atlatl",
        ],
      },
    ],
    task: {
      name: "Greater demons",
      amount: [130, 200],
      extended: [200, 250],
      unlock: "Greater Challenge",
      points: 100,
    },
    // Between the 4 to 6 potions for up to 12 food of the wiki's cheap setups
    // and the 6 to 8 for up to 6 of its best ones. More for always is a guess.
    prayerShare: { always: 0.75, partly: 0.6 },
    advice: [
      "Bring two combat styles. A demon has 600 hitpoints, and after every 150 it protects against the style that hurt it last. It then does nothing for 3.6 seconds.",
      "Its fire shield takes 20% off all damage, except from demonbane weapons and spells and abyssal weapons.",
      "The shield is down after your first hit and after every pair of fire bombs, until you hit it once. That hit does more the slower the weapon is: 33 more for one like Dharok's greataxe or a dragon 2h sword, 20 for a godsword, 9 for a spell.",
      "Only crush, crossbows and ballistae, and spells that are not from a powered staff get that extra damage. Put a crossbow or ballista on accurate. Dharok's greataxe is worth it without the rest of the set, and a spell cast by hand while holding it also gets the 33, for when the demon protects against melee.",
      "About 18 seconds into the fight, and again after each pair of bombs, the flames on its body go out. Every hit then lands until your first one after the next bombs, so only damage bonuses help and accuracy does not.",
      "A Blue Moon spear casts Arceuus spells by itself, but its melee does half the damage of Arclight, set to stab. Bring Arclight or an abyssal whip for melee if there is a slot. Mark of Darkness makes Dark Demonbane stronger, and lasts about 3 minutes at 99 Magic.",
      "A Magic boost, as from an imbued heart, makes Dark Demonbane more accurate but does not raise its highest hit. Magic damage from gear does.",
      "Every 36 seconds it holds you in place and throws two fire bombs. You have 1.2 seconds to move off both tiles or take over 40 damage. Stand in the open, so there is somewhere to go.",
      "It always changes its attack after the bombs. If it walks up to you, pray against melee. If not, it is the one of magic and ranged that it did not just use, or either of them if that was melee.",
      "Start in a room where only one demon can fight you. There are ten of those: eight in the large south-east room and two in the north-west. The other rooms have two or three.",
      "It is not aggressive, so you can rest between kills.",
      "It counts as a greater demon for Slayer, so on that task an imbued slayer helmet helps every style, and is better than the helmet of a set.",
      "It drops manta rays and prayer potions. Smouldering flesh and glands are used off the ground, so they take no slot: the flesh heals up to 72 over four bites, and a gland restores prayer.",
    ],
    ask: [
      "Do you do them on a Slayer task: always, sometimes or never?",
      "Is the Slayer task extended with Greater Challenge?",
      "How long is one of your trips?",
      "How many do you kill in an hour?",
      "Do you keep a damage prayer on the whole time?",
    ],
  },
  "Guardians of the Rift": {
    counts: "xp",
    skill: "Runecraft",
    activity: {
      name: "Guardians of the Rift",
      unsafe: false,
      needs: { levels: { Runecraft: 27 }, quests: ["Temple of the Eye"] },
    },
    sources: [
      "https://oldschool.runescape.wiki/w/Guardians_of_the_Rift",
      "https://oldschool.runescape.wiki/w/Guardians_of_the_Rift/Strategies",
      "https://oldschool.runescape.wiki/w/Ultimate_Ironman_Guide/Runecraft",
      "https://oldschool.runescape.wiki/w/Abyssal_lantern",
    ],
    read: "2026-12-31",
    // For the colossal pouch, the shortcut and repairing pouches.
    recommended: { Crafting: 56, Agility: 56, Magic: 67 },
    rates: [
      [40, 25_000],
      [50, 40_000],
      [75, 50_000],
      [85, 65_000],
      [99, 70_000],
    ],
    // The guide's own setup, which brings four pouches and runes to repair them.
    slots: 19,
    travel: [
      {
        how: "The amulet's own teleport goes to the temple.",
        brings: ["Amulet of the Eye"],
      },
      {
        how: "The minigame teleport under Grouping, which has a cooldown.",
        brings: [],
      },
    ],
    spells: [
      {
        name: "Astral Contact",
        level: 67,
        quest: "Lunar Diplomacy",
        runes: { "Astral rune": 1, "Cosmic rune": 1, "Air rune": 2 },
      },
    ],
    setups: [
      {
        for: "60% more runes, but no more XP",
        gear: [
          "Hat of the Eye",
          "Robe top of the Eye",
          "Robe bottoms of the Eye",
          "Boots of the Eye",
        ],
      },
      {
        for: "pouches that never need repairs",
        gear: ["Abyssal lantern (redwood logs)"],
      },
    ],
    advice: [
      "It is safe, so an Ultimate Ironman can leave everything else in a deathbank and play with an almost empty inventory. Do nothing unsafe until it is all back.",
      "XP goes by how much essence is crafted, not by which altar it is. Only air and mind are worth skipping, and never for a portal.",
      "Bring a pickaxe, the best essence pouches and a chisel. The chisel is only for making guardians, which others do in a busy world.",
      "The colossal pouch holds 40 essence from level 85. Pouches wear out, unless an abyssal lantern is lit with redwood logs or a Runecraft cape is worn. Astral Contact or Apprentice Cordelia, for abyssal pearls, repairs them.",
      "Mine for about 85 seconds at the start, then make essence until the second pair of altars opens.",
      "The first portal opens 160 seconds in and then one every 140 seconds. Its huge remains give essence right away, so fill the pouches and the inventory there.",
      "With 56 Agility there is a shortcut to the large remains in the east, which give more fragments.",
      "Blood, death and fire altars give the strongest cells. Use those on guardians and barriers.",
      "If a barrier breaks, repair it with 12 fragments before anything else.",
      "Cosmic altars need Lost City, law Troll Stronghold, death Mourning's End Part II and blood Sins of the Father.",
      "From level 85 the wiki's XP an hour is for small teams that work together. Expect less alone or in a busy world.",
    ],
    ask: [
      "Which Runecraft level do you want?",
      "How much Runecraft XP do you get in an hour?",
      "Do you play alone, in a small team or in a busy world?",
      "Is your abyssal lantern lit with redwood logs?",
    ],
  },
};

export const isGrind = (name: string): name is GrindName =>
  (grindNames as readonly string[]).includes(name);

/** Kills until something has dropped, with this much certainty. */
export const killsFor = (chance: number, certainty: number) =>
  Math.ceil(Math.log(1 - certainty) / Math.log(1 - chance));
