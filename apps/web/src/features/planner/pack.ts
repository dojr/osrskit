/** Works out where an Ultimate Ironman's items go for an activity. */
import { incompletePieces, completableSets } from "../storage/house-sets.ts";
import type { WornSlot } from "@osrskit/game-data/item-facts";
import { fillStash, stashUnits } from "../storage/stash-sets.ts";
import {
  bagSize,
  capacity,
  easyToReplace,
  lootingBags,
  shopStock,
  toolStores,
  tradeableForm,
  worthCarrying,
} from "./storage-rules.ts";
import {
  type Stack,
  type Place,
  type Storages,
  inventory,
  worn,
  lootingBag,
  nowhere,
  shop,
  runePouch,
  coins,
  isDeathbank,
  isPile,
  add,
  take,
  copy,
  stacksIn,
  slotsFor,
  label,
  houseRows,
  total,
  asRow,
  containerFor,
  isSpare,
} from "./storages.ts";
import {
  type Move,
  type Activity,
  type Step,
  type Checked,
  type Context,
  checkStep,
} from "./check.ts";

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
  /** What is carried all the same then, such as what is used up first. */
  carry?: number[];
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
export function sourceRank(place: Place) {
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

  // Dying empties the bag. Otherwise only what has to go comes out of it.
  const unwanted = ({ id }: Stack) =>
    !!wanted.sell?.includes(id) || !!wanted.drop?.includes(id);
  const inBag = wanted.leave ? [] : stacksIn(pool, lootingBag);
  // Whatever else is carried now has to go somewhere.
  const rest: { stack: Stack; from: string }[] = [];
  for (const place of sources) {
    const comesAlong = opened.has(place);
    if (
      comesAlong ||
      place.name === worn ||
      place.name === inventory ||
      (place.name === runePouch && wanted.pouch) ||
      (place.name === lootingBag && wanted.leave) ||
      (isDeathbank(place) && activity.unsafe)
    )
      for (const stack of place.stacks) {
        rest.push({ stack: { ...stack }, from: place.name });
        if (comesAlong) alongside.push({ ...stack });
      }
  }
  for (const stack of inBag.filter(unwanted))
    rest.push({ stack: { ...stack }, from: lootingBag });
  const isBag = ({ id }: Stack) => lootingBags.includes(id);
  const bagOpened =
    moves.some(({ from }) => from === lootingBag) || inBag.some(unwanted);
  const newBag = bagOpened || !rest.some(({ stack }) => isBag(stack));
  let bag = inBag
    .filter((stack) => !unwanted(stack))
    .map((stack) => ({ ...stack }));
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
  const orders = new Map(rest.map((entry) => [entry, order(entry)]));
  rest.sort((a, b) => orders.get(a)! - orders.get(b)!);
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
    if (wanted.leave && wanted.carry?.includes(item?.id ?? stack.id)) {
      extra.inventory.push({ ...stack });
      move(stack, from, inventory);
      continue;
    }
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
      wanted.keep,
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
 * sets are listed, as others could not be taken out again. What the player keeps
 * only goes in what is carried along.
 */
export function homesFor(
  extra: Stack[],
  storages: Storages,
  { items, account }: Context,
  keep: number[] = [],
): Home[] {
  const loose = extra.filter(
    ({ id }) => !items.get(id)?.noted && !keep.includes(id),
  );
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
  const money = loose.find(({ id }) => id === coins);
  if (money) home("LMS Coffer", [money]);
  return homes.sort((a, b) => b.slots - a.slots);
}
