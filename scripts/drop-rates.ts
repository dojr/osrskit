/**
 * Writes src/features/loot/drop-rates.json from the OSRS Wiki's drop tables. Run it with
 * `node scripts/drop-rates.ts` after a game update changes any of these drops.
 *
 * Only sources whose rates are the same on every kill belong in here. The ones
 * that are left out on purpose are in src/features/loot/loot-luck.ts, with the reason. So are
 * drops that are rarer off a Slayer task, and pets, which are not loot to
 * RuneLite. Monsters that often drop nothing at all are left out too, as
 * RuneLite does not count those kills.
 */
import { writeFile } from "node:fs/promises";
import { format } from "prettier";
import { z } from "zod";
import type { DropRates, Rate } from "../src/features/loot/loot-luck.ts";

type Drop = string | { name: string; items: string[] };
type Page = {
  /** The wiki's page, if it is not called what RuneLite calls the source. */
  page?: string;
  drops: Drop[];
};

const shards: Drop = {
  name: "Godsword shards",
  items: ["Godsword shard 1", "Godsword shard 2", "Godsword shard 3"],
};
const guardians: Page = {
  page: "Grotesque Guardians",
  drops: [
    "Granite maul",
    "Granite gloves",
    "Granite ring",
    "Granite hammer",
    "Black tourmaline core",
    "Jar of Stone",
  ],
};

/** The drops to compare, by the name RuneLite gives the source. */
const sources: Record<string, Page | Drop[]> = {
  "Abyssal Sire": ["Unsired"],
  "Alchemical Hydra": [
    // Each piece is given once before any is given again, so only the number of
    // pieces is down to luck.
    {
      name: "Brimstone ring pieces",
      items: ["Hydra's eye", "Hydra's fang", "Hydra's heart"],
    },
    "Hydra tail",
    "Hydra leather",
    "Hydra's claw",
    "Alchemical hydra heads",
    "Jar of Chemicals",
  ],
  Amoxliatl: ["Glacial temotli"],
  Araxxor: [
    // The same goes for these.
    {
      name: "Noxious halberd pieces",
      items: ["Noxious pommel", "Noxious point", "Noxious blade"],
    },
    "Araxyte fang",
    "Araxyte head",
    "Jar of Venom",
  ],
  Artio: [
    "Claws of Callisto",
    "Tyrannical ring",
    "Voidwaker hilt",
    "Dragon pickaxe",
    "Dragon 2h sword",
  ],
  Brutus: ["Cow slippers"],
  "Bryophyta (Chest)": {
    page: "Chest (Bryophyta's lair)",
    drops: ["Bryophyta's essence"],
  },
  "Calvar'ion": [
    "Skull of Vet'ion",
    "Ring of the gods",
    "Voidwaker blade",
    "Dragon pickaxe",
    "Dragon 2h sword",
  ],
  Cerberus: [
    "Primordial crystal",
    "Pegasian crystal",
    "Eternal crystal",
    "Smouldering stone",
    "Jar of Souls",
  ],
  "Chaos Elemental": ["Dragon pickaxe"],
  "Chaos Fanatic": ["Odium shard 1", "Malediction shard 1"],
  "Commander Zilyana": [
    "Saradomin sword",
    "Saradomin's light",
    "Armadyl crossbow",
    "Saradomin hilt",
    shards,
  ],
  "Corporeal Beast": [
    "Spectral sigil",
    "Arcane sigil",
    "Elysian sigil",
    "Spirit shield",
    "Holy elixir",
    "Jar of Spirits",
  ],
  "Crazy archaeologist": ["Odium shard 2", "Malediction shard 2", "Fedora"],
  "Dagannoth Prime": ["Seers ring", "Dragon axe", "Mud battlestaff"],
  "Dagannoth Rex": ["Berserker ring", "Warrior ring", "Dragon axe"],
  "Dagannoth Supreme": ["Archers ring", "Dragon axe", "Seercull"],
  // The Grotesque Guardians' loot is from the last one to die.
  Dusk: guardians,
  "General Graardor": [
    "Bandos chestplate",
    "Bandos tassets",
    "Bandos boots",
    "Bandos hilt",
    shards,
  ],
  "Grotesque Guardians": guardians,
  "K'ril Tsutsaroth": [
    "Zamorakian spear",
    "Steam battlestaff",
    "Staff of the Dead",
    "Zamorak hilt",
    shards,
  ],
  "Kalphite Queen": [
    "Dragon chainbody",
    "Dragon 2h sword",
    "Dragon pickaxe",
    "Jar of Sand",
  ],
  "King Black Dragon": ["Dragon pickaxe", "Draconic visage", "Kbd heads"],
  Kraken: ["Trident of the Seas (full)", "Kraken tentacle", "Jar of Dirt"],
  "Kree'arra": [
    "Armadyl helmet",
    "Armadyl chestplate",
    "Armadyl chainskirt",
    "Armadyl hilt",
    shards,
  ],
  "Mad Angel": ["Hallowfell", "Jar of Light"],
  "Phantom Muspah": ["Venator shard", "Ancient icon"],
  "Phosani's Nightmare": [
    "Nightmare staff",
    "Inquisitor's great helm",
    "Inquisitor's hauberk",
    "Inquisitor's plateskirt",
    "Inquisitor's mace",
    "Eldritch orb",
    "Harmonised orb",
    "Volatile orb",
    "Jar of Dreams",
  ],
  Sarachnis: ["Sarachnis cudgel", "Jar of Eyes"],
  Scorpia: ["Odium shard 3", "Malediction shard 3"],
  "Shellbane gryphon": ["Belle's folly (tarnished)", "Jar of Feathers"],
  Skotizo: ["Dark claw", "Jar of Darkness"],
  Spindel: [
    "Fangs of Venenatis",
    "Treasonous ring",
    "Voidwaker gem",
    "Dragon pickaxe",
    "Dragon 2h sword",
  ],
  "Thermonuclear smoke devil": [
    "Occult necklace",
    "Smoke battlestaff",
    "Dragon chainbody",
    "Jar of Smoke",
  ],
  Vorkath: [
    "Dragonbone necklace",
    "Skeletal visage",
    "Draconic visage",
    "Jar of Decay",
  ],
  Zulrah: [
    "Tanzanite fang",
    "Magic fang",
    "Serpentine visage",
    "Tanzanite mutagen",
    "Magma mutagen",
    "Jar of Swamp",
  ],

  "Abyssal demon": ["Abyssal whip", "Abyssal dagger", "Abyssal head"],
  "Adamant dragon": ["Dragon limbs", "Dragon metal slice", "Draconic visage"],
  "Ancient Wyvern": ["Granite longsword", "Granite boots", "Wyvern visage"],
  "Brutal black dragon": ["Draconic visage"],
  "Brutal blue dragon": ["Draconic visage"],
  "Brutal red dragon": ["Draconic visage"],
  "Cave horror": ["Black mask (10)"],
  "Dark beast": ["Dark bow"],
  "Demonic gorilla": [
    "Zenyte shard",
    "Ballista limbs",
    "Ballista spring",
    "Light frame",
    "Heavy frame",
    "Monkey tail",
  ],
  "Deviant spectre": ["Mystic robe bottom (dark)"],
  "Dust devil": ["Dust battlestaff"],
  "Elder Chaos druid": [
    "Elder chaos hood",
    "Elder chaos top",
    "Elder chaos robe",
  ],
  "Frost dragon": ["Draconic visage"],
  Gargoyle: ["Granite maul", "Mystic robe top (dark)"],
  Kurask: [
    "Leaf-bladed sword",
    "Leaf-bladed battleaxe",
    "Mystic robe top (light)",
    "Kurask head",
  ],
  "Lava dragon": ["Draconic visage"],
  "Lizardman shaman": ["Dragon warhammer"],
  "Long-tailed Wyvern": ["Granite longsword", "Granite boots", "Wyvern visage"],
  "Mithril dragon": ["Dragon full helm", "Draconic visage"],
  "Rune dragon": ["Dragon limbs", "Dragon metal lump", "Draconic visage"],
  "Skeletal Wyvern": ["Granite legs", "Draconic visage"],
  "Smoke devil": ["Occult necklace", "Dragon chainbody"],
  "Spiritual mage": ["Dragon boots"],
  "Spitting Wyvern": ["Granite longsword", "Granite boots", "Wyvern visage"],
  "Sulphur Lizard": ["Mystic gloves (light)"],
  "Taloned Wyvern": ["Granite longsword", "Granite boots", "Wyvern visage"],
  "Tormented Demon": ["Burning claw", "Tormented synapse"],
  Turoth: ["Leaf-bladed sword", "Mystic robe bottom (light)"],
  "Vyrewatch Sentinel": ["Blood shard"],
  Waterfiend: ["Mist battlestaff"],
};

async function get<Schema extends z.ZodType>(url: string, schema: Schema) {
  // The wiki turns away default user agents.
  const response = await fetch(url, {
    headers: { "User-Agent": "drop-rate-list" },
  });
  if (!response.ok) throw Error(url + ": " + response.status);
  return schema.parse(await response.json());
}

const names = await get(
  "https://static.runelite.net/cache/item/names.json",
  z.record(z.string(), z.string()),
);
const byName = new Map<string, number[]>();
for (const [id, name] of Object.entries(names)) {
  const key = name.toLowerCase();
  byName.set(key, [...(byName.get(key) ?? []), Number(id)]);
}

/** What the wiki keeps of each line in a drop table. */
const lineSchema = z.object({
  "Dropped item": z.string(),
  "Drop Quantity": z.string(),
  Rarity: z.string(),
  "Alt Rarity": z.string().optional(),
  Approx: z.boolean().optional(),
  Rolls: z.number().optional(),
});
type Line = z.infer<typeof lineSchema>;
const answerSchema = z.object({
  bucket: z.array(z.object({ drop_json: z.string() })).optional(),
  error: z.string().optional(),
});
async function linesOf(page: string): Promise<Line[]> {
  const query = `bucket('dropsline').select('drop_json').where('page_name',${JSON.stringify(page)}).limit(500).run()`;
  const { bucket, error } = await get(
    "https://oldschool.runescape.wiki/api.php?" +
      new URLSearchParams({ action: "bucket", format: "json", query }),
    answerSchema,
  );
  if (!bucket?.length) throw Error(page + ": " + (error ?? "no drops"));
  return bucket.map(({ drop_json }) => lineSchema.parse(JSON.parse(drop_json)));
}

/** Finds an item's rate, and refuses any that luck cannot be told from. */
function rateOf(page: string, lines: Line[], item: string) {
  const own = lines.filter((line) => line["Dropped item"] === item);
  const rates = new Set(
    own.map((line) => {
      const rarity = /^([\d.]+)\/([\d.]+)$/.exec(
        line.Rarity.replaceAll(",", ""),
      );
      if (
        !rarity ||
        line["Alt Rarity"] ||
        line.Approx ||
        line["Drop Quantity"] !== "1"
      )
        throw Error(page + ": no fixed rate for " + item);
      return Number(rarity[2]) / Number(rarity[1]) + " " + (line.Rolls || 1);
    }),
  );
  // Monsters can have a table for each place they are in.
  if (rates.size !== 1)
    throw Error(page + ": " + rates.size + " rates for " + item);
  const [oneIn, rolls] = [...rates][0].split(" ").map(Number);
  const ids = byName.get(item.toLowerCase());
  if (!ids) throw Error(page + ": RuneLite has no item called " + item);
  return { oneIn, rolls, ids };
}

const rates: DropRates = {};
for (const [source, page] of Object.entries(sources)) {
  const { page: name = source, drops } = Array.isArray(page)
    ? { drops: page }
    : page;
  const lines = await linesOf(name);
  rates[source.toLowerCase()] = drops.map((drop) => {
    const items = typeof drop === "string" ? [drop] : drop.items;
    const found = items.map((item) => rateOf(name, lines, item));
    const [{ oneIn, rolls }] = found;
    if (found.some((other) => other.oneIn !== oneIn || other.rolls !== rolls))
      throw Error(name + ": different rates in " + items.join(", "));
    const rate: Rate = {
      name:
        typeof drop === "string" ? names[Math.min(...found[0].ids)] : drop.name,
      // Noted ones and other copies have the same name.
      ids: found.flatMap(({ ids }) => ids),
      oneIn: Number((oneIn / items.length).toFixed(3)),
      ...(rolls > 1 && { rolls }),
    };
    return rate;
  });
  // Goes easy on the wiki.
  await new Promise((resolve) => setTimeout(resolve, 200));
}

await writeFile(
  new URL("../src/features/loot/drop-rates.json", import.meta.url),
  await format(JSON.stringify(rates), { parser: "json" }),
);
console.log("Wrote " + Object.keys(rates).length + " sources");
