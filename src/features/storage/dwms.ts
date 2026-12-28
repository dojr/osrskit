/**
 * Reads the items CSV that the RuneLite plugin Dude, Where's My Stuff? exports,
 * and the dwms-items.csv that a script syncs from the plugin's saved data. Both
 * are rewritten as this plugin's own storage.json, so everything after that, such
 * as sharing, only has to know one format.
 * https://github.com/Thource/dude-wheres-my-stuff
 */
import stashes from "./dwms-stashes.json" with { type: "json" };
import type { Export } from "./export-file";
import requirements from "./stash-requirements.json" with { type: "json" };
import { storageIcons } from "./storage-icons.ts";

const header = "ID,Name,Quantity";
const locationHeader = header + ",Storage Category,Storage Type";
const syncedHeader =
  "category,storage,item_id,item_name,noted,quantity,updated";

/** A problem with a CSV, worded for whoever chose it. */
export class DwmsError extends Error {}

/** Whether it is the plugin's own CSV, which is a new file each time. */
export const isDwmsCsv = (text: string) => text.startsWith(header);

/** Whether a file that starts like this is any CSV that can be opened. */
export const isCsvExport = (start: string) =>
  isDwmsCsv(start) || start.startsWith(syncedHeader);

/** Its other names for a location. House ones only lack the "POH". */
const locations: Record<string, Record<string, string>> = {
  coins: {
    "Blast Furnace": "Blast Furnace Coffer",
    "Bounty Hunter": "Bounty Hunter Coffer",
    "Grand Exchange": "Grand Exchange Coffer",
    "Last Man Standing": "LMS Coffer",
    "Managing Miscellania": "Managing Miscellania Coffer",
    "Nightmare Zone": "NMZ Coffer",
    "Scar Essence Mine": "Scar Essence Mine Coffer",
    "Shilo Furnace": "Shilo Furnace Coffer",
  },
  death: { Grave: "Gravestone" },
  minigames: { "Giants' Foundry": "Giant's Foundry" },
  world: {
    Annette: "Annette (Drift Nets)",
    "Fossil Storage": "Fossil Island Storage",
    Nulodion: "Nulodion (Dwarf Cannon)",
    "Pickaxe Statue": "Pickaxe Statue (ToA)",
  },
};

/** These coins are also listed as an item in the container itself. */
const repeatedCoins = ["Bank", "Inventory", "Looting Bag"];

/** Its other names for minigame counters, most of which are just "Points". */
const counters: Record<string, Record<string, string>> = {
  "Barbarian Assault": {
    "Attacker Points": "Attacker points",
    "Collector Points": "Collector points",
    "Defender Points": "Defender points",
    "Healer Points": "Healer points",
    "Queen Kills": "Queen kills",
  },
  "Giants' Foundry": { Points: "Foundry reputation" },
  "Guardians of the Rift": {
    "Catalytic Energy": "Catalytic energy",
    "Elemental Energy": "Elemental energy",
  },
  "Last Man Standing": { Points: "LMS points" },
  "Mage Training Arena": {
    "Alchemist Points": "Alchemist pizzazz points",
    "Enchantment Points": "Enchantment pizzazz points",
    "Graveyard Points": "Graveyard pizzazz points",
    "Telekinetic Points": "Telekinetic pizzazz points",
  },
  "Mahogany Homes": { Points: "Carpenter points" },
  "Nightmare Zone": { Points: "NMZ reward points" },
  "Pest Control": { Points: "Pest Control points" },
  Slayer: { Points: "Slayer reward points" },
  "Tithe Farm": { Points: "Tithe Farm points" },
  "Volcanic Mine": { Points: "Volcanic Mine points" },
  Wintertodt: { "Reward permits": "Wintertodt reward pulls" },
};

/**
 * The STASH unit an item is in. Some units share a name, but none of those take
 * the same items. At most one of them takes variants of an item, which are not
 * all in the requirements. That one is listed first, and gets what is left.
 */
function stashUnit(name: string, item: number) {
  const units = (stashes as Record<string, number[]>)[name];
  if (!units) return name;
  const takes = (unit: number) =>
    Object.values(
      (requirements as Record<string, Record<string, number>>)[unit],
    ).includes(item);
  return "STASH #" + (units.find(takes) ?? units[0]);
}

/** Where the site lists a location, which has the same names as storage.json. */
function place(category: string, name: string, item: number) {
  if (category === "stash") return { category, name: stashUnit(name, item) };
  if (category === "poh") return { category, name: "POH " + name };
  if (category === "sailing") return { category, name: "Sailing " + name };
  if (category === "world" && (name === "Bank" || name === "Potion Storage"))
    return { category: "bank", name };
  return { category, name: locations[category]?.[name] ?? name };
}

type Row = {
  category: string;
  name: string;
  updatedAt?: string;
  item: Export["containers"][number]["items"][number];
};

/** A row of the plugin's own CSV, or nothing if its coins are listed twice. */
function exportedRow(line: string): Row | undefined {
  // Nothing is quoted, as the plugin takes commas out of item names.
  const fields = /^(-?\d+),([^,]+),(\d+),([^,]+),([^,]+)$/.exec(line);
  if (!fields) throw Error("Invalid CSV");
  const [, itemId, itemName, quantity, kind, location] = fields;
  if (kind === "coins" && repeatedCoins.includes(location)) return;
  const noted = itemName.endsWith(" (noted)");
  const label = noted ? itemName.slice(0, -" (noted)".length) : itemName;
  const minigame = kind === "minigames";
  const name = (minigame && counters[location]?.[label]) || label;
  // Counters have the ID of an item that looks right, such as a law rune, and
  // would be worth as much as it is.
  const counter = minigame && storageIcons.has(name);
  const id = counter ? 0 : Math.max(Number(itemId), 0);
  return {
    ...place(kind, location, id),
    item: { id, name, noted, quantity: Number(quantity) },
  };
}

/**
 * A row of a synced CSV, which has the site's names for nearly everything. Its
 * counters have no ID.
 */
function syncedRow(line: string): Row | undefined {
  const fields = [
    ...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,"]*))/g),
  ].map(([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain);
  const [category, name, id, itemName, noted, quantity, updated] = fields;
  if (
    fields.length !== 7 ||
    !category ||
    !name ||
    !itemName ||
    !/^\d*$/.test(id) ||
    !/^\d+$/.test(quantity) ||
    !/^(\d{4}-\d\d-\d\d \d\d:\d\d UTC)?$/.test(updated)
  )
    throw Error("Invalid CSV");
  if (name === "Inventory Coins" || name === "Looting Bag Coins") return;
  return {
    category,
    name: name === "Log Storage (Hot Air Balloons)" ? "Log Storage" : name,
    updatedAt: updated && updated.replace(" UTC", "Z").replace(" ", "T"),
    item: {
      id: Number(id),
      name: itemName,
      noted: noted === "True",
      quantity: Number(quantity),
    },
  };
}

function convert(lines: string[], read: (line: string) => Row | undefined) {
  const containers = new Map<string, Export["containers"][number]>();
  for (const line of lines) {
    const row = read(line);
    if (!row) continue;
    const { item, ...where } = row;
    const key = where.category + "/" + where.name;
    let container = containers.get(key);
    if (!container)
      containers.set(
        key,
        (container = { ...where, observed: true, items: [] }),
      );
    // Items that do not stack in the game have a row each.
    const same = container.items.find(
      ({ id, name, noted }) =>
        id === item.id && name === item.name && noted === item.noted,
    );
    if (same) same.quantity += item.quantity;
    else container.items.push(item);
  }
  return JSON.stringify({
    version: 1,
    containers: [...containers.values()],
  } satisfies Export);
}

/** The text of a storage.json with what is in a CSV. Other text is kept. */
export function toStorageJson(text: string) {
  const [first, ...lines] = text.trimEnd().split(/\r?\n/);
  if (first === syncedHeader) return convert(lines, syncedRow);
  if (first === locationHeader) return convert(lines, exportedRow);
  if (first === header)
    throw new DwmsError(
      "That CSV doesn't say where your items are. Turn off \"Combine items in Export\" in the settings of Dude, Where's My Stuff? and export again.",
    );
  return text;
}
