/**
 * Works out where an Ultimate Ironman's items go for an activity, and checks
 * plans for it. Nothing here guesses: a plan that this accepts can be done with
 * what the exported storages have, and one that it rejects says why. The model
 * only picks gear and activities, and never decides whether something fits.
 */
import type { DiaryTier } from "../character/character.ts";
import type { Item } from "../storage/data";
import type { Export } from "../storage/export-file";
import {
  alreadyStored,
  completableSets,
  incompletePieces,
  takesCostume,
} from "../storage/house-sets.ts";
import type { ItemBook, Skill, WornSlot } from "../../shared/item-facts.ts";
import type { AccountFacts } from "./account-facts.ts";
import {
  fillStash,
  isStashUnit,
  stashPieces,
  stashUnits,
} from "./stash-sets.ts";
import {
  bagPrices,
  bagSize,
  capacity,
  deathbankCosts,
  easyToReplace,
  fitsInCargo,
  ghostStorage,
  givesBackAllAtOnce,
  inventorySize,
  lootingBags,
  lostWithBoat,
  pileMinutes,
  pileTripMinutes,
  shopStock,
  toolStores,
  tradeableForm,
  worthCarrying,
  type Form,
} from "./storage-rules.ts";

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
const carried = [worn, inventory, lootingBag];

const coins = 995;
const isDeathbank = ({ name }: Place) => name.startsWith("Deathbank (");
const isPile = ({ name }: Place) => name.startsWith(deathpile);
const deathbankType = (name: string) =>
  /^Deathbank \((.*?)(?: - Locked)?\)$/.exec(name)?.[1] ?? "";
const amount = (count: number, points: string) =>
  `${count.toLocaleString("en")} ${count === 1 ? points.replace(/s$/, "") : points}`;

/** A storage that is there once something is put in it. */
function newPlace(name: string): Place | undefined {
  const place = { name, observed: true, stacks: [] };
  if (carried.includes(name) || name in capacity)
    return { ...place, category: "carryable" };
  if (isStashUnit(name)) return { ...place, category: "stash" };
  if (name === deathpile)
    return { ...place, category: "death", minutesLeft: pileMinutes };
  if (deathbankType(name) in deathbankCosts)
    return { ...place, category: "death" };
}

export type Move = Stack & {
  from: string;
  to: string;
  /** What it is turned into first: a note's item, or a tradeable form. */
  as?: number;
};

export type Activity = {
  name: string;
  /** Whether dying there loses a deathbank and drops everything carried. */
  unsafe: boolean;
  /** How long a trip is, away from anything left in a deathpile. */
  tripMinutes?: number;
  /** Empty inventory slots it takes at least. */
  freeSlots?: number;
  needs?: {
    levels?: Partial<Record<Skill, number>>;
    quests?: string[];
    diaries?: [area: string, tier: DiaryTier][];
  };
};

/** Something to do, and what is moved around before it. */
export type Step = {
  moves: Move[];
  /** Whether a looting bag is bought first. An emptied one is gone. */
  newBag?: boolean;
  activity: Activity;
  /** How long it takes, moving things around included. */
  hours?: number;
};

export type Settings = {
  /** Deathpiles are also fine for activities that are not safe. */
  unsafeDeathpiles?: boolean;
};

export type Finding = {
  /** Stays the same, so that a program can tell what is wrong. */
  code: string;
  /** Says it to the player, and to the model that has to fix it. */
  message: string;
  items?: number[];
};

export type Checked = {
  /** Where everything is afterwards. */
  after: Storages;
  /** Reasons why it cannot be done. The step is only fine without any. */
  problems: Finding[];
  /** Things to know, such as what it costs. */
  notes: Finding[];
  slots: { used: number; free: number; bagUsed: number };
};

export type Context = {
  items: ItemBook;
  account?: AccountFacts;
  settings?: Settings;
};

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

function add(stacks: Stack[], { id, quantity }: Stack) {
  const same = stacks.find((stack) => stack.id === id);
  if (same) same.quantity += quantity;
  else stacks.push({ id, quantity });
}

/** Takes some of an item out, and says how much of it was there. */
function take(stacks: Stack[], { id, quantity }: Stack) {
  const at = stacks.findIndex((stack) => stack.id === id);
  if (at < 0) return 0;
  const taken = Math.min(stacks[at].quantity, quantity);
  stacks[at].quantity -= taken;
  if (!stacks[at].quantity) stacks.splice(at, 1);
  return taken;
}

const copy = ({ places, points }: Storages): Storages => ({
  points: new Map(points),
  places: new Map(
    [...places].map(([name, place]) => [
      name,
      { ...place, stacks: place.stacks.map((stack) => ({ ...stack })) },
    ]),
  ),
});

const stacksIn = ({ places }: Storages, name: string) =>
  places.get(name)?.stacks ?? [];

/** Slots it takes to carry these. */
export const slotsFor = (stacks: Stack[], items: ItemBook) =>
  stacks.reduce(
    (sum, { id, quantity }) => sum + (items.get(id)?.stackable ? 1 : quantity),
    0,
  );

const label = (id: number, items: ItemBook) => {
  const item = items.get(id);
  return item ? item.name + (item.noted ? " (noted)" : "") : `item ${id}`;
};
const list = (ids: number[], items: ItemBook) =>
  [...new Set(ids)].map((id) => label(id, items)).join(", ");

/** The costume room of the house, in the way the set lists read it. */
const houseRows = (storages: Storages, items: ItemBook): Item[] =>
  [...storages.places.values()]
    .filter(({ category }) => category === "poh")
    .flatMap(({ name, stacks }) => stacks.map((s) => asRow(s, name, items)));
/** How much of an item there is in every storage together. */
const total = ({ places }: Storages, item: number) =>
  [...places.values()]
    .flatMap(({ stacks }) => stacks)
    .reduce((sum, { id, quantity }) => sum + (id === item ? quantity : 0), 0);
const asRow = (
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

/** Checks one step, starting from where everything is before it. */
export function checkStep(
  before: Storages,
  { moves, newBag = false, activity }: Step,
  { items, account, settings = {} }: Context,
): Checked {
  const after = copy(before);
  const problems: Finding[] = [];
  const notes: Finding[] = [];
  const problem = (code: string, message: string, ids?: number[]) =>
    problems.push({ code, message, ...(ids && { items: ids }) });
  const note = (code: string, message: string, ids?: number[]) =>
    notes.push({ code, message, ...(ids && { items: ids }) });
  const names = (ids: number[]) => list(ids, items);

  // Everything is picked up first, so that it can be put where something was.
  const picked: Move[] = [];
  const changed: (Stack & { to: string; form: Form })[] = [];
  for (const move of moves) {
    const { id, quantity, from, to, as } = move;
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      problem("bad-quantity", `Can't move ${quantity} ${names([id])}.`, [id]);
      continue;
    }
    if (!items.get(id)) {
      problem("unknown-item", `There is no item ${id}.`, [id]);
      continue;
    }
    if (from === shop) {
      const where = shopStock.get(id);
      if (!where) {
        problem("not-sold", `It is not known where to buy ${names([id])}.`, [
          id,
        ]);
        continue;
      }
      note(
        "buy-first",
        `Buy ${quantity.toLocaleString("en")} ${names([id])} first, ${where}.`,
        [id],
      );
      picked.push(move);
      continue;
    }
    const place = after.places.get(from);
    const taken = place ? take(place.stacks, move) : 0;
    if (taken < quantity)
      problem(
        "not-there",
        `${from} has ${taken} ${names([id])}, not ${quantity}.`,
        [id],
      );
    if (taken) picked.push({ ...move, quantity: taken });
    if (as === undefined) continue;
    const item = items.get(id)!;
    if (item.noted && as === item.id) continue;
    const form = tradeableForm(item, items, account?.levels.Smithing);
    if (form?.id === as) changed.push({ id, quantity: taken, to, form });
    else
      problem(
        "wrong-form",
        `${names([id])} can't be turned into ${names([as])}.`,
        [id],
      );
  }
  // Dying again loses what is still there from the last time.
  const inDeathbanks = [...after.places.values()].filter(
    (place) => isDeathbank(place) && place.stacks.length,
  );
  const diesAt = picked.find(({ to }) => to.startsWith("Deathbank ("))?.to;
  if (diesAt && inDeathbanks.length)
    problem(
      "deathbank-at-risk",
      `Dying to fill ${diesAt} loses what is still in ${inDeathbanks[0].name}, so take all of it out first.`,
    );
  for (const { id, quantity, to, as } of picked) {
    if (to === nowhere) continue;
    if (to === shop) {
      if (items.get(id)!.tradeable)
        note(
          "sell-first",
          `Sell ${quantity.toLocaleString("en")} ${names([id])} first.`,
          [id],
        );
      else problem("not-tradeable", `${names([id])} can't be sold.`, [id]);
      continue;
    }
    const place = placeCalled(to);
    if (!place) problem("no-such-place", `There is no storage called ${to}.`);
    else add(place.stacks, { id: as ?? id, quantity });
  }

  const bagOpened = picked.some(({ from }) => from === lootingBag);
  replaceBag();
  changeForms();
  checkSources();
  checkTargets();
  checkWorn();
  checkActivity();

  const used = slotsFor(stacksIn(after, inventory), items);
  const bagUsed = slotsFor(stacksIn(after, lootingBag), items);
  const free = inventorySize - used;
  if (free < 0)
    problem(
      "inventory-full",
      `The inventory would need ${used} slots and has ${inventorySize}.`,
    );
  else if (free < (activity.freeSlots ?? 0))
    problem(
      "too-few-free-slots",
      `${activity.name} takes ${activity.freeSlots} empty slots, and ${free} would be left.`,
    );
  if (bagUsed > bagSize)
    problem(
      "bag-full",
      `The looting bag would have ${bagUsed} stacks and holds ${bagSize}.`,
    );
  return { after, problems, notes, slots: { used, free, bagUsed } };

  /** Finds a storage, or makes it if it is there once something is put in. */
  function placeCalled(name: string) {
    const place = after.places.get(name) ?? newPlace(name);
    if (place) after.places.set(name, place);
    return place;
  }

  function changeForms() {
    let cost = 0;
    for (const { id, quantity, to, form } of changed) {
      const { coins, standCoins, how, loses, gives } = form;
      cost += coins * quantity;
      const lost = loses ? stacksIn(after, loses).map(({ id }) => id) : [];
      if (loses) after.places.get(loses)?.stacks.splice(0);
      // It goes along into the bag, and otherwise stays in the inventory.
      if (gives && quantity)
        add(placeCalled(to === lootingBag ? to : inventory)!.stacks, {
          id: gives.id,
          quantity: gives.quantity * quantity,
        });
      note(
        "changes-form",
        `${names([id])} ${how} to be tradeable` +
          (coins
            ? `, for at most ${amount(coins, "coins")}, or ${amount(standCoins, "coins")} at an armour stand in the house.`
            : ".") +
          (lost.length ? ` That loses the ${names(lost)} in it.` : "") +
          (gives
            ? ` The ${names([gives.id])} in it comes out, which takes a slot of its own.`
            : ""),
        [id],
      );
    }
    const has = total(before, coins);
    if (cost > has)
      problem(
        "not-enough-coins",
        `Repairs can cost ${amount(cost, "coins")}, and there are ${has.toLocaleString("en")}.`,
        [coins],
      );
  }

  function checkSources() {
    const from = (name: string) => picked.filter((move) => move.from === name);
    const costumes = new Set(
      [...incompletePieces(houseRows(before, items))].map(
        ({ storage, item_id }) => storage + "/" + item_id,
      ),
    );
    for (const name of new Set(picked.map((move) => move.from))) {
      if (name === shop) continue;
      const place = before.places.get(name)!;
      const left = stacksIn(after, name);
      const ids = from(name).map(({ id }) => id);
      if (place.category === "stash") {
        // What was put back in this step is only fine as a whole new set.
        const remaining = copy(before).places.get(name)!.stacks;
        for (const move of from(name)) take(remaining, move);
        if (remaining.length)
          problem(
            "stash-set",
            `A STASH unit gives back its whole set, so ${names(remaining.map(({ id }) => id))} has to come along with ${names(ids)}.`,
            remaining.map(({ id }) => id),
          );
      } else if (place.category === "poh") {
        const stuck = ids.filter((id) => costumes.has(name + "/" + id));
        if (stuck.length)
          problem(
            "costume-set",
            `An Ultimate Ironman can only take a costume out once its whole set is in there, so ${names(stuck)} is stuck in ${name}.`,
            stuck,
          );
      } else if (name === lootingBag) {
        note(
          "opens-bag",
          "Emptying a looting bag means dying with it or destroying it in the Wilderness, more than two tiles from the ditch and not in Ferox Enclave.",
        );
      } else if (isDeathbank(place)) {
        const type = deathbankType(name);
        const cost = deathbankCosts[type];
        if (cost)
          note(
            "deathbank-fee",
            `Getting items back from ${type} costs ${amount(cost, "coins")}, which can be coins that are in there.`,
          );
        if (type === givesBackAllAtOnce && left.length)
          problem(
            "deathbank-order",
            `${type} gives items back in its own order, so take everything out.`,
          );
      } else if (name in capacity) needContainer(name);
      else if (isPile(place) && place.minutesLeft === 0)
        problem("pile-gone", `${name} has run out.`);
    }
    // Things in a container that is thrown away are only safe in some of them.
    for (const { id } of picked.filter(({ to }) => to === nowhere)) {
      const { name } = items.get(id)!;
      const kind = Object.entries(ghostStorage).find(([, container]) =>
        container.items.includes(name),
      );
      const inside = kind && stacksIn(after, kind[0]);
      if (!kind || !inside?.length) {
        const again = easyToReplace.get(id);
        if (again)
          note(
            "easy-to-replace",
            `${names([id])} is left behind, as ${again}.`,
            [id],
          );
        else if (isSpare(id, after, items))
          note(
            "spare",
            `The house already has ${names([id])}, so this one is left behind. If that is no longer so, put this one there.`,
            [id],
          );
        else note("thrown-away", `${names([id])} is thrown away.`, [id]);
        continue;
      }
      if (kind[1].works === "yes")
        note(
          "ghost-storage",
          `What is in the ${name} is still there in the next one, if it is lost to a deathpile or deathbank that runs out with "Always empty on death" turned off. Destroying it deletes what is in it.`,
          [id],
        );
      else
        problem(
          "ghost-storage",
          kind[1].works === "no"
            ? `A new ${name} does not have what was in the old one.`
            : `Nobody has confirmed that a new ${name} still has what was in the old one.`,
          [id],
        );
    }
  }

  /** Emptying a bag or dying destroys it, and a new one has to be paid for. */
  function replaceBag() {
    const bag = lootingBags[0];
    const dies = picked.some(
      ({ to }) => to === deathpile || deathbankType(to) !== "",
    );
    if (dies && stacksIn(after, lootingBag).length)
      problem(
        "bag-empties",
        "Dying also takes everything out of the looting bag, so that has to go somewhere.",
      );
    const used = picked.some(({ to }) => to === lootingBag);
    if (bagOpened || dies)
      for (const name of [worn, inventory])
        for (const id of lootingBags)
          take(stacksIn(after, name), { id, quantity: 1 });
    if (!newBag) {
      if (
        (bagOpened || dies || used) &&
        !hasBag() &&
        stacksIn(after, lootingBag).length
      )
        problem("no-bag", "There is no looting bag to put items in.");
      return;
    }
    if (hasBag())
      return problem(
        "two-bags",
        "Only one looting bag can be owned at a time.",
      );
    const price = bagPrices.find(
      ({ points, amount }) => (after.points.get(points) ?? 0) >= amount,
    );
    if (price)
      after.points.set(
        price.points,
        after.points.get(price.points)! - price.amount,
      );
    note(
      "new-bag",
      price
        ? `A new looting bag costs ${amount(price.amount, price.points)}.`
        : "A new looting bag has to drop from a monster in the Wilderness, as there are no points for it.",
    );
    add(placeCalled(inventory)!.stacks, { id: bag, quantity: 1 });
  }

  function hasBag(): boolean {
    return stacksIn(after, inventory).some(({ id }) =>
      lootingBags.includes(id),
    );
  }

  function checkTargets() {
    for (const name of new Set(picked.map((move) => move.to))) {
      const put = picked.filter((move) => move.to === name);
      const ids = put.map(({ id, as }) => as ?? id);
      const place = after.places.get(name);
      if (!place || name === inventory || name === worn) continue;
      if (name === lootingBag) {
        const kept = ids.filter((id) => !items.get(id)!.tradeable);
        if (kept.length)
          problem(
            "untradeable-in-bag",
            `A looting bag only takes tradeable items, so not ${names(kept)}.`,
            kept,
          );
        note(
          "fill-bag",
          "A looting bag can only be filled in the Wilderness, which Ferox Enclave is part of.",
        );
      } else if (place.category === "stash") checkStash(name, place);
      else if (place.category === "poh") checkHouse(name, put);
      else if (place.category === "sailing") checkCargo(ids);
      else if (isDeathbank(place))
        note(
          "fill-deathbank",
          `Dying at ${deathbankType(name)} with everything puts it in there. Then take out what is needed, for ${amount(deathbankCosts[deathbankType(name)] ?? 0, "coins")}.`,
        );
      else if (name === deathpile)
        note(
          "fill-pile",
          `Dying outside an instance drops everything. Then pick up what is needed, and be back within ${pileMinutes} minutes of being logged in.`,
        );
      else if (place.category === "coins") {
        if (ids.some((id) => id !== coins))
          problem("only-coins", `${name} only takes coins.`);
      } else if (name in capacity) checkContainer(name, place, ids);
      else if (name in toolStores) checkToolStore(name, place, ids);
      else
        problem(
          "cannot-store",
          `There are no rules yet for putting ${names(ids)} in ${name}.`,
          ids,
        );
    }
  }

  /** A container has to be carried to put something in or take it out. */
  function needContainer(name: string) {
    const container = containerFor(name, after, items);
    if (!container)
      problem("no-container", `The ${name} itself is not carried.`);
    return container;
  }

  function checkContainer(name: string, { stacks }: Place, ids: number[]) {
    const container = needContainer(name);
    if (!container) return;
    const { takes, kinds, each } = capacity[name];
    const wrong = ids.filter((id) => !takes(items.get(id)!));
    if (wrong.length)
      problem(
        "wrong-content",
        `${container} does not take ${names(wrong)}.`,
        wrong,
      );
    if (stacks.length > kinds(container))
      problem(
        "container-full",
        `${container} holds ${kinds(container)} kinds, and this puts ${stacks.length} in it.`,
        ids,
      );
    const over = stacks.filter(
      ({ id, quantity }) => ids.includes(id) && quantity > each(container),
    );
    if (over.length)
      problem(
        "container-full",
        `${container} holds ${each(container).toLocaleString("en")} of each, so not all of the ${names(over.map(({ id }) => id))}.`,
        over.map(({ id }) => id),
      );
  }

  function checkToolStore(name: string, { stacks }: Place, ids: number[]) {
    const { takes, holds, quest } = toolStores[name];
    if (
      ids.some((id) => !takes.test(items.get(id)!.name)) ||
      ids.some((id) => items.get(id)!.noted) ||
      slotsFor(stacks, items) > 1
    )
      problem("tool-store", `${name} only holds ${holds}.`, ids);
    if (quest && account && !account.quests.includes(quest))
      problem("quest", `${name} needs ${quest} to be finished.`);
  }

  function checkStash(name: string, { stacks }: Place) {
    const whole = fillStash(
      name,
      stacks.map(({ id }) => id),
    );
    if (
      whole?.length !== stacks.length ||
      stacks.some(({ quantity }) => quantity > 1)
    )
      problem(
        "stash-set",
        `${name} only takes its whole set: ${stashPieces(name).join(", ")}.`,
      );
  }

  function checkHouse(name: string, put: Move[]) {
    const rows = put.map((move) => asRow(move, name, items));
    const wrong = rows.filter(
      (row, i) => items.get(put[i].id)!.noted || !takesCostume(name, row),
    );
    const ids = (some: Item[]) => some.map((row) => Number(row.item_id));
    if (wrong.length)
      problem(
        "not-a-costume",
        `${name} does not take ${names(ids(wrong))}.`,
        ids(wrong),
      );
    const stored = houseRows(after, items);
    const double = put.filter(({ id, quantity }, i) => {
      if (wrong.includes(rows[i])) return false;
      if (quantity > 1) return true;
      const own = stored.findIndex(
        (row) => row.storage === name && row.item_id === String(id),
      );
      return (
        stored[own].quantity > 1 ||
        alreadyStored(stored.toSpliced(own, 1), rows[i])
      );
    });
    if (double.length)
      problem(
        "costume-twice",
        `An Ultimate Ironman can only store one ${names(double.map(({ id }) => id))}.`,
        double.map(({ id }) => id),
      );
    const stuck = [...incompletePieces(houseRows(after, items))].filter(
      ({ storage, item_id }) =>
        storage === name && put.some(({ id }) => String(id) === item_id),
    );
    if (stuck.length)
      note(
        "costume-stuck",
        `${names(ids(stuck))} can only be taken out again once the whole set is in there.`,
        ids(stuck),
      );
    const lanterns = put.filter(({ id }) => isLantern(id));
    if (lanterns.length)
      note(
        "costume-may-be-stuck",
        `The OSRS Wiki lists all Abyssal lanterns as one set, so ${names(lanterns.map(({ id }) => id))} may only come out again once every kind is in there.`,
        lanterns.map(({ id }) => id),
      );
    function isLantern(id: number) {
      return items.get(id)!.name.startsWith("Abyssal lantern");
    }
  }

  function checkCargo(ids: number[]) {
    const noted = ids.filter((id) => items.get(id)!.noted);
    if (noted.length)
      problem(
        "noted-cargo",
        `A cargo hold does not take notes, so not ${names(noted)}.`,
        noted,
      );
    const wrong = ids.filter(
      (id) => !noted.includes(id) && !fitsInCargo(items.get(id)!.name),
    );
    if (wrong.length)
      problem(
        "not-cargo",
        `A cargo hold does not take ${names(wrong)}.`,
        wrong,
      );
    const risky = ids.filter((id) => lostWithBoat(items.get(id)!.name));
    if (risky.length)
      note(
        "lost-with-boat",
        `${names(risky)} is lost if the boat is summoned or recovered.`,
        risky,
      );
  }

  function checkWorn() {
    const taken = new Map<WornSlot, number>();
    const wearing = stacksIn(after, worn);
    // Only what is put on has to be allowed. The rest already was.
    const putOn = new Set(
      picked.filter(({ to }) => to === worn).map(({ id, as }) => as ?? id),
    );
    let twoHanded: number | undefined;
    for (const { id, quantity } of wearing) {
      const item = items.get(id);
      if (!item?.slot || item.noted) {
        if (putOn.has(id))
          problem("not-wearable", `${names([id])} can't be worn.`, [id]);
        continue;
      }
      const other = taken.get(item.slot);
      if (other !== undefined || (quantity > 1 && !item.stackable))
        problem(
          "slot-taken",
          `Only one of ${names([other ?? id, id])} can be worn at a time.`,
          [other ?? id, id],
        );
      taken.set(item.slot, id);
      if (item.twoHanded) twoHanded = id;
      if (!account || !putOn.has(id)) continue;
      const missing = item.needs.filter(
        ({ skill, level }) => (account.levels[skill] ?? 1) < level,
      );
      if (missing.length)
        problem(
          "level-to-wear",
          `${item.name} needs ${missing.map(({ skill, level }) => `${level} ${skill}`).join(" and ")}.`,
          [id],
        );
    }
    const shield = taken.get("shield");
    if (twoHanded !== undefined && shield !== undefined)
      problem(
        "slot-taken",
        `${names([twoHanded])} takes both hands, so not with ${names([shield])}.`,
        [twoHanded, shield],
      );
  }

  function checkActivity() {
    const { name, unsafe, tripMinutes, needs } = activity;
    for (const place of after.places.values()) {
      if (!place.stacks.length) continue;
      if (unsafe && isDeathbank(place))
        problem(
          "deathbank-at-risk",
          `Dying at ${name} would lose everything in ${place.name}, so take it out first.`,
        );
      if (!isPile(place)) continue;
      if (tripMinutes === undefined || tripMinutes >= pileTripMinutes)
        problem(
          "pile-too-long",
          `A deathpile is gone after ${pileMinutes} minutes, so trips have to be under ${pileTripMinutes} minutes${tripMinutes === undefined ? ", and it is not known how long this one is" : ""}.`,
        );
      else if (
        place.minutesLeft === undefined ||
        place.minutesLeft <= tripMinutes
      )
        problem(
          "pile-too-long",
          place.minutesLeft === undefined
            ? `It is not known how long ${place.name} has left.`
            : `${place.name} has ${place.minutesLeft} minutes left, and a trip takes ${tripMinutes}.`,
        );
      else if (unsafe && !settings.unsafeDeathpiles)
        problem(
          "pile-unsafe",
          `${name} is not safe, and deathpiles for that are turned off.`,
        );
      else
        note(
          "pile-risk",
          `${place.name} is gone for good if you are not back within ${place.minutesLeft} minutes of being logged in.`,
        );
    }
    if (!account || !needs) return;
    for (const [skill, level] of Object.entries(needs.levels ?? {})) {
      const has = account.levels[skill as Skill] ?? 1;
      if (has < level)
        problem("level", `${name} needs ${level} ${skill}, and it is ${has}.`);
    }
    for (const quest of needs.quests ?? [])
      if (!account.quests.includes(quest))
        problem("quest", `${name} needs ${quest} to be finished.`);
    for (const [area, tier] of needs.diaries ?? [])
      if (!account.diaries[area]?.includes(tier))
        problem("diary", `${name} needs the ${tier} ${area} diary.`);
  }
}

/** Checks steps that follow each other, and whether they fit the time there is. */
export function checkPlan(
  start: Storages,
  steps: Step[],
  context: Context & { hours?: number },
) {
  let now = start;
  const checked = steps.map((step) => {
    const result = checkStep(now, step, context);
    now = result.after;
    return result;
  });
  const problems: Finding[] = [];
  const unknown = steps.filter(({ hours }) => hours === undefined);
  if (unknown.length)
    problems.push({
      code: "no-time",
      message: `It is not known how long ${unknown.map(({ activity }) => activity.name).join(", ")} takes.`,
    });
  const hours = steps.reduce((sum, step) => sum + (step.hours ?? 0), 0);
  if (context.hours !== undefined && hours > context.hours)
    problems.push({
      code: "too-long",
      message: `This takes ${hours} hours, and there are ${context.hours}.`,
    });
  return {
    steps: checked,
    problems,
    hours,
    ok: !problems.length && checked.every((step) => !step.problems.length),
  };
}

export type Wanted = {
  worn: Stack[];
  inventory: Stack[];
  /** The runes in the rune pouch, or nothing to leave what is in there. */
  pouch?: Stack[];
  /** What the empty slots are filled with, such as food. */
  fill?: number;
  /** Storages to put things in that are not wanted, from homesFor. */
  store?: Home[];
  /** A new deathbank or deathpile to leave everything else in. */
  leave?: string;
  /** Items the player would rather get rid of than carry. */
  drop?: number[];
  /** Items to sell first, as something to do before the trip. */
  sell?: number[];
  /** Items to carry even if they are a spare or easy to replace. */
  keep?: number[];
  /** Items to make tradeable even though that loses what is in them. */
  convert?: number[];
};

export type Packed = {
  step: Step;
  checked: Checked;
  /** What is carried but not wanted, by where it ended up. */
  extra: {
    worn: Stack[];
    /** Including what is made tradeable for it, as what it was before. */
    bag: Stack[];
    inventory: Stack[];
    /** In the new deathbank or deathpile. */
    left: Stack[];
  };
  /** What is left behind, because it was asked for or can be got back. */
  dropped: Stack[];
  /** What is sold and bought first. */
  sold: Stack[];
  bought: Stack[];
  /** Pieces that only came along because their STASH unit gives the whole set. */
  alongside: Stack[];
  /** Wanted items that are not in any storage, or cannot be taken out. */
  missing: Stack[];
};

/**
 * Where to look for an item, the best first. A STASH unit is late, as everything
 * else in it comes along. The bag has to be emptied, but that costs less.
 */
function sourceRank(place: Place) {
  if (place.name === worn) return 0;
  if (place.name === inventory) return 1;
  if (isDeathbank(place) || isPile(place)) return 2;
  if (place.category === "poh") return 3;
  if (place.name === lootingBag) return 5;
  if (place.category === "stash") return 6;
  return 4;
}

/**
 * Gathers a setup and packs everything else, to leave as many slots empty as
 * there can be. For an unsafe activity that includes what is in a deathbank.
 */
export function pack(
  before: Storages,
  wanted: Wanted,
  activity: Activity,
  context: Context,
): Packed {
  let packed = packOnce(before, wanted, activity, context);
  if (wanted.fill === undefined) return packed;
  const { fill } = wanted;
  const stacks = context.items.get(fill)?.stackable;
  const withFill = (quantity: number) =>
    packOnce(
      before,
      {
        ...wanted,
        inventory: [...wanted.inventory, { id: fill, quantity }],
      },
      activity,
      context,
    );
  // Some of it may be carried already, which only shows once it is asked for.
  for (let filled = 0; ;) {
    const open = packed.checked.slots.free - (activity.freeSlots ?? 0);
    if (open <= 0) return packed;
    const next = filled + (stacks ? 1 : open);
    const more = withFill(next);
    const short = more.missing.find(({ id }) => id === fill)?.quantity ?? 0;
    if (short) return next > short ? withFill(next - short) : packed;
    packed = more;
    filled = next;
    if (stacks) return packed;
  }
}

function packOnce(
  before: Storages,
  wanted: Wanted,
  activity: Activity,
  context: Context,
): Packed {
  const { items } = context;
  const pool = copy(before);
  const moves: Move[] = [];
  const missing: Stack[] = [];
  const bought: Stack[] = [];
  const sold: Stack[] = [];
  const alongside: Stack[] = [];
  const stuck = new Set(
    [...incompletePieces(houseRows(before, items))].map(
      ({ storage, item_id }) => storage + "/" + item_id,
    ),
  );
  const sources = [...pool.places.values()].sort(
    (a, b) => sourceRank(a) - sourceRank(b),
  );
  /** STASH units that were opened, and so have to be emptied. */
  const opened = new Set<Place>();

  function fetch(id: number, quantity: number, to: string) {
    let left = quantity;
    const isNote = items.get(id)?.noted;
    // What is already in the right place stays there.
    const from = sources.toSorted(
      (a, b) => Number(b.name === to) - Number(a.name === to),
    );
    // Notes of it are as good, but take going past a bank.
    for (const asNote of isNote ? [false] : [false, true])
      for (const place of from) {
        for (const stack of place.stacks.filter((stack) =>
          asNote
            ? items.get(stack.id)?.noted && items.get(stack.id)?.id === id
            : stack.id === id,
        )) {
          if (!left) return 0;
          if (stuck.has(place.name + "/" + stack.id)) continue;
          const amount = Math.min(left, stack.quantity);
          take(place.stacks, { id: stack.id, quantity: amount });
          moves.push({
            id: stack.id,
            quantity: amount,
            from: place.name,
            to,
            ...(asNote && { as: id }),
          });
          if (place.category === "stash") opened.add(place);
          left -= amount;
        }
      }
    return left;
  }

  for (const [to, stacks] of [
    [worn, wanted.worn],
    [inventory, wanted.inventory],
    [runePouch, wanted.pouch ?? []],
  ] as const)
    for (const { id, quantity } of stacks) {
      const left = fetch(id, quantity, to);
      if (!left) continue;
      if (shopStock.has(id)) {
        bought.push({ id, quantity: left });
        moves.push({ id, quantity: left, from: shop, to });
      } else missing.push({ id, quantity: left });
    }

  // Whatever else is carried now has to go somewhere.
  const rest: { stack: Stack; from: string }[] = [];
  for (const place of sources) {
    const comesAlong = opened.has(place);
    if (
      comesAlong ||
      place.name === worn ||
      place.name === inventory ||
      (place.name === runePouch && wanted.pouch) ||
      // Dying empties the bag as well.
      (place.name === lootingBag && wanted.leave) ||
      (isDeathbank(place) && activity.unsafe)
    )
      for (const stack of place.stacks) {
        rest.push({ stack: { ...stack }, from: place.name });
        if (comesAlong) alongside.push({ ...stack });
      }
  }
  const isBag = ({ id }: Stack) => lootingBags.includes(id);
  const bagOpened = moves.some(({ from }) => from === lootingBag);
  const newBag = bagOpened || !rest.some(({ stack }) => isBag(stack));
  let bag = stacksIn(pool, lootingBag).map((stack) => ({ ...stack }));
  const extra: Packed["extra"] = { worn: [], bag: [], inventory: [], left: [] };
  const move = (stack: Stack, from: string, to: string) => {
    if (stack.quantity > 0 && from !== to) moves.push({ ...stack, from, to });
  };
  const dropped: Stack[] = [];
  const leaveBehind = ({ stack, from }: (typeof rest)[number]) => {
    dropped.push({ ...stack });
    move(stack, from, nowhere);
    stack.quantity = 0;
  };
  for (const { stack, from } of rest)
    if (wanted.sell?.includes(stack.id)) {
      sold.push({ ...stack });
      move(stack, from, shop);
      stack.quantity = 0;
    }
  for (const entry of rest)
    if (entry.stack.quantity && wanted.drop?.includes(entry.stack.id))
      leaveBehind(entry);
  const replaceable = ({ id }: Stack) =>
    !wanted.keep?.includes(id) &&
    (easyToReplace.has(id) ||
      (!worthCarrying.has(id) && isSpare(id, pool, items)));
  const formOf = (id: number) => {
    const form = tradeableForm(items.get(id)!, items);
    return form && (!form.loses || wanted.convert?.includes(id))
      ? form
      : undefined;
  };
  let budget = total(before, coins);
  // What is worn stays on if it can. Notes can be of use on the way, so they are
  // the first to stay out of the bag. Repairs are late, as they only help if
  // there is room for them, and what is uncharged can take up even more of it.
  const order = ({ stack, from }: (typeof rest)[number]) => {
    const form = formOf(stack.id);
    if (form) return form.gives ? 5 : 4;
    if (replaceable(stack)) return 3;
    return from === worn ? 0 : items.get(stack.id)?.noted ? 2 : 1;
  };
  rest.sort((a, b) => order(a) - order(b));
  for (const { place, stacks } of wanted.store ?? [])
    for (const { id, quantity } of stacks) {
      const found = rest.find(
        ({ stack }) => stack.id === id && stack.quantity >= quantity,
      );
      if (!found) continue;
      found.stack.quantity -= quantity;
      move({ id, quantity }, found.from, place);
    }

  const canWear = openSlots(wanted.worn, context);
  for (const entry of rest) {
    const { stack, from } = entry;
    // Dying destroys the bag, and so does emptying it.
    if (!stack.quantity || (isBag(stack) && (bagOpened || wanted.leave)))
      continue;
    const item = items.get(stack.id);
    let kept = stack.quantity;
    if (wanted.leave) {
      extra.left.push({ ...stack });
      move(stack, from, wanted.leave);
      continue;
    }
    // Anything that is worn takes no slot, so what has to come is put on.
    if ((from === worn || !item?.tradeable) && canWear(stack)) {
      extra.worn.push({ ...stack });
      move(stack, from, worn);
      continue;
    }
    if (replaceable(stack)) {
      leaveBehind(entry);
      continue;
    }
    const form = formOf(stack.id);
    const bagWith = bag.map((stack) => ({ ...stack }));
    if (form) {
      add(bagWith, { id: form.id, quantity: stack.quantity });
      if (form.gives) add(bagWith, form.gives);
    }
    if (
      form &&
      form.coins * stack.quantity <= budget &&
      slotsFor(bagWith, items) <= bagSize
    ) {
      budget -= form.coins * stack.quantity;
      bag = bagWith;
      extra.bag.push({ ...stack });
      moves.push({ ...stack, from, to: lootingBag, as: form.id });
      continue;
    }
    if (item?.tradeable) {
      const room = bagSize - slotsFor(bag, items);
      const joins = item.stackable && bag.some(({ id }) => id === stack.id);
      const fits =
        joins || (item.stackable && room > 0)
          ? stack.quantity
          : item.stackable
            ? 0
            : Math.min(room, stack.quantity);
      if (fits > 0) {
        add(bag, { id: stack.id, quantity: fits });
        extra.bag.push({ id: stack.id, quantity: fits });
        move({ id: stack.id, quantity: fits }, from, lootingBag);
        kept -= fits;
      }
    }
    if (!kept) continue;
    extra.inventory.push({ id: stack.id, quantity: kept });
    move({ id: stack.id, quantity: kept }, from, inventory);
  }

  const step: Step = {
    moves: moves.filter(changes),
    ...(newBag && bag.length > 0 && { newBag }),
    activity,
  };
  const checked = checkStep(before, step, context);
  for (const { id, quantity } of missing)
    checked.problems.push({
      code: "not-owned",
      message: `There is no ${quantity > 1 ? quantity + " " : ""}${label(id, items)} that can be taken out of a storage.`,
      items: [id],
    });
  return { step, checked, extra, dropped, sold, bought, alongside, missing };
}

/**
 * Packs a setup, and puts whatever else is carried in every storage that takes
 * it, starting with the ones that free the most slots.
 */
export function packAndStore(
  before: Storages,
  wanted: Wanted,
  activity: Activity,
  context: Context,
) {
  const store = [...(wanted.store ?? [])];
  let packed = pack(before, { ...wanted, store }, activity, context);
  const left = () =>
    Object.values(packed.extra)
      .flat()
      .reduce((sum, { quantity }) => sum + quantity, 0);
  // Storing one set can complete another, so it looks again until there is none.
  for (;;) {
    const { worn: on, bag, inventory: loose } = packed.extra;
    const [best] = homesFor(
      [...on, ...bag, ...loose],
      packed.checked.after,
      context,
    );
    if (!best) return { ...packed, store };
    const had = left();
    store.push(best);
    packed = pack(before, { ...wanted, store }, activity, context);
    if (left() >= had) return { ...packed, store: store.slice(0, -1) };
  }
}

/** Says what can still be put on with a setup, and keeps count of it. */
function openSlots(setup: Stack[], { items, account }: Context) {
  const taken = new Set<WornSlot>(["weapon"]);
  for (const { id } of setup) {
    const item = items.get(id);
    if (item?.slot) taken.add(item.slot);
    if (item?.twoHanded) taken.add("shield");
  }
  return ({ id, quantity }: Stack) => {
    const item = items.get(id);
    if (!item?.slot || item.noted || taken.has(item.slot)) return false;
    if (quantity > 1 && !item.stackable) return false;
    const able = item.needs.every(
      ({ skill, level }) => !account || (account.levels[skill] ?? 1) >= level,
    );
    if (able) taken.add(item.slot);
    return able;
  };
}

/** What is carried that holds what is in a container, if anything is. */
const containerFor = (name: string, storages: Storages, items: ItemBook) =>
  [worn, inventory]
    .flatMap((place) => stacksIn(storages, place))
    .map(({ id }) => items.get(id)!.name)
    .find((item) =>
      ghostStorage[name].items.includes(item.replace(/ \(l\)$/, "")),
    );

/** Whether the house already has one, as it does not take another. */
const isSpare = (id: number, storages: Storages, items: ItemBook) =>
  !items.get(id)?.tradeable &&
  alreadyStored(
    houseRows(storages, items),
    asRow({ id, quantity: 1 }, "", items),
  );

/** Leaves out the moves that keep something where it is, and as it is. */
const changes = ({ from, to, as }: Move) => from !== to || as !== undefined;

export type Home = {
  place: string;
  /** The costume set, or nothing for other kinds of storage. */
  set?: string;
  stacks: Stack[];
  /** Inventory or bag slots this frees. */
  slots: number;
};

/**
 * Storages that would take things that are carried but not wanted. Only whole
 * sets are listed, as others could not be taken out again.
 */
export function homesFor(
  extra: Stack[],
  storages: Storages,
  { items, account }: Context,
): Home[] {
  const loose = extra.filter(({ id }) => !items.get(id)?.noted);
  const homes: Home[] = [];
  // One that was never seen may not have been built.
  const known = (place: string) => storages.places.get(place)?.observed;
  const home = (place: string, stacks: Stack[], set?: string) => {
    if (known(place))
      homes.push({
        place,
        ...(set && { set }),
        stacks,
        slots: slotsFor(stacks, items),
      });
  };
  const one = (id: number) => ({ id, quantity: 1 });
  for (const { name, location, items: pieces } of completableSets(
    houseRows(storages, items),
    loose.map((stack) => asRow(stack, "", items)),
  ))
    home(
      location,
      pieces.map(({ item_id }) => one(Number(item_id))),
      name,
    );
  for (const place of stashUnits) {
    if (!known(place) || stacksIn(storages, place).length) continue;
    const pieces = fillStash(
      place,
      loose.map(({ id }) => id),
    );
    if (pieces) home(place, pieces.map(one));
  }
  for (const [name, { takes, kinds, each }] of Object.entries(capacity)) {
    const container = containerFor(name, storages, items);
    if (!container) continue;
    const content = stacksIn(storages, name).map((stack) => ({ ...stack }));
    const fits = extra.filter((stack) => {
      const same = content.find(({ id }) => id === stack.id);
      if (!takes(items.get(stack.id)!)) return false;
      if ((same?.quantity ?? 0) + stack.quantity > each(container))
        return false;
      if (!same && content.length >= kinds(container)) return false;
      add(content, stack);
      return true;
    });
    if (fits.length) home(name, fits);
  }
  for (const [place, { takes, quest }] of Object.entries(toolStores)) {
    if (stacksIn(storages, place).length) continue;
    if (quest && account && !account.quests.includes(quest)) continue;
    const tool = loose.find(({ id }) => takes.test(items.get(id)!.name));
    if (tool) home(place, [one(tool.id)]);
  }
  const money = extra.find(({ id }) => id === coins);
  if (money) home("LMS Coffer", [money]);
  return homes.sort((a, b) => b.slots - a.slots);
}
