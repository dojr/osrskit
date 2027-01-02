/** Where seeds can be planted, and what each place takes, from the OSRS Wiki. */
import { unmet, type AccountFacts, type Needs } from "./account-facts.ts";

export type Patch = {
  where: string;
  /** How many there are beside each other. */
  count?: number;
  needs?: Needs;
};

const varlamore: Needs = { quests: ["Children of the Sun"] };
const fossilIsland: Needs = { quests: ["Bone Voyage"] };
const elves: Needs = { quests: ["Song of the Elves"] };
const conch: Needs = { quests: ["Troubled Tortugans"] };
const morytania: Needs = { quests: ["Priest in Peril"] };
const guild = (level: 45 | 65 | 85, count?: number): Patch => ({
  where: "Farming Guild",
  count,
  needs: { levels: { Farming: level } },
});

/** Allotments, with a flower and a herb patch between them. */
const farms: Patch[] = [
  { where: "Falador" },
  { where: "Port Phasmatys", needs: morytania },
  { where: "Catherby" },
  { where: "Ardougne" },
  { where: "Hosidius" },
  { where: "Ortus Farm", needs: varlamore },
];

/** By the name that the wiki has for the kind of patch. */
export const patches: Record<string, Patch[]> = {
  "herb patch": [
    ...farms,
    guild(65),
    {
      where: "Troll Stronghold",
      needs: { quests: ["My Arm's Big Adventure"] },
    },
    { where: "Weiss", needs: { quests: ["Making Friends with My Arm"] } },
    { where: "Harmony Island", needs: { diaries: [["Morytania", "elite"]] } },
  ],
  "allotment patch": [
    ...farms.map((farm) => ({ ...farm, count: 2 })),
    guild(45, 2),
    { where: "Prifddinas", count: 2, needs: elves },
    {
      where: "Harmony Island",
      needs: { quests: ["The Great Brain Robbery"] },
    },
  ],
  "flower patch": [
    ...farms,
    guild(45),
    { where: "Prifddinas", needs: elves },
    { where: "Kastori", needs: varlamore },
  ],
  "hops patch": [
    { where: "Lumbridge" },
    { where: "McGrubor's Wood" },
    { where: "Yanille" },
    { where: "Entrana" },
    { where: "Aldarin", needs: varlamore },
  ],
  "bush patch": [
    { where: "Champions' Guild" },
    { where: "Rimmington" },
    { where: "Ardougne" },
    { where: "Etceteria", needs: { quests: ["The Fremennik Trials"] } },
    guild(45),
  ],
  "tree patch": [
    { where: "Lumbridge" },
    { where: "Varrock" },
    { where: "Falador" },
    { where: "Taverley" },
    { where: "Gnome Stronghold" },
    guild(65),
    { where: "Nemus Retreat", needs: varlamore },
  ],
  "fruit tree patch": [
    { where: "Gnome Stronghold" },
    { where: "Catherby" },
    { where: "Tree Gnome Village" },
    { where: "Brimhaven" },
    // It opens once this is started, which is not known apart from finishing it.
    { where: "Lletya", needs: { quests: ["Mourning's End Part I"] } },
    guild(85),
    { where: "Kastori", needs: varlamore },
  ],
  "hardwood tree patch": [
    { where: "Fossil Island", count: 3, needs: fossilIsland },
    {
      where: "Locus Oasis",
      needs: { quests: ["The Ribbiting Tale of a Lily Pad Labour Dispute"] },
    },
    { where: "Anglers' Retreat", needs: { levels: { Sailing: 51 } } },
  ],
  "seaweed patch": [{ where: "Fossil Island", count: 2, needs: fossilIsland }],
  "coral nursery": [{ where: "Coral Nurseries", count: 2, needs: conch }],
  "vine patch": [{ where: "Hosidius", count: 12 }],
  "calquat patch": [
    { where: "Tai Bwo Wannai" },
    { where: "The Summer Shore", needs: conch },
    { where: "Kastori", needs: varlamore },
  ],
  "cactus patch": [{ where: "Al Kharid" }, guild(45)],
  "mushroom patch": [{ where: "Canifis", needs: morytania }],
  "belladonna patch": [{ where: "Draynor Manor" }],
  "crystal tree patch": [{ where: "Prifddinas", needs: elves }],
  "anima patch": [guild(65)],
  "celastrus patch": [guild(85)],
  "redwood tree patch": [guild(85)],
  // There are more, but most levels only allow one tree at a time.
  "spirit tree patch": [{ where: "Port Sarim" }],
};

/** How many of these a character can plant in. All of them if nobody knows. */
export const openPatches = (kind: string, account?: AccountFacts) =>
  (patches[kind] ?? [])
    .filter(({ needs }) => !needs || !account || !unmet(needs, account).length)
    .reduce((sum, { count = 1 }) => sum + count, 0);
