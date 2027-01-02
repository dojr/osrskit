/**
 * Reads what Dude, Where's My Stuff? keeps in RuneLite's own profile file. That
 * is everything it knows about each character, also deathpiles and their time
 * left, without having to export it. It is rewritten as storage.json, like its
 * CSV is in dwms.ts.
 * https://github.com/Thource/dude-wheres-my-stuff
 */
import storages from "./dwms-storages.json" with { type: "json" };
import type { Export } from "./export-file";
import type { ItemBook } from "@osrskit/game-data/item-facts";
import { profileMode, readProfileFile } from "../../shared/runelite-profile.ts";

type Container = Export["containers"][number];
type Item = Container["items"][number];

export type SavedCharacter = {
  accountHash: string;
  /** Whether it is an Ultimate Ironman. Not set if the plugin has not seen. */
  ultimate?: boolean;
  export: Export;
};

/**
 * Where each setting is listed on the site. Most are lists of items. Those with
 * an order only have the quantities, and that is what each one is: the ID of an
 * item, or the name of a counter.
 */
const places = storages as Record<
  string,
  { name: string; order?: (number | string)[] }
>;

const deathbanks: Record<string, string> = {
  VOLCANIC_MINE: "Volcanic Mine",
  GUARDIANS: "Grotesque Guardians",
  VORKATH: "Vorkath",
  QUEST_DS2: "Dragon Slayer II",
  QUEST_ATOH: "A Taste of Hope",
  TOB: "Theatre of Blood",
  HYDRA: "Alchemical Hydra",
  HESPORI: "Hespori",
  MIMIC: "The Mimic",
  QUEST_SOTE: "Song of the Elves",
  QUEST_SOTE2: "Song of the Elves",
  QUEST_TFE: "The Fremennik Exiles",
  NIGHTMARE: "The Nightmare",
  PHOSANI: "Phosani's Nightmare",
  SEPULCHRE: "Hallowed Sepulchre",
  QUEST_SOTF: "Sins of the Father",
  ZULRAH: "Zulrah",
  NEX: "Nex",
};

const ultimateIronman = 2;
const never = "-1";
const ticksPerMinute = 100;

/** What the Tool Leprechaun's fields after the quantities stand for. */
const magicSecateurs = 7409;
const filledBottomlessBucket = 22997;
const wateringCans = [
  5331, 5333, 5334, 5335, 5336, 5337, 5338, 5339, 5340, 13353,
];

/** The tools a Tool Leprechaun has. Some come in several kinds. */
function leprechaunTools(order: (number | string)[], fields: string[]) {
  const [, secateurs, can, , charges] = fields.map(Number);
  return order
    .with(3, secateurs === 1 ? magicSecateurs : order[3])
    .with(4, wateringCans[can - 1] ?? order[4])
    .with(7, charges > 0 ? filledBottomlessBucket : order[7]);
}

function item(id: number, quantity: number, items: ItemBook): Item {
  const known = items.get(id);
  return {
    id,
    name: known?.name ?? `Unknown item ${id}`,
    noted: known?.noted ?? false,
    quantity,
  };
}

/** Joins the ones that do not stack in the game, as storage.json does. */
function joined(list: Item[]) {
  const result: Item[] = [];
  for (const next of list) {
    const same = result.find(
      ({ id, name }) => id === next.id && name === next.name,
    );
    if (same) same.quantity += next.quantity;
    else result.push({ ...next });
  }
  return result;
}

/** Items saved as "4151x1,-1x1". The ones with -1 are empty slots. */
function pairs(text: string, items: ItemBook) {
  return joined(
    text.split(",").flatMap((pair) => {
      const [id, quantity] = pair.split("x").map(Number);
      return id > 0 && quantity > 0 ? [item(id, quantity, items)] : [];
    }),
  );
}

function quantities(
  text: string,
  order: (number | string)[],
  items: ItemBook,
): Item[] {
  return joined(
    text.split(",").flatMap((amount, i) => {
      const quantity = Number(amount);
      const kind = order[i];
      if (!(quantity > 0) || kind === undefined) return [];
      return [
        typeof kind === "number"
          ? item(kind, quantity, items)
          : { id: 0, name: kind, noted: false, quantity },
      ];
    }),
  );
}

/** Splits off when it was last seen, which some of them do not have. */
function timed(value: string) {
  const [, time, rest] = /^(?:(-1|0|\d{12,});)?(.*)$/s.exec(value)!;
  const seen = Number(time ?? 0) > 0;
  return {
    observed: time === undefined || seen,
    ...(seen && { updatedAt: new Date(Number(time)).toISOString() }),
    fields: rest.split(";"),
  };
}

function deathbank(value: string, items: ItemBook): Container | undefined {
  const { fields, ...seen } = timed(value);
  const [list, , locked, lostAt, kind] = fields;
  if (lostAt !== never) return;
  const type = deathbanks[kind] ?? "Unknown Deathbank";
  const isLocked = locked === "true";
  return {
    category: "death",
    name: `Deathbank (${type}${isLocked ? " - Locked" : ""})`,
    ...seen,
    deathbank: { type, locked: isLocked },
    items: pairs(list, items),
  };
}

/** A pile on the ground, or the grave of someone who is not an Ultimate. */
function pile(
  kind: string,
  value: string,
  minutesPlayed: number | undefined,
  items: ItemBook,
): Container | undefined {
  const [list, , place, usesPlayTime, expiry, expiredAt] = value.split(";");
  if (expiredAt !== never) return;
  // It counts either in minutes the account has been played, or in game ticks
  // that are left.
  const minutesLeft =
    usesPlayTime !== "true"
      ? Number(expiry) / ticksPerMinute
      : minutesPlayed === undefined
        ? undefined
        : Number(expiry) - minutesPlayed;
  const [x, y] = place.split(",");
  return {
    category: "death",
    name: kind === "grave" ? "Gravestone" : `Deathpile (${x}, ${y})`,
    observed: true,
    ...(kind === "deathpile" && {
      deathpile: {
        ...(minutesLeft !== undefined && {
          minutesLeft: Math.max(0, Math.floor(minutesLeft)),
        }),
      },
    }),
    items: pairs(list, items),
  };
}

function container(
  key: string,
  value: string,
  minutesPlayed: number | undefined,
  items: ItemBook,
): Container | undefined {
  const [category, name, id] = key.split(".");
  if (category === "death")
    return name === "deathbank"
      ? deathbank(value, items)
      : id !== undefined
        ? pile(name, value, minutesPlayed, items)
        : undefined;
  const { fields, ...seen } = timed(value);
  if (category === "stash")
    return {
      category,
      name: "STASH #" + name,
      ...seen,
      items: pairs(fields[0], items),
    };
  if (category === "sailing")
    return {
      category,
      name:
        "Sailing " +
        (name === "lostBoat"
          ? "Lost boat"
          : name.replace(/^boat(\d+)$/, "Boat $1")),
      ...seen,
      items: pairs(fields[0], items),
    };
  const place = places[key];
  if (!place) return;
  const order =
    place.order && key === "world.leprechaun"
      ? leprechaunTools(place.order, fields)
      : place.order;
  return {
    // The bank is on its own page of the site.
    category: key === "world.bank" ? "bank" : category,
    name: place.name,
    ...seen,
    items: order
      ? quantities(fields[0], order, items)
      : pairs(fields[0], items),
  };
}

/** Whether a RuneLite profile file has anything from the plugin. */
export const hasDwms = (text: string) =>
  /^dudewheresmystuff\.rsprofile\./m.test(text);

/** Every character the plugin has saved something about. */
export function parseDwmsSaved(text: string, items: ItemBook) {
  const { profiles, characters, saved } = readProfileFile(
    text,
    "dudewheresmystuff",
  );
  const result: SavedCharacter[] = [];
  for (const [id, profile] of profiles) {
    const settings = saved.filter((setting) => setting.profile === id);
    if (!settings.length) continue;
    const setting = (name: string) => {
      const value = settings.find(({ key }) => key === name)?.value;
      return value === undefined ? undefined : Number(value);
    };
    const accountType = setting("accountType");
    const minutesPlayed = setting("minutesPlayed");
    result.push({
      accountHash: profile.accountHash,
      ...(accountType !== undefined && {
        ultimate: accountType === ultimateIronman,
      }),
      export: {
        version: 1,
        character: characters.get(profile.accountHash),
        mode: profileMode(profile),
        containers: settings.flatMap(({ key, value }) => {
          const found = container(key, value, minutesPlayed, items);
          return found ? [found] : [];
        }),
      },
    });
  }
  return result;
}
