/**
 * Checks plans. Nothing here guesses: a plan that this accepts can be done with
 * what the storages have, and one that it rejects says why.
 */
import {
  incompletePieces,
  alreadyStored,
  takesCostume,
} from "../storage/house-sets.ts";
import type { ItemBook, Skill, WornSlot } from "../../shared/item-facts.ts";
import type { DiaryTier } from "../character/character.ts";
import type { Item } from "../storage/data";
import { stashLabel } from "../storage/stash.ts";
import type { AccountFacts } from "./account-facts.ts";
import { fillStash, stashPieces } from "./stash-sets.ts";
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
  type Form,
} from "./storage-rules.ts";
import {
  type Stack,
  type Place,
  type Storages,
  inventory,
  worn,
  lootingBag,
  deathpile,
  nowhere,
  shop,
  coins,
  isDeathbank,
  isPile,
  deathbankType,
  newPlace,
  add,
  take,
  copy,
  stacksIn,
  slotsFor,
  list,
  houseRows,
  total,
  asRow,
  containerFor,
  isSpare,
} from "./storages.ts";

const amount = (count: number, points: string) =>
  `${count.toLocaleString("en")} ${count === 1 ? points.replace(/s$/, "") : points}`;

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
  /** How long all of it takes, over every trip and step. */
  hours?: number;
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
  /** Nothing to only move things. */
  activity?: Activity;
};

export type Settings = {
  /** Deathpiles are also fine for activities that are not safe. */
  unsafeDeathpiles?: boolean;
  /** The longest that a whole activity can take for deathpiles to be fine. */
  deathpileHours?: number;
};

/** What a finding can be. They stay the same, so that a program can go by them. */
export const findingCodes = [
  "ambiguous-item",
  "bad-quantity",
  "bag-empties",
  "bag-full",
  "buy-first",
  "cannot-store",
  "changes-form",
  "container-full",
  "costume-may-be-stuck",
  "costume-set",
  "costume-stuck",
  "costume-twice",
  "deathbank-at-risk",
  "deathbank-fee",
  "deathbank-order",
  "diary",
  "easy-to-replace",
  "fill-bag",
  "fill-deathbank",
  "fill-pile",
  "ghost-storage",
  "inventory-full",
  "level",
  "level-to-wear",
  "lost-with-boat",
  "new-bag",
  "no-account",
  "no-bag",
  "no-container",
  "no-such-place",
  "no-time",
  "not-a-costume",
  "not-cargo",
  "not-enough-coins",
  "not-known",
  "not-owned",
  "not-sold",
  "not-there",
  "not-tradeable",
  "not-ultimate",
  "not-wearable",
  "noted-cargo",
  "only-coins",
  "opens-bag",
  "pile-gone",
  "pile-grind-too-long",
  "pile-risk",
  "pile-too-long",
  "pile-unsafe",
  "player-keeps",
  "quest",
  "sell-first",
  "slot-taken",
  "spare",
  "stash-set",
  "thrown-away",
  "too-few-free-slots",
  "too-long",
  "tool-store",
  "two-bags",
  "unknown-item",
  "untradeable-in-bag",
  "wrong-content",
  "wrong-form",
] as const;
export type FindingCode = (typeof findingCodes)[number];

export type Finding = {
  code: FindingCode;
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

/** Checks one step, starting from where everything is before it. */
export function checkStep(
  before: Storages,
  { moves, newBag = false, activity }: Step,
  { items, account, settings = {} }: Context,
): Checked {
  const after = copy(before);
  const problems: Finding[] = [];
  const notes: Finding[] = [];
  const problem = (code: FindingCode, message: string, ids?: number[]) =>
    problems.push({ code, message, ...(ids && { items: ids }) });
  const note = (code: FindingCode, message: string, ids?: number[]) =>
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
      if (place && !place.observed)
        problem(
          "not-known",
          `It is not known what is in ${stashLabel(from)}, so look inside it in the game first.`,
          [id],
        );
      else
        problem(
          "not-there",
          `${stashLabel(from)} has ${taken} ${names([id])}, not ${quantity}.`,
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
  if (activity) checkActivity(activity);

  const used = slotsFor(stacksIn(after, inventory), items);
  const bagUsed = slotsFor(stacksIn(after, lootingBag), items);
  const free = inventorySize - used;
  if (free < 0)
    problem(
      "inventory-full",
      `The inventory would need ${used} slots and has ${inventorySize}.`,
    );
  else if (activity?.freeSlots && free < activity.freeSlots)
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
      } else if (Object.hasOwn(capacity, name)) needContainer(name);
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
      } else if (Object.hasOwn(capacity, name))
        checkContainer(name, place, ids);
      else if (Object.hasOwn(toolStores, name))
        checkToolStore(name, place, ids);
      else
        problem(
          "cannot-store",
          `There are no rules yet for putting ${names(ids)} in ${stashLabel(name)}.`,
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
        `${stashLabel(name)} only takes its whole set: ${stashPieces(name).join(", ")}.`,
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

  function checkActivity(activity: Activity) {
    const { name, unsafe, tripMinutes, hours, needs } = activity;
    const { deathpileHours: most } = settings;
    for (const place of after.places.values()) {
      if (!place.stacks.length) continue;
      if (unsafe && isDeathbank(place))
        problem(
          "deathbank-at-risk",
          `Dying at ${name} would lose everything in ${place.name}, so take it out first.`,
        );
      if (!isPile(place)) continue;
      if (most === 0)
        problem("pile-grind-too-long", "Deathpiles are turned off.");
      else if (most !== undefined && hours === undefined)
        problem(
          "no-time",
          `Say how many kills ${name} is for, as deathpiles are only fine for up to ${amount(most, "hours")}.`,
        );
      else if (most !== undefined && hours !== undefined && hours > most)
        problem(
          "pile-grind-too-long",
          `${name} takes ${Number(hours.toFixed(2))} hours in all, and deathpiles are only fine for up to ${amount(most, "hours")}.`,
        );
      else if (tripMinutes === undefined || tripMinutes >= pileTripMinutes)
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
