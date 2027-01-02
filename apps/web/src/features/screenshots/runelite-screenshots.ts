// What RuneLite's own screenshots are of, going by the names it gives them in
// its ScreenshotPlugin: screenshots/<name>[-<mode>]/<category>/<event> <time>.png

import type { ShotKind, UploadKind } from "./shot-kinds.ts";

/** A picture in the chosen folder. */
export type FoundFile = {
  /** From the chosen folder to the file. */
  path: string[];
  read: () => Promise<File>;
};
export type ShotEvent = {
  kind: ShotKind;
  title: string;
  number: number | null;
  value: number | null;
  /** On the player's own clock, such as "2026-12-02T11:46:28". */
  taken: string;
};
export type Shot = ShotEvent & {
  kind: UploadKind;
  id: string;
  /** Whose folder it is in, such as "Zezima" or "Zezima-Deadman". */
  folder: string;
  read: FoundFile["read"];
};

/** The folders that RuneLite sorts them into, with what it is that they show. */
const categories: Record<string, UploadKind> = {
  Levels: "level",
  Quests: "quest",
  Deaths: "death",
  Pets: "pet",
  "Collection Log": "collection",
  "Combat Achievements": "combat-task",
  "League Tasks": "league-task",
  "Boss Kills": "boss",
  "Chest Loot": "chest",
  "Wilderness Loot Chest": "chest",
  "Clue Scroll Rewards": "clue",
  "Valuable Drops": "drop",
  "Untradeable Drops": "drop",
  "Kingdom Rewards": "kingdom",
  "PvP Kills": "other",
  Duels: "other",
  "BA High Gambles": "other",
};
export const isCategory = (folder: string) => Object.hasOwn(categories, folder);

const fileName =
  /^(.*?) ?(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))_([01]\d|2[0-3])-([0-5]\d)-([0-5]\d)(?:\(\d+\))?\.png$/;
const count = (text: string) => Number(text.replaceAll(",", ""));

type What = { title: string; number?: number; value?: number };
/** What the name says it is of. Nothing for what is not the player's own. */
function whatIs(kind: UploadKind, name: string): What | undefined {
  let found: RegExpExecArray | null;
  switch (kind) {
    case "death":
      // Others have their name after it.
      return name === "Death" || name === "Doom Death"
        ? { title: name }
        : undefined;
    case "quest":
    case "collection":
    case "combat-task":
    case "league-task":
      found =
        /^(?:Quest|Collection log |Combat task |League task )\((.+)\)$/.exec(
          name,
        );
      return found ? { title: found[1] } : undefined;
    case "level":
    case "boss":
    case "clue":
      found = /^(.+?) ?\(([\d,]+)\)$/.exec(name);
      return found
        ? {
            // It writes "combat" for the combat level.
            title: found[1][0].toUpperCase() + found[1].slice(1),
            number: count(found[2]),
          }
        : undefined;
    case "drop":
      found =
        /^(?:Valuable|Untradeable) drop (?:([\d,]+) x )?(.+?)(?: \(([\d,]+) coins\))?$/.exec(
          name,
        );
      return found
        ? {
            title: found[2],
            number: count(found[1] ?? "1"),
            value: found[3] ? count(found[3]) : undefined,
          }
        : undefined;
    case "kingdom":
      return { title: "Kingdom rewards" };
    default:
      return name ? { title: name } : undefined;
  }
}

/** Finds those that RuneLite took, the latest first. Leaves out all others. */
export function readShots(files: FoundFile[]) {
  const shots: Shot[] = [];
  const manual: Shot[] = [];
  const folders = new Set<string>();
  for (const { path, read } of files) {
    const name = fileName.exec(path.at(-1) ?? "");
    if (!name) continue;
    const category = path.at(-2) ?? "";
    const sorted = isCategory(category);
    // Those that the player took are not in any category.
    const folder = path.at(sorted ? -3 : -2);
    if (!folder) continue;
    const kind = sorted ? categories[category] : "manual";
    const what = sorted ? whatIs(kind, name[1]) : { title: name[1] };
    if (!what) continue;
    if (sorted) folders.add(folder);
    (sorted ? shots : manual).push({
      id: path.join("/"),
      folder,
      read,
      kind,
      title: what.title.slice(0, 120),
      number: what.number ?? null,
      value: what.value ?? null,
      taken: `${name[2]}T${name[3]}:${name[4]}:${name[5]}`,
    });
  }
  // Any folder can have files that are only named by the time.
  shots.push(...manual.filter(({ folder }) => folders.has(folder)));
  return shots.sort((a, b) => (a.taken < b.taken ? 1 : -1));
}

/**
 * What the character of a folder is called here. RuneLite adds the special world
 * they were in after a hyphen, which names can have as well.
 */
export function folderCharacter(folder: string) {
  if (folder.length <= 12) return folder;
  const mode = /^(.{1,12}?)-(.+)$/.exec(folder);
  return mode ? `${mode[1]} (${mode[2]})` : folder;
}

// The longest and hardest, as RuneLite spells them.
const bigQuests = [
  "Desert Treasure II",
  "Dragon Slayer II",
  "Monkey Madness II",
  "Song of the Elves",
  "The Blood Moon Rises",
  "The Final Dawn",
  "While Guthix Sleeps",
];
const capes = /^(fire cape|infernal cape|dizana's quiver)/i;
const capeBosses = ["TzTok-Jad", "TzKal-Zuk", "Sol Heredit"];
/** From here on, it is suggested without asking. */
const worthy = 50;
const millions = (value: number) =>
  // 1M is 50, 10M is 70 and 100M is 90.
  value >= 1_000_000 ? Math.min(95, 50 + 20 * Math.log10(value / 1e6)) : 0;

/** How much someone would want to keep it, up to 100. */
export function worth(
  { kind, title, number, value }: ShotEvent,
  price: PriceOf,
) {
  switch (kind) {
    case "pet":
      return 100;
    case "level":
      if (title === "Combat") return number === 126 ? 97 : 0;
      return number === 99 ? 90 : 0;
    case "collection":
      return capes.test(title) ? 98 : millions(price(title) ?? 0);
    case "boss":
      return capeBosses.includes(title) && number === 1 ? 96 : 0;
    case "drop":
      return millions(value ?? 0);
    case "quest":
      return title === "Recipe for Disaster" ||
        bigQuests.some((quest) => title.startsWith(quest))
        ? 80
        : 0;
    default:
      return 0;
  }
}

/** What one of an item is worth, if that is known. */
export type PriceOf = (name: string) => number | undefined;

/** The ones most worth keeping, the best first, without near duplicates. */
export function suggestShots(shots: Shot[], price: PriceOf) {
  const kept: Shot[] = [];
  const times: number[] = [];
  const ranked = shots
    .map((shot) => ({ shot, score: worth(shot, price) }))
    .filter(({ score }) => score >= worthy)
    .sort((a, b) => b.score - a.score);
  for (const { shot } of ranked) {
    const time = Date.parse(shot.taken + "Z");
    // A drop that is new in the collection log is taken for both.
    if (times.some((other) => Math.abs(other - time) <= 10_000)) continue;
    times.push(time);
    kept.push(shot);
  }
  return kept;
}
