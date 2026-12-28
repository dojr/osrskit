import type { Item } from "../storage/data";
import { alphabetical, totalValue, type Valuation } from "../storage/log-sort";
import { combine, type Source } from "./loot-data";
import type { ItemInfo } from "../../shared/prices";

// Names as RuneLite gives them to loot, which can differ from the hiscores.
// Raids, chests and other fights with bosses are not monsters to RuneLite.
const bosses = new Set(
  `Abyssal Sire|Akkha|Alchemical Hydra|Amoxliatl|Araxxor|Artio|Ba-Ba|Barrows
Branda the Fire Queen|Brutus|Bryophyta|Bryophyta (Chest)|Callisto|Calvar'ion
Cerberus|Chambers of Xeric|Chaos Elemental|Chaos Fanatic|Commander Zilyana
Corporeal Beast|Corrupted Hunllef|Crazy archaeologist|Crystalline Hunllef
Dagannoth Prime|Dagannoth Rex|Dagannoth Supreme|Deranged archaeologist|Derwen
Doom of Mokhaiotl|Duke Sucellus|Dusk|Eldric the Ice King|Fortis Colosseum
Fractured Archive|General Graardor|Giant Mole|Grotesque Guardians|Hespori
Justiciar Zachariah|K'ril Tsutsaroth|Kalphite Queen|Kephri|King Black Dragon
Kraken|Kree'arra|Lunar Chest|Mad Angel|Maggot King|Nex|Nylocas Vasilias|Obor
Pestilent Bloat|Phantom Muspah|Phosani's Nightmare|Porazdir|Sarachnis|Scorpia
Scurrius|Shellbane gryphon|Skotizo|Sotetseg|Spindel|The Corrupted Gauntlet
The Fractured Archive|The Gauntlet|The Hueycoatl|The Leviathan
The Maiden of Sugadinti|The Mimic|The Nightmare|The Whisperer
Theatre of Blood|Thermonuclear smoke devil|Tombs of Amascut|Tumeken's Warden
TzKal-Zuk|TzTok-Jad|Vardorvis|Venenatis|Verzik Vitur|Vet'ion|Vet'ion Reborn
Vorkath|Xarpus|Yama|Zalcano|Zebak|Zulrah`
    .toLowerCase()
    .split(/[|\n]/),
);

export const lootTabs = {
  bosses: { label: "Bosses", count: "Kills" },
  monsters: { label: "Monsters", count: "Kills" },
  clues: { label: "Clues", count: "Opened" },
  activities: { label: "Chests & activities", count: "Times looted" },
  pickpocketing: { label: "Pickpocketing", count: "Pickpockets" },
  players: { label: "Players", count: "Kills" },
};
export type LootTab = keyof typeof lootTabs;

function tabOf({ type, name }: Source): LootTab {
  if (type === "PICKPOCKET") return "pickpocketing";
  if (type === "PLAYER") return "players";
  if (bosses.has(name.toLowerCase())) return "bosses";
  if (type === "NPC") return "monsters";
  return name.startsWith("Clue Scroll") ? "clues" : "activities";
}

/** Everything a source gave, ready to show. */
export type LootEntry = ReturnType<typeof lootEntry>;
export type FindItem = (id: number) => ItemInfo;

/** Stacks of loot, with noted items and others that look the same as one. */
export function lootItems(
  stacks: [number, number][],
  place: string,
  find: FindItem,
) {
  const items = new Map<string, Item>();
  for (const [id, quantity] of stacks) {
    const [name, price, alch] = find(id);
    const key = [name, price, alch].join("/");
    const item = items.get(key);
    if (item) {
      item.quantity += quantity;
      // Notes come after the item they are for, which has the better icon.
      if (id < Number(item.item_id)) item.item_id = String(id);
    } else
      items.set(key, {
        category: "loot",
        storage: place,
        item_id: String(id),
        item_name: name,
        noted: "",
        quantity,
        updated: "",
        price,
        alch,
      });
  }
  return [...items.values()];
}

export function lootEntry(source: Source, find: FindItem) {
  const { items, ...totals } = combine(source);
  return {
    source,
    id: source.key.slice(source.character.length + 1),
    name: source.name,
    tab: tabOf(source),
    ...totals,
    stacks: items,
    items: lootItems(items, source.name, find),
  };
}

export const lootSorts = [
  { value: "value", label: "Value" },
  { value: "kills", label: "Kills" },
  { value: "recent", label: "Recent" },
  { value: "name", label: "Name" },
] as const;
export type LootSort = (typeof lootSorts)[number]["value"];

export function sortEntries(
  entries: LootEntry[],
  sort: LootSort,
  by: Valuation,
) {
  const byName = (a: LootEntry, b: LootEntry) =>
    alphabetical.compare(a.name, b.name);
  if (sort === "name") return entries.toSorted(byName);
  const rank = new Map(
    entries.map((entry) => [
      entry,
      sort === "kills"
        ? entry.kills
        : sort === "recent"
          ? entry.last
          : totalValue(entry.items, by),
    ]),
  );
  return entries.toSorted(
    (a, b) => rank.get(b)! - rank.get(a)! || byName(a, b),
  );
}

const clueTiers = ["beginner", "easy", "medium", "hard", "elite", "master"];
/** Clues from the easiest to the hardest, such as "Clue Scroll (Easy)". */
export function sortClues(entries: LootEntry[]) {
  const tier = ({ name }: LootEntry) => {
    const i = clueTiers.indexOf(/\((.+)\)/.exec(name)?.[1].toLowerCase() ?? "");
    return i < 0 ? clueTiers.length : i;
  };
  return entries.toSorted((a, b) => tier(a) - tier(b));
}

export type Bar = { label: string; kills: number };
const dayMs = 86_400_000;
const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
const dayLabel = dateFormat({ dateStyle: "medium" });
const monthLabel = dateFormat({ month: "short", year: "numeric" });

/** Kills by day, week or month, whichever fits the time they span. */
export function killBars(days: [number, number][]): Bar[] {
  if (!days.length) return [];
  const numbers = days.map(([day]) => day);
  const first = Math.min(...numbers);
  const last = Math.max(...numbers);
  const span = last - first + 1;
  const monthOf = (day: number) => {
    const date = new Date(day * dayMs);
    return date.getUTCFullYear() * 12 + date.getUTCMonth();
  };
  // 1970 started on a Thursday, so this puts Mondays first.
  const weekOf = (day: number) => Math.floor((day + 3) / 7);
  const [bucket, label] =
    span <= 31
      ? [(day: number) => day, (at: number) => dayLabel.format(at * dayMs)]
      : span <= 217
        ? [
            weekOf,
            (at: number) =>
              "Week of " + dayLabel.format(Math.max(at * 7 - 3, 0) * dayMs),
          ]
        : [
            monthOf,
            (at: number) => monthLabel.format(Date.UTC(1970, at - 23640)),
          ];
  const counts = new Map<number, number>();
  for (const [day, kills] of days)
    counts.set(bucket(day), (counts.get(bucket(day)) ?? 0) + kills);
  const start = bucket(first);
  // Kept when empty, so breaks show as gaps.
  return Array.from({ length: bucket(last) - start + 1 }, (_, i) => ({
    label: label(start + i),
    kills: counts.get(start + i) ?? 0,
  }));
}
