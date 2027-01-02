/**
 * Downloads what the planner has to know about every item, and writes it to
 * src/shared/item-facts.json. Run it with "npm run item-facts" after a game update.
 */
import { writeFileSync } from "node:fs";
import type { ItemData } from "../src/shared/item-facts.ts";

/** Item definitions from the game's own files. */
const gameItems = "https://chisel.weirdgloop.org/moid/data_files/itemsmin.js";
const wiki = "https://oldschool.runescape.wiki/api.php?";
const headers = { "User-Agent": "item-value-lookup" };

type GameItem = {
  id: number;
  name: string;
  tradeable: boolean;
  /** 1 when they share a slot. The other values do not. */
  stackable: number;
  /** The noted version of an item, or the item of a note. */
  notedId?: number;
  configName: string;
  params?: Record<string, number | string>;
};

/** Pairs of params: a skill, and the level in it that wearing an item takes. */
const needParams = [
  [434, 436],
  [435, 437],
  [191, 613],
  [579, 614],
  [610, 615],
  [611, 616],
  [612, 617],
];

/**
 * Copies that Last Man Standing and Castle Wars hand out. The files say they
 * can be traded, but they never leave the minigame.
 */
const minigameCopy = /^br_|_rune_replacement$/;

async function get(url: string) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw Error(`${response.status} from ${url}`);
  return response;
}

const script = await (await get(gameItems)).text();
const items: GameItem[] = JSON.parse(
  script.slice(script.indexOf("["), script.lastIndexOf("]") + 1),
);

// The game's files do not say where an item is worn in a way that can be read.
const slots = new Map<number, string>();
const pageSize = 5000;
for (let offset = 0, size = pageSize; size === pageSize; offset += pageSize) {
  const query =
    "bucket('infobox_bonuses')" +
    ".join('infobox_item','infobox_bonuses.page_name_sub','infobox_item.page_name_sub')" +
    ".select('infobox_item.item_id','infobox_bonuses.equipment_slot')" +
    `.limit(${pageSize}).offset(${offset}).run()`;
  const search = new URLSearchParams({
    action: "bucket",
    format: "json",
    query,
  });
  const { bucket, error } = (await (await get(wiki + search)).json()) as {
    bucket?: { [column: string]: string[] | string | undefined }[];
    error?: string;
  };
  if (!bucket) throw Error(error ?? "The wiki sent nothing");
  for (const row of bucket) {
    const slot = row["infobox_bonuses.equipment_slot"];
    if (typeof slot !== "string") continue;
    for (const id of row["infobox_item.item_id"] ?? [])
      slots.set(Number(id), slot.toLowerCase());
  }
  size = bucket.length;
}

const data: ItemData = {
  updated: new Date().toISOString().slice(0, 10),
  items: {},
  notes: [],
};
for (const { id, name, tradeable, stackable, notedId, configName, params } of [
  ...items,
].sort((a, b) => a.id - b.id)) {
  if (configName?.startsWith("cert_")) {
    if (notedId) data.notes.push([id, notedId]);
    continue;
  }
  if (!name || name.toLowerCase() === "null") continue;
  const flags =
    (tradeable && !minigameCopy.test(configName) ? "t" : "") +
    (stackable === 1 ? "s" : "");
  const slot = slots.get(id);
  const needs = needParams.flatMap(([skill, level]) => {
    const at = params?.[level];
    // Level 1 is no requirement. A pair without a skill is Attack, which is 0.
    return typeof at === "number" && at > 1
      ? [[Number(params?.[skill] ?? 0), at] as [number, number]]
      : [];
  });
  data.items[id] = needs.length
    ? [name, flags, slot ?? "", needs]
    : slot
      ? [name, flags, slot]
      : flags
        ? [name, flags]
        : [name];
}

// One item a line, so that an update shows which ones changed.
const lines = Object.entries(data.items).map(
  ([id, item]) => `"${id}":${JSON.stringify(item)}`,
);
writeFileSync(
  new URL("../src/shared/item-facts.json", import.meta.url),
  `{"updated":"${data.updated}",\n"notes":${JSON.stringify(data.notes)},\n"items":{\n${lines.join(",\n")}\n}}\n`,
);
console.log(
  `${lines.length} items, ${data.notes.length} notes, ${slots.size} slots`,
);
