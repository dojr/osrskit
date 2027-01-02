/**
 * Downloads what items can be used up for, and writes it to
 * src/features/planner/prep-facts.json. Run it with "npm run prep-facts" after
 * "npm run item-facts", as it only keeps items that are in there.
 */
import { writeFileSync } from "node:fs";
import type { PrepData } from "../src/features/planner/uses.ts";
import { skills, type Skill } from "@osrskit/game-data/item-facts";
import { items } from "@osrskit/game-data/items";

const wiki = "https://oldschool.runescape.wiki/api.php?";
const headers = { "User-Agent": "item-value-lookup" };

async function ask<T>(parameters: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ format: "json", ...parameters });
  const response = await fetch(wiki + query, { headers });
  if (!response.ok) throw Error(`${response.status} from the wiki`);
  return (await response.json()) as T;
}

/** Every row of one of the wiki's data tables. */
async function rows(table: string, columns: string[]) {
  const all: Record<string, string | undefined>[] = [];
  const pageSize = 5000;
  for (;;) {
    const query =
      `bucket('${table}').select(${columns.map((name) => `'${name}'`).join()})` +
      `.limit(${pageSize}).offset(${all.length}).run()`;
    const { bucket, error } = await ask<{
      bucket?: typeof all;
      error?: string;
    }>({ action: "bucket", query });
    if (!bucket) throw Error(error ?? "The wiki sent nothing");
    all.push(...bucket);
    if (bucket.length < pageSize) return all;
  }
}

/** The source of every page that uses a template. */
async function pagesWith(template: string) {
  type Page = {
    title: string;
    revisions?: { slots: { main: { "*": string } } }[];
  };
  const pages: { title: string; text: string }[] = [];
  let next: Record<string, string> | undefined = {};
  while (next) {
    const answer: {
      query?: { pages: Record<string, Page> };
      continue?: Record<string, string>;
    } = await ask({
      action: "query",
      generator: "embeddedin",
      geititle: "Template:" + template,
      geinamespace: "0",
      geilimit: "50",
      prop: "revisions",
      rvprop: "content",
      rvslots: "main",
      ...next,
    });
    for (const { title, revisions } of Object.values(answer.query?.pages ?? {}))
      if (revisions) pages.push({ title, text: revisions[0].slots.main["*"] });
    next = answer.continue;
  }
  return pages;
}

/** What a template is given each time that it is on a page. */
function given(text: string, template: string) {
  const uses: Record<string, string>[] = [];
  const start = new RegExp(`\\{\\{${template}\\s*\\|`, "gi");
  for (const { index, 0: opening } of text.matchAll(start)) {
    let depth = 1;
    let part = "";
    const parts: string[] = [];
    for (let at = index + opening.length; at < text.length; at++) {
      const pair = text.slice(at, at + 2);
      if (pair === "{{" || pair === "[[") depth++;
      if (pair === "}}" || pair === "]]") depth--;
      if (!depth) break;
      if (["{{", "[[", "}}", "]]"].includes(pair)) {
        part += pair;
        at++;
      } else if (text[at] === "|" && depth === 1) {
        parts.push(part);
        part = "";
      } else part += text[at];
    }
    uses.push(
      Object.fromEntries(
        [...parts, part].flatMap((entry) => {
          const equals = entry.indexOf("=");
          return equals < 0
            ? []
            : [[entry.slice(0, equals).trim(), entry.slice(equals + 1).trim()]];
        }),
      ),
    );
  }
  return uses;
}

/** NaN for "Varies" and the like, so that it is not taken for nothing. */
const number = (text = "") => {
  const plain = text.replaceAll(",", "").trim();
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : NaN;
};
/** The first item that is linked or drawn in some source. */
const itemIn = (text = "") => {
  const name = /\{\{plink[a-z]*\|([^|}]+)|\[\[([^|\]]+)/i.exec(text);
  return items.find((name?.[1] ?? name?.[2] ?? "").trim());
};
const skillIndex = (name: string) =>
  skills.findIndex((skill) => skill.toLowerCase() === name.toLowerCase());

// ---------- Recipes ----------

/**
 * Making something out of an item is a way to use it up in these. Construction
 * and Sailing build things that are no items, and spells are left out.
 */
const making = new Set<Skill>([
  "Cooking",
  "Crafting",
  "Farming",
  "Firemaking",
  "Fletching",
  "Herblore",
  "Prayer",
  "Runecraft",
  "Smithing",
]);
type Recipe = {
  ticks?: string;
  facilities?: string;
  materials?: { name: string; quantity: string }[];
  skills?: { name: string; level: string; experience: string }[];
  output?: { name: string; quantity: string };
};
const recipes: PrepData["recipes"] = [];
const seen = new Set<string>();
for (const { page_name: page = "", production_json: json } of await rows(
  "recipe",
  ["page_name", "production_json"],
)) {
  if (!json || /corrupted|gauntlet|chambers of xeric/i.test(page + json))
    continue;
  const {
    ticks,
    facilities,
    materials,
    skills: takes,
    output,
  } = JSON.parse(json) as Recipe;
  const made = output && items.find(output.name);
  if (!made || !materials?.length || !takes?.length) continue;
  if (/^burnt /i.test(made.name)) continue;
  const needs = takes.map(({ name, level, experience }) => [
    skillIndex(name),
    number(level),
    number(experience),
  ]);
  if (!needs.every(([skill]) => making.has(skills[skill]))) continue;
  const used = materials.map(({ name, quantity }) => [
    items.find(name)?.id ?? NaN,
    number(quantity),
  ]);
  // It has one for every essence, but one is enough for a whole inventory.
  if (materials.some(({ name }) => / talisman$/.test(name))) continue;
  const makes = number(output.quantity);
  if ([makes, ...needs.flat(), ...used.flat()].some(Number.isNaN)) continue;
  // A material of the same kind that comes back is only a tool.
  if (used.some(([id]) => id === made.id)) continue;
  const row: PrepData["recipes"][number] = [
    made.id,
    makes,
    number(ticks) >= 0 ? number(ticks) : null,
    used as [number, number][],
    needs as [number, number, number][],
    ...((facilities ? [facilities] : []) as [string?]),
  ];
  const key = JSON.stringify(row);
  if (!seen.has(key)) recipes.push(row);
  seen.add(key);
}

// ---------- Seeds ----------

/** "80 min (4x20 min)" and "10 hours" in minutes. */
function minutesIn(text = "") {
  const [, amount, unit] = /([\d,.]+)\s*(h|m)/i.exec(text) ?? [];
  return number(amount) * (unit?.toLowerCase() === "h" ? 60 : 1);
}
/** Without the few that the wiki links to in another way. */
const patchNames: Record<string, string> = {
  allotment: "allotment patch",
  "special patches#special tree patches": "hardwood tree patch",
};
/** Only for a quest or a minigame, so not for what someone still carries. */
const notForRuns = new Set(["garden of tranquillity", "tithe farm"]);
const singular = (name = "") => name.toLowerCase().replace(/s$/, "");
const farming = await pagesWith("Farming info");
const yields = new Map(
  farming
    .flatMap(({ text }) => given(text, "Farming yield calculator"))
    .map(({ name, low, high }): [string, [number, number]] => [
      singular(name),
      [number(low), number(high)],
    ])
    .filter(([, chance]) => !chance.some(Number.isNaN)),
);
const plants = new Map<number, PrepData["plants"][number]>();
for (const info of farming.flatMap(({ text }) => given(text, "Farming info"))) {
  const seed = itemIn(info.seed);
  const linked = /\[\[([^|\]]+)/.exec(info.patch ?? "")?.[1].toLowerCase();
  const patch = linked && (patchNames[linked] ?? linked);
  const level = number(info.level);
  const minutes = minutesIn(info.time);
  if (!seed || !patch || !level || !minutes || notForRuns.has(patch)) {
    console.log("Left out:", info.name);
    continue;
  }
  // "3+" is for each life of the plant. Others give a fixed amount, or keep
  // giving, and only their experience counts.
  const crop = info.yield?.startsWith("3+") ? itemIn(info.crop) : undefined;
  // Trees are planted as saplings, which players carry as well.
  const sapling = items.find(
    (seed.name === "Acorn" ? "Oak" : seed.name.replace(/( tree)? seed$/, "")) +
      " sapling",
  );
  for (const { id } of [seed, ...(sapling ? [sapling] : [])])
    plants.set(id, [
      id,
      patch,
      level,
      number(info.seedsper) || 1,
      minutes,
      [
        number(info.plantxp) || 0,
        number(info.checkxp) || 0,
        number(info.harvestxp) || 0,
      ],
      crop?.id ?? null,
      crop ? (yields.get(singular(info.name)) ?? null) : null,
    ]);
}

// ---------- Prayer ----------

const offers: PrepData["offers"] = [];
for (const { title, text } of await pagesWith("Prayer info"))
  for (const { name, level, xp, type } of given(text, "Prayer info")) {
    const item = items.find(name ?? title);
    if (!item || !/^(bone|ash|ashes)$/i.test(type ?? "") || !number(xp)) {
      if (item) console.log("No offering:", title, type, xp);
      continue;
    }
    if (!offers.some(([id]) => id === item.id))
      offers.push([
        item.id,
        /^ash/i.test(type) ? "scatter" : "bury",
        number(level) || 1,
        number(xp),
      ]);
  }
const heads = await ask<{ parse: { wikitext: { "*": string } } }>({
  action: "parse",
  page: "Ensouled head",
  prop: "wikitext",
});
for (const row of heads.parse.wikitext["*"].split("\n|-")) {
  const head = /\{\{plinkt\|(Ensouled [^|}]+)/.exec(row);
  const item = head && items.find(head[1]);
  const [, magic, , , prayer] =
    /\|(\d+)\|\|([\d.]+)\|\|(\d+)\|\|([\d,]+)/.exec(row) ?? [];
  const runes = /\{\{RuneReq\|([^}]+)\}\}/.exec(row)?.[1];
  if (!item || !magic || !runes) continue;
  offers.push([
    item.id,
    "reanimate",
    number(magic),
    number(prayer),
    runes.split("|").map((rune) => {
      const [name, quantity] = rune.split("=");
      return [items.find(name.trim() + " rune")!.id, number(quantity)];
    }),
  ]);
}

// ---------- Shops ----------

const wanted = new Set(
  recipes.flatMap(([, , , used]) => used.map(([id]) => id)),
);
const prices = new Map<number, number>();
for (const shop of await rows("storeline", [
  "sold_item",
  "store_currency",
  "store_sell_price",
  "store_stock",
])) {
  const id = items.find(shop.sold_item ?? "")?.id;
  const price = number(shop.store_sell_price);
  // Without stock of its own it only sells what players brought.
  if (!id || !wanted.has(id) || shop.store_currency !== "Coins") continue;
  // Some have a price in the billions for what they never sell.
  if (!price || price > 1_000_000 || shop.store_stock === "0") continue;
  prices.set(id, Math.min(price, prices.get(id) ?? Infinity));
}

// ---------- Runecraft ----------

/** Trips to the altar for each rune. The slowest way is what most can do. */
const altars = new Map<number, number>();
for (const { title, text } of await pagesWith("Mmgtable")) {
  if (!/\/Crafting .*\brunes\b/.test(title)) continue;
  const trips = number(/^\|\s*kph\s*=\s*(\S+)/m.exec(text)?.[1]);
  const perTrip = /^\|\s*kph name\s*=\s*(trips|laps|runs) per hour/im.test(
    text,
  );
  const essence = /^\|\s*Input\d\s*=\s*Pure essence/m.test(text);
  const rune = items.find(
    /^\|\s*Output1\s*=\s*(.+)/m.exec(text)?.[1].trim() ?? "",
  );
  if (!trips || !perTrip || !essence || !rune) {
    console.log("No trips:", title);
    continue;
  }
  altars.set(rune.id, Math.min(trips, altars.get(rune.id) ?? Infinity));
}

/** From which level an essence makes 2, 3 and so on of a rune. */
const multiples: PrepData["multiples"] = [];
const runecraft = await ask<{ parse: { wikitext: { "*": string } } }>({
  action: "parse",
  page: "Runecraft",
  prop: "wikitext",
});
const [, table = ""] =
  /==\s*Multiple runes\s*==([^]*?)\n\|\}/.exec(runecraft.parse.wikitext["*"]) ??
  [];
for (const row of table.split("\n|-")) {
  const rune = itemIn(row);
  // Some have a note behind the level.
  const [, ...levels] = (/\n\|(\d+\|\|.+)/.exec(row)?.[1] ?? "")
    .split("||")
    .map((level) => parseInt(level));
  const reached = levels.filter((level) => level <= 99);
  if (rune && reached.length) multiples.push([rune.id, reached]);
}
if (!multiples.length) throw Error("The wiki has no table of multiple runes");

const lines = (list: unknown[]) =>
  "[\n" + list.map((row) => JSON.stringify(row)).join(",\n") + "\n]";
const byId = (a: { 0: number }, b: { 0: number }) => a[0] - b[0];
writeFileSync(
  new URL("../src/features/planner/prep-facts.json", import.meta.url),
  `{"updated":"${new Date().toISOString().slice(0, 10)}",
"recipes":${lines(recipes.toSorted(byId))},
"plants":${lines([...plants.values()].toSorted(byId))},
"offers":${lines(offers.toSorted(byId))},
"shops":${lines([...prices].toSorted(byId))},
"altars":${lines([...altars].toSorted(byId))},
"multiples":${lines(multiples.toSorted(byId))}}\n`,
);
console.log(
  `${recipes.length} recipes, ${plants.size} seeds, ${offers.length} offerings, ${prices.size} shop prices and ${altars.size} runes`,
);
