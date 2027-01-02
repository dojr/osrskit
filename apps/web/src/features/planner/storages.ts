/** Where a character's items are, and the small steps to change that. */
import {
  capacity,
  deathbankCosts,
  ghostStorage,
  pileMinutes,
} from "./storage-rules.ts";
import type { Item } from "../storage/data";
import type { Export } from "../storage/export-file";
import { alreadyStored } from "../storage/house-sets.ts";
import type { ItemBook } from "@osrskit/game-data/item-facts";
import { isStashUnit } from "../storage/stash-sets.ts";

/** Some of an item. A noted one has the ID of its note. */
export type Stack = { id: number; quantity: number };

export type Place = {
  name: string;
  category: string;
  /** False if it is not known what is in there. */
  observed: boolean;
  stacks: Stack[];
  /** Of being logged in, until a deathpile is gone. */
  minutesLeft?: number;
};

export type Storages = {
  places: Map<string, Place>;
  /** Points and other counters by name. */
  points: Map<string, number>;
};

export const inventory = "Inventory";
export const worn = "Equipment";
export const lootingBag = "Looting Bag";
/** Where a new deathpile is, wherever that was. */
export const deathpile = "Deathpile";
export const deathbankName = (type: string) => `Deathbank (${type})`;
/** Where things go that are thrown away. */
export const nowhere = "Nowhere";
/** Where things are bought and sold before a trip. */
export const shop = "Shop";
export const runePouch = "Rune Pouch";
export const carried = [worn, inventory, lootingBag];

export const coins = 995;
export const isDeathbank = ({ name }: Place) => name.startsWith("Deathbank (");
export const isPile = ({ name }: Place) => name.startsWith(deathpile);
export const deathbankType = (name: string) =>
  /^Deathbank \((.*?)(?: - Locked)?\)$/.exec(name)?.[1] ?? "";

/** A storage that is there once something is put in it. */
export function newPlace(name: string): Place | undefined {
  const place = { name, observed: true, stacks: [] };
  if (carried.includes(name) || Object.hasOwn(capacity, name))
    return { ...place, category: "carryable" };
  if (isStashUnit(name)) return { ...place, category: "stash" };
  if (name === deathpile)
    return { ...place, category: "death", minutesLeft: pileMinutes };
  if (Object.hasOwn(deathbankCosts, deathbankType(name)))
    return { ...place, category: "death" };
}

/** Reads an export, or saved data, into something to plan with. */
export function readStorages(from: Export, items: ItemBook): Storages {
  const places = new Map<string, Place>();
  const points = new Map<string, number>();
  for (const {
    name,
    category,
    observed,
    items: list,
    deathpile,
  } of from.containers) {
    const place: Place = places.get(name) ?? {
      name,
      category,
      observed,
      stacks: [],
      ...(deathpile && { minutesLeft: deathpile.minutesLeft }),
    };
    for (const { id, name: itemName, quantity } of list) {
      // Some containers are exported with names only, and counters have no item.
      const known =
        id > 0
          ? id
          : category === "minigames"
            ? undefined
            : items.find(itemName)?.id;
      if (known) add(place.stacks, { id: known, quantity });
      else points.set(itemName, (points.get(itemName) ?? 0) + quantity);
    }
    places.set(name, place);
  }
  return { places, points };
}

export function add(stacks: Stack[], { id, quantity }: Stack) {
  const same = stacks.find((stack) => stack.id === id);
  if (same) same.quantity += quantity;
  else stacks.push({ id, quantity });
}

/** Takes some of an item out, and says how much of it was there. */
export function take(stacks: Stack[], { id, quantity }: Stack) {
  const at = stacks.findIndex((stack) => stack.id === id);
  if (at < 0) return 0;
  const taken = Math.min(stacks[at].quantity, quantity);
  stacks[at].quantity -= taken;
  if (!stacks[at].quantity) stacks.splice(at, 1);
  return taken;
}

export const copy = ({ places, points }: Storages): Storages => ({
  points: new Map(points),
  places: new Map(
    [...places].map(([name, place]) => [
      name,
      { ...place, stacks: place.stacks.map((stack) => ({ ...stack })) },
    ]),
  ),
});

export const stacksIn = ({ places }: Storages, name: string) =>
  places.get(name)?.stacks ?? [];

/** Slots it takes to carry these. */
export const slotsFor = (stacks: Stack[], items: ItemBook) =>
  stacks.reduce(
    (sum, { id, quantity }) => sum + (items.get(id)?.stackable ? 1 : quantity),
    0,
  );

export const label = (id: number, items: ItemBook) => {
  const item = items.get(id);
  return item ? item.name + (item.noted ? " (noted)" : "") : `item ${id}`;
};
export const list = (ids: number[], items: ItemBook) =>
  [...new Set(ids)].map((id) => label(id, items)).join(", ");

/** The costume room of the house, in the way the set lists read it. */
export const houseRows = (storages: Storages, items: ItemBook): Item[] =>
  [...storages.places.values()]
    .filter(({ category }) => category === "poh")
    .flatMap(({ name, stacks }) => stacks.map((s) => asRow(s, name, items)));
/** How much of an item there is in every storage together. */
export const total = ({ places }: Storages, item: number) =>
  [...places.values()]
    .flatMap(({ stacks }) => stacks)
    .reduce((sum, { id, quantity }) => sum + (id === item ? quantity : 0), 0);
export const asRow = (
  { id, quantity }: Stack,
  storage: string,
  items: ItemBook,
): Item => ({
  category: "poh",
  storage,
  item_id: String(id),
  item_name: items.get(id)?.name ?? "",
  noted: "False",
  quantity,
  updated: "",
});

/** What is carried that holds what is in a container, if anything is. */
export const containerFor = (
  name: string,
  storages: Storages,
  items: ItemBook,
) =>
  [worn, inventory]
    .flatMap((place) => stacksIn(storages, place))
    .map(({ id }) => items.get(id)!.name)
    .find((item) =>
      ghostStorage[name].items.includes(item.replace(/ \(l\)$/, "")),
    );

/** Whether the house already has one, as it does not take another. */
export const isSpare = (id: number, storages: Storages, items: ItemBook) =>
  !items.get(id)?.tradeable &&
  alreadyStored(
    houseRows(storages, items),
    asRow({ id, quantity: 1 }, "", items),
  );
