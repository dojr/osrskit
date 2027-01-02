/**
 * What a page, an MCP server or a model uses to plan with. All that goes in and
 * comes out can be sent as JSON, and none of it needs a browser.
 *
 * A plan only says what to do. What an activity needs, whether it is safe and
 * how long it takes is looked up here, so that a plan cannot be wrong about it.
 */
import { z } from "zod";
import type { Export } from "../storage/export-file";
import { stashLabel } from "../storage/stash.ts";
import type { ItemBook, Skill } from "@osrskit/game-data/item-facts";
import { items as allItems } from "@osrskit/game-data/items";
import { levelForXp, xpForLevel } from "../character/character.ts";
import { unmet, withExperience, type AccountFacts } from "./account-facts.ts";
import type { Answers, ItemPlan } from "./answers.ts";
import {
  checkStep,
  type Activity,
  type Checked,
  type Finding,
  type Move,
} from "./check.ts";
import { grindNames, grinds, type GrindName, type Training } from "./grinds.ts";
import { hintFor, type Hint } from "./item-hints.ts";
import { packAndStore, sourceRank, type Packed, type Wanted } from "./pack.ts";
import { stashUnits } from "../storage/stash-sets.ts";
import { capacity, easiestDeathbank, lootingBags } from "./storage-rules.ts";
import {
  add,
  copy,
  deathbankName,
  inventory,
  isDeathbank,
  label,
  lootingBag,
  nowhere,
  readStorages,
  shop,
  stacksIn,
  take,
  type Place,
  type Stack,
  type Storages,
} from "./storages.ts";
import { styles, suggestPotions } from "./supplies.ts";
import { takesFor, usesFor, type Takes, type Use } from "./uses.ts";

const itemSchema = z
  .union([z.int().positive(), z.string().min(1)])
  .describe(
    'The ID of an item, or its name as the storages have it, such as "Shark" or "Shark (noted)".',
  );
/** An item by ID, or by the name that storages are listed with here. */
export type ItemRef = z.infer<typeof itemSchema>;

const stackSchema = z.strictObject({
  item: itemSchema,
  quantity: z.int().positive(),
});
/** How much of an activity. Which one it takes goes by what `grinds.ts` says. */
const amounts = {
  kills: z.int().positive().optional(),
  xp: z
    .int()
    .positive()
    .optional()
    .describe(
      "For training, the XP to reach in its skill. Level 99 is at 13034431.",
    ),
};
const storageSchema = z
  .string()
  .min(1)
  .describe(
    'The name of a storage. "Nowhere" throws something away, and "Shop" is where things are bought and sold.',
  );

/** Something to do, as anyone can propose it. */
export const planSchema = z.strictObject({
  steps: z
    .array(
      z.strictObject({
        moves: z.array(
          z.strictObject({
            ...stackSchema.shape,
            from: storageSchema,
            to: storageSchema,
            as: itemSchema
              .optional()
              .describe(
                "What it is turned into first: the item of a note, or a form that can be traded.",
              ),
          }),
        ),
        newBag: z
          .boolean()
          .optional()
          .describe(
            "Whether a looting bag is bought first. Emptying one destroys it.",
          ),
        activity: z
          .enum(grindNames)
          .optional()
          .describe("What is done then, or nothing to only move things."),
        ...amounts,
      }),
    )
    .min(1),
});
export type Plan = z.infer<typeof planSchema>;

/** What a player wants to bring, from which a whole plan is worked out. */
export const setupSchema = z.strictObject({
  activity: z.enum(grindNames),
  ...amounts,
  worn: z.array(itemSchema),
  inventory: z.array(stackSchema),
  pouch: z
    .array(stackSchema)
    .optional()
    .describe("Runes for the rune pouch, or nothing to leave it as it is."),
  styles: z
    .array(z.enum(styles))
    .optional()
    .describe("The combat styles that are used. Adds potions for them."),
  potions: z
    .array(stackSchema)
    .optional()
    .describe("These potions exactly, instead of ones for the styles."),
  fill: itemSchema.optional().describe("What the slots left are for, as food."),
  leave: storageSchema
    .optional()
    .describe("A new deathbank or deathpile to leave everything else in."),
  keep: z
    .array(itemSchema)
    .optional()
    .describe("To carry even if there is another or it is easy to replace."),
  drop: z.array(itemSchema).optional().describe("To get rid of."),
  sell: z.array(itemSchema).optional().describe("To sell first."),
  convert: z
    .array(itemSchema)
    .optional()
    .describe("To make tradeable even though that loses what is inside."),
});
export type Setup = z.infer<typeof setupSchema>;

/** A storage as the game last showed it. */
export type SeenStorage = {
  name: string;
  category: string;
  /** False if it was never looked into, so that nothing says what is in it. */
  known: boolean;
  seen?: string;
  /** Of being logged in, until a deathpile is gone. As of when it was seen. */
  minutesLeft?: number;
  /** Points and other counters have no ID. */
  items: { id?: number; name: string; quantity: number }[];
};

/** Which export something is worked out from. */
export type Source = {
  character?: string;
  /** When any of its storages last changed. */
  seen?: string;
};
export type Observed = Source & { storages: SeenStorage[] };

/** How long an activity takes, and whose rate that goes by. */
export type StepTime = {
  hours: number;
  from: "player" | "estimate" | "wiki";
} & (
  | { killsAnHour: number }
  | {
      xpAnHour: number;
      /** What there is to gain until the XP that was asked for. */
      left: number;
    }
);

export type SimulatedStep = {
  activity?: GrindName;
  problems: Finding[];
  notes: Finding[];
  slots: Checked["slots"];
  time?: StepTime;
  /** What would be in each storage that is no longer as it was observed. */
  changed: { name: string; items: NamedStack[] }[];
};
export type NamedStack = Stack & { name: string };

/** What would happen. None of it has been done in the game. */
export type Simulated = {
  source: Source;
  /** Whether it can be done, so there are no problems in it or in any step. */
  ok: boolean;
  /** About the plan as a whole. */
  problems: Finding[];
  notes: Finding[];
  /** Of the activities, or nothing if that is not known for all of them. */
  hours?: number;
  steps: SimulatedStep[];
};

/** An item that is carried and not in the setup, so the player has to say why. */
export type ItemQuestion = {
  /** The item itself, which an answer is about, also if they are notes. */
  id: number;
  name: string;
  stacks: NamedStack[];
  /**
   * Where it ends up with the answers so far. It only takes no slot if it is put
   * away or left behind.
   */
  goes: "inventory" | "bag" | "left" | "stored" | "behind";
  /** Which storage it is put away in. */
  place?: string;
  hint?: Hint;
  /** Ways to use it up, the best first. Empty if none are known. */
  uses: Use[];
  /** The way that it is used up, if the player chose one or there is only one. */
  using?: Use;
  /** How long that takes, if there is such a way. */
  takes?: Takes;
};

export type Suggested = {
  plan: Plan;
  simulated: Simulated;
  /** In the order that things were found in, whatever was answered. */
  questions: ItemQuestion[];
  /**
   * Slots for potions and food, now and once all that the player wants to use up
   * is gone and what it was made into is there. Below zero if it does not fit.
   */
  room: { now: number; usedUp: number };
  /**
   * How long it takes to use that up, with getting what is missing for it.
   * `unknown` has the items for which that is not known, or not for all of it.
   */
  prep: {
    hours: number;
    unknown: string[];
    /** How long training takes after it, if some of it gives XP in the skill. */
    training?: number;
  };
  /** Where everything ends up that is not in the setup. */
  rest: Record<
    "worn" | "bag" | "inventory" | "left" | "dropped" | "sold" | "alongside",
    NamedStack[]
  > & { stored: { name: string; set?: string; items: NamedStack[] }[] };
  /** What was added to the setup, and has to be bought or is not there. */
  potions: NamedStack[];
  bought: NamedStack[];
  missing: NamedStack[];
};

/** Whether everything that is not brought can be in a deathbank, and is. */
export type DeathbankUse =
  | { leave: string }
  | {
      leave?: undefined;
      why: "unsafe" | "unwanted" | "in-use" | "locked";
    };

/** STASH units go by where they are, as on the rest of the site. */
const placeIds = new Map(stashUnits.map((id) => [stashLabel(id), id]));
const placeId = (name: string) => placeIds.get(name) ?? name;
const isFilledDeathbank = (place: Place) =>
  isDeathbank(place) && place.stacks.length > 0;
/** Whether what goes there is not theirs anymore. */
const isGone = (place: string) => place === nowhere || place === shop;

/** Starts from one export. A newer one needs a new planner. */
export function openPlanner({
  from,
  account,
  answers = {},
  rates = {},
  carried = [],
  items = allItems,
}: {
  from: Export;
  account?: AccountFacts;
  answers?: Answers;
  /** Kills an hour as rate.ts estimates them, for grinds they gave none for. */
  rates?: Partial<Record<GrindName, number>>;
  /** Items that cannot be left in a deathbank, as they are made after that. */
  carried?: number[];
  items?: ItemBook;
}): Planner {
  const start = readStorages(from, items);
  const { points } = start;
  const source: Source = {
    character: from.character,
    seen: from.containers
      .flatMap(({ updatedAt }) => updatedAt ?? [])
      .reduce<string | undefined>(
        (last, time) => (last && last > time ? last : time),
        undefined,
      ),
  };
  const context = {
    items,
    account,
    settings: {
      unsafeDeathpiles: answers.unsafeDeathpiles,
      deathpileHours: answers.deathpileHours,
    },
  };
  const named = (stacks: Stack[]): NamedStack[] =>
    stacks.map(({ id, quantity }) => ({
      id,
      name: label(id, items),
      quantity,
    }));
  const answersFor = (name: GrindName) => answers.activities?.[name] ?? {};
  /** What the player wants to do with an item, or with what a note is for. */
  const answerFor = (id: number) => answers.items?.[items.get(id)?.id ?? id];
  const planFor = (id: number): ItemPlan | undefined => answerFor(id)?.plan;
  const activityFor = (name: GrindName): Activity => {
    const { tripMinutes } = answersFor(name);
    const { activity } = grinds[name];
    return { ...activity, ...(tripMinutes && { tripMinutes }) };
  };

  /** Every storage as the export has it, and when it was last seen. */
  function observed(): Observed {
    return {
      ...source,
      storages: from.containers.map(
        ({
          name,
          category,
          observed: known,
          updatedAt,
          deathpile,
          items: list,
        }) => ({
          name: stashLabel(name),
          category,
          known,
          seen: updatedAt,
          minutesLeft: deathpile?.minutesLeft,
          items: list.map(({ id, name, quantity }) =>
            id > 0
              ? { id, name: items.get(id) ? label(id, items) : name, quantity }
              : { name, quantity },
          ),
        }),
      ),
    };
  }

  /** The IDs in these stacks that something refers to. */
  function idsOf(ref: ItemRef, stacks: Stack[]) {
    const name = typeof ref === "string" && ref.toLowerCase();
    const ids = stacks
      .map(({ id }) => id)
      .filter((id) =>
        name ? label(id, items).toLowerCase() === name : id === ref,
      );
    return [...new Set(ids)];
  }
  /** An item that does not have to be anywhere yet. */
  const anyId = (ref: ItemRef) =>
    typeof ref === "number" ? items.get(ref) && ref : items.find(ref)?.id;

  type Proposed = Plan["steps"][number]["moves"][number];
  function readMove({ item, quantity, from, to, as }: Proposed, now: Storages) {
    const place = placeId(from);
    const unknown = (ref: ItemRef): Finding => ({
      code: "unknown-item",
      message: `There is no item called ${ref}.`,
    });
    const found = idsOf(item, place === shop ? [] : stacksIn(now, place));
    if (found.length > 1)
      return {
        code: "ambiguous-item",
        message: `${from} has several kinds of ${item}, so say which with an ID: ${found.join(", ")}.`,
        items: found,
      } satisfies Finding;
    const id = found[0] ?? anyId(item);
    if (id === undefined) return unknown(item);
    const move: Move = { id, quantity, from: place, to: placeId(to) };
    if (as === undefined) return move;
    // Several items can share a name, so a note's own item goes first.
    const own = items.get(id);
    const form =
      typeof as === "string" && own?.name.toLowerCase() === as.toLowerCase()
        ? own.id
        : anyId(as);
    return form === undefined ? unknown(as) : { ...move, as: form };
  }

  /** How long it takes to train from some XP to more. */
  function trainingTime(
    { rates }: Training,
    { from, to, own }: { from: number; to: number; own?: number },
  ): StepTime | undefined {
    const left = Math.max(0, to - from);
    if (own) return { hours: left / own, xpAnHour: own, left, from: "player" };
    const start = levelForXp(from);
    const now = rates.findLast(([level]) => level <= start)?.[1];
    if (!now) return;
    const hours = rates.reduce((sum, [level, xpAnHour], index) => {
      const next = rates[index + 1];
      const until = next ? Math.min(to, xpForLevel(next[0])) : to;
      const gained = until - Math.max(from, xpForLevel(level));
      return sum + Math.max(0, gained) / xpAnHour;
    }, 0);
    const xpAnHour = hours ? Math.round(left / hours) : now;
    return { hours, xpAnHour, left, from: "wiki" };
  }

  /** How long each step takes, as far as that is known. XP carries over. */
  function timesOf({ steps }: Plan, from = account) {
    const reached = { ...from?.xp };
    return steps.map(({ activity, kills, xp }): StepTime | undefined => {
      if (!activity) return;
      const grind = grinds[activity];
      const own = answersFor(activity);
      if (grind.counts === "xp") {
        const has = reached[grind.skill];
        if (has === undefined || !xp) return;
        reached[grind.skill] = Math.max(has, xp);
        return trainingTime(grind, { from: has, to: xp, own: own.xpAnHour });
      }
      if (!kills) return;
      const estimate = rates[activity];
      const killsAnHour = own.killsAnHour ?? estimate ?? grind.rate.perHour;
      return {
        hours: kills / killsAnHour,
        killsAnHour,
        from: own.killsAnHour ? "player" : estimate ? "estimate" : "wiki",
      };
    });
  }

  /** Every storage that is not as it was, with what is in it now. */
  const changedFrom = (now: Storages) =>
    [...now.places.values()].flatMap(({ name, stacks }) => {
      const before = new Map(
        stacksIn(start, name).map(({ id, quantity }) => [id, quantity]),
      );
      const same =
        before.size === stacks.length &&
        stacks.every(({ id, quantity }) => before.get(id) === quantity);
      return same ? [] : [{ name: stashLabel(name), items: named(stacks) }];
    });

  /**
   * Goes through a plan without changing anything, and says what would happen
   * and what is wrong with it. Each step starts where the last one ended.
   */
  function check(plan: Plan, limits: { hours?: number } = {}): Simulated {
    let now = start;
    const times = timesOf(plan);
    /** How long an activity takes over all of its steps, if that is known. */
    const hoursIn = (name: GrindName) =>
      plan.steps.reduce<number | undefined>(
        (sum, { activity }, index) =>
          activity !== name || sum === undefined
            ? sum
            : times[index] && sum + times[index].hours,
        0,
      );
    const steps = plan.steps.map((step, index): SimulatedStep => {
      const { newBag, activity } = step;
      const moves: Move[] = [];
      const wrong: Finding[] = [];
      for (const proposed of step.moves) {
        const move = readMove(proposed, now);
        if ("code" in move) wrong.push(move);
        else moves.push(move);
      }
      const kept = moves
        .filter(({ id, to }) => isGone(to) && planFor(id) === "keep")
        .map(({ id }) => id);
      if (kept.length)
        wrong.push({
          code: "player-keeps",
          message: `The player wants to keep ${named(
            kept.map((id) => ({ id, quantity: 1 })),
          )
            .map(({ name }) => name)
            .join(", ")}.`,
          items: kept,
        });
      const { after, problems, notes, slots } = checkStep(
        now,
        {
          moves,
          newBag,
          activity: activity && {
            ...activityFor(activity),
            hours: hoursIn(activity),
          },
        },
        context,
      );
      now = after;
      return {
        activity,
        problems: [...wrong, ...problems],
        notes,
        slots,
        time: times[index],
        changed: changedFrom(after),
      };
    });

    const problems: Finding[] = [];
    if (account && !account.ultimate)
      problems.push({
        code: "not-ultimate",
        message: "The planner only knows the rules for Ultimate Ironmen.",
      });
    const untimed = steps.filter(({ activity, time }) => activity && !time);
    const hours = steps.reduce((sum, { time }) => sum + (time?.hours ?? 0), 0);
    if (limits.hours !== undefined) {
      if (untimed.length)
        problems.push({
          code: "no-time",
          message: `It is not known how long ${untimed.map(({ activity }) => activity).join(", ")} takes. Say how many kills it is for or, for training, which XP to reach. That also needs the XP they have now.`,
        });
      if (hours > limits.hours)
        problems.push({
          code: "too-long",
          message: `This takes ${hours.toFixed(1)} hours, and there are ${limits.hours}.`,
        });
    }
    return {
      source,
      ok: !problems.length && steps.every((step) => !step.problems.length),
      problems,
      notes: account
        ? []
        : [
            {
              code: "no-account",
              message:
                "Levels, quests and diaries are not checked, as it is not known which this character has.",
            },
          ],
      ...(!untimed.length && { hours }),
      steps,
    };
  }

  /** Works out a plan that brings a setup and finds a place for the rest. */
  function suggest(setup: Setup): Suggested {
    const { activity: name, kills, xp } = setup;
    const grind = grinds[name];
    const skill = grind.counts === "xp" ? grind.skill : undefined;
    const activity = activityFor(name);
    const unknown: Finding[] = [];
    // Several colours can share a name. Any will do, so it is the closest one.
    const owned = [...start.places.values()]
      .toSorted((a, b) => sourceRank(a) - sourceRank(b))
      .flatMap(({ stacks }) => stacks);
    const idsFor = (ref: ItemRef) => {
      const ids = idsOf(ref, owned);
      const id = ids.length ? undefined : anyId(ref);
      if (id !== undefined) return [id];
      if (!ids.length)
        unknown.push({
          code: "unknown-item",
          message: `There is no item called ${ref}.`,
        });
      return ids;
    };
    const keep = setup.keep?.flatMap(idsFor) ?? [];
    const drop = setup.drop?.flatMap(idsFor) ?? [];
    const sell = setup.sell?.flatMap(idsFor) ?? [];
    // What the setup says is for this once, so it goes before what was answered.
    const said = new Set([...keep, ...drop, ...sell]);
    const answered = (plan: ItemPlan) =>
      owned
        .map(({ id }) => id)
        .filter((id) => planFor(id) === plan && !said.has(id));
    const bring = (item: ItemRef, quantity = 1): Stack[] =>
      idsFor(item)
        .slice(0, 1)
        .map((id) => ({ id, quantity }));
    const bringAll = (list: Setup["inventory"]) =>
      list.flatMap(({ item, quantity }) => bring(item, quantity));
    const wanted: Wanted = {
      worn: setup.worn.flatMap((item) => bring(item)),
      inventory: bringAll(setup.inventory),
      pouch: setup.pouch && bringAll(setup.pouch),
      leave: setup.leave,
      carry: carried,
      keep: [...keep, ...answered("keep")],
      drop: [...drop, ...answered("discard")],
      sell,
      convert: setup.convert?.flatMap(idsFor),
    };
    const packWith = (more: Partial<Wanted>, from = start) =>
      packAndStore(from, { ...wanted, ...more }, activity, context);
    const roomIn = ({ checked }: Packed) =>
      checked.slots.free - (activity.freeSlots ?? 0);
    const bare = packWith({});
    const now = roomIn(bare);
    const used = answered("use").length
      ? questionsAbout(bare, owned, now, skill).filter(isUsed)
      : [];
    // All of it comes along until it is used up, with what that takes.
    const working = used.length
      ? roomIn(
          packWith({
            carry: [...carried, ...used.map(({ id }) => id)],
            ...takenFor(used, wanted),
          }),
        )
      : now;
    const room = {
      now,
      usedUp: used.length
        ? roomIn(
            packWith({ carry: [...carried, ...madeOf(used)] }, usedUp(used)),
          )
        : now,
    };
    const potions = setup.potions
      ? bringAll(setup.potions)
      : potionsFor(setup, wanted, now, (inventory) =>
          roomIn(packWith({ inventory })),
        );
    const fill = setup.fill === undefined ? undefined : idsFor(setup.fill)[0];
    const packed =
      potions.length || fill !== undefined
        ? packWith({ inventory: [...wanted.inventory, ...potions], fill })
        : bare;
    const { moves, newBag } = packed.step;
    const plan: Plan = {
      steps: [
        {
          moves: moves.map(({ id, quantity, from, to, as }) => ({
            item: id,
            quantity,
            from: stashLabel(from),
            to: stashLabel(to),
            ...(as !== undefined && { as }),
          })),
          ...(newBag && { newBag }),
          activity: name,
          ...(kills && { kills }),
          ...(xp && { xp }),
        },
      ],
    };
    const simulated = check(plan);
    // The plan itself cannot say what it goes without.
    const missing = [
      ...unknown,
      ...packed.checked.problems.filter(({ code }) => code === "not-owned"),
    ];
    const { extra, dropped, sold, bought, alongside, store } = packed;
    const questions = questionsAbout(packed, owned, working, skill);
    return {
      plan,
      simulated: {
        ...simulated,
        ok: simulated.ok && !missing.length,
        problems: [...simulated.problems, ...missing],
      },
      questions,
      room,
      prep: prepOf(questions, setup),
      rest: {
        worn: named(extra.worn),
        bag: named(extra.bag),
        inventory: named(extra.inventory),
        left: named(extra.left),
        dropped: named(dropped),
        sold: named(sold),
        alongside: named(alongside),
        stored: store.map(({ place, set, stacks }) => ({
          name: stashLabel(place),
          set,
          items: named(stacks),
        })),
      },
      potions: named(potions),
      bought: named(bought),
      missing: named(packed.missing),
    };
  }

  /** What is carried besides the setup, in the order that it was found in. */
  function questionsAbout(
    { extra, dropped, store, step }: ReturnType<typeof packAndStore>,
    owned: Stack[],
    slots: number,
    /** The skill that is trained, as whatever gives XP in it helps. */
    skill?: Skill,
  ): ItemQuestion[] {
    // What was in the bag already and stays there.
    const inBag = stacksIn(start, lootingBag).map((stack) => ({ ...stack }));
    for (const move of step.moves)
      if (move.from === lootingBag) take(inBag, move);
    const questions = new Map<
      number,
      Omit<ItemQuestion, "stacks" | "uses" | "using"> & { stacks: Stack[] }
    >();
    const ask = (
      stacks: Stack[],
      goes: ItemQuestion["goes"],
      place?: string,
    ) => {
      for (const stack of stacks) {
        const id = items.get(stack.id)?.id ?? stack.id;
        if (lootingBags.includes(id)) continue;
        const same = questions.get(id);
        const hint = hintFor(id, start, items);
        if (same) add(same.stacks, stack);
        else
          questions.set(id, {
            id,
            name: label(id, items),
            stacks: [{ ...stack }],
            goes,
            ...(place && { place: stashLabel(place) }),
            ...(hint && { hint }),
          });
      }
    };
    // Where it takes the most room goes first, if it is in several.
    ask(extra.inventory, "inventory");
    ask(extra.bag, "bag");
    if (!extra.left.length) ask(inBag, "bag");
    ask(extra.left, "left");
    // What goes in something that is carried takes no slot, so nobody has to say.
    for (const { place, stacks } of store)
      if (!Object.hasOwn(capacity, place)) ask(stacks, "stored", place);
    ask(dropped, "behind");
    const order = new Map(
      owned
        .map(({ id }) => items.get(id)?.id ?? id)
        .toReversed()
        .map((id, index) => [id, -index]),
    );
    return [...questions.values()]
      .toSorted((a, b) => order.get(a.id)! - order.get(b.id)!)
      .map((question) => {
        const { id, stacks } = question;
        const quantity = stacks.reduce((sum, stack) => sum + stack.quantity, 0);
        const uses = usesFor(
          { id, quantity },
          { items, account, owned, slots },
        );
        const { plan, how, hours } = answerFor(id) ?? {};
        const using =
          plan !== "use"
            ? undefined
            : uses.length === 1
              ? uses[0]
              : uses.find((use) => use.id === how);
        const helps = uses.some(
          ({ locked, missing, experience }) =>
            !locked.length &&
            !missing.length &&
            experience.some((gains) => gains.skill === skill),
        );
        return {
          ...question,
          ...(helps && {
            hint: { plan: "use" as const, why: `it gives ${skill} XP` },
          }),
          stacks: named(stacks),
          uses,
          ...(using && { using, takes: takesFor(using, hours) }),
        };
      });
  }

  /**
   * A planner that starts once these are used up, as far as they can be. Nothing
   * of it was seen in the game, so what it calls observed is only expected.
   */
  function prepared(questions: ItemQuestion[]): Planner {
    const { places } = usedUp(questions);
    const written = new Set<string>();
    const containers = from.containers.map((container) => {
      const { name, items: list } = container;
      // Parts of a storage that share a name are read as one.
      const stacks = written.has(name)
        ? []
        : stacksIn({ places, points }, name);
      written.add(name);
      return {
        ...container,
        items: [
          ...list.filter(({ id, name }) => id <= 0 && points.has(name)),
          ...stacks.map(({ id, quantity }) => ({
            id,
            name: items.get(id)?.name ?? label(id, items),
            noted: !!items.get(id)?.noted,
            quantity,
          })),
        ],
      };
    });
    return openPlanner({
      from: { ...from, containers },
      account: account && withExperience(account, gainedFrom(questions)),
      answers,
      rates,
      carried: [...carried, ...madeOf(questions.filter(isUsed))],
      items,
    });
  }

  /** What using these up makes. */
  const madeOf = (used: ItemQuestion[]) =>
    used.flatMap(({ using }) => using?.makes?.id ?? []);

  /** A setup with one of everything that it takes to use these up. */
  function takenFor(used: ItemQuestion[], setup: Wanted) {
    const oneOfEach = (list: { id: number }[]): Stack[] =>
      [...new Set(list.map(({ id }) => id))].map((id) => ({ id, quantity: 1 }));
    const wears = oneOfEach(used.flatMap(({ using }) => using?.wears ?? []));
    const slots = new Set(wears.map(({ id }) => items.get(id)?.slot));
    return {
      // These go where the setup has something else, which is for later.
      worn: [
        ...setup.worn.filter(({ id }) => !slots.has(items.get(id)?.slot)),
        ...wears,
      ],
      inventory: [
        ...setup.inventory,
        ...oneOfEach(used.flatMap(({ using }) => using?.brings ?? [])),
      ],
    };
  }

  /**
   * Long safe grinds are done with everything else in a deathbank. Dying loses
   * what is in one already, so then it stays as it is.
   */
  function deathbankFor(name: GrindName): DeathbankUse {
    if (grinds[name].activity.unsafe) return { why: "unsafe" };
    if ([...start.places.values()].some(isFilledDeathbank))
      return { why: "in-use" };
    if (account && unmet(easiestDeathbank.needs, account).length)
      return { why: "locked" };
    if (answersFor(name).deathbank === false) return { why: "unwanted" };
    return { leave: deathbankName(easiestDeathbank.name) };
  }

  /** Whether the player wants to use it up, and can. */
  const isUsed = ({ id, using }: ItemQuestion) =>
    planFor(id) === "use" && !using?.locked.length;

  /** The storages once the player used up what they want to, as far as they can. */
  function usedUp(questions: ItemQuestion[]) {
    const after = copy(start);
    for (const { id, using } of questions.filter(isUsed)) {
      let left = using?.uses ?? Infinity;
      for (const { stacks } of after.places.values())
        for (const stack of [...stacks])
          if (left > 0 && (items.get(stack.id)?.id ?? stack.id) === id)
            left -= take(stacks, { id: stack.id, quantity: left });
      if (!using?.makes) continue;
      const { makes } = using;
      const made = {
        id: items.noteOf(makes.id) ?? makes.id,
        quantity: makes.quantity,
      };
      // It goes with what there is of it already, so that it takes one slot.
      const place = [lootingBag, inventory]
        .map((name) => stacksIn(after, name))
        .find((stacks) => stacks.some((stack) => stack.id === made.id));
      add(place ?? stacksIn(after, inventory), made);
    }
    return after;
  }

  /** The XP that using these up gives, as far as they can be. */
  const gainedFrom = (questions: ItemQuestion[]) =>
    questions.filter(isUsed).flatMap(({ using }) => using?.experience ?? []);

  function prepOf(
    questions: ItemQuestion[],
    { activity, xp }: Setup,
  ): Suggested["prep"] {
    const using = questions.filter(isUsed);
    const grind = grinds[activity];
    const gained = gainedFrom(questions);
    const training =
      grind.counts === "xp" && gained.some(({ skill }) => skill === grind.skill)
        ? timesOf(
            { steps: [{ moves: [], activity, xp }] },
            account && withExperience(account, gained),
          )[0]
        : undefined;
    return {
      hours: using.reduce((sum, { takes }) => sum + (takes?.hours ?? 0), 0),
      unknown: using
        .filter(({ takes }) => takes?.open !== false)
        .map(({ name }) => name),
      ...(training && { training: training.hours }),
    };
  }

  /**
   * Potions for the slots that a setup leaves. Taking them out of a storage can
   * need slots of its own, so it asks for fewer until they fit.
   */
  function potionsFor(
    setup: Setup,
    wanted: Wanted,
    room: number,
    roomWith: (inventory: Stack[]) => number,
  ) {
    const grind = grinds[setup.activity];
    if (!setup.styles || grind.counts !== "kills") return [];
    const { prayerShare } = grind;
    const { damagePrayer = "always" } = answersFor(setup.activity);
    let slots = room;
    while (slots > 0) {
      const potions = suggestPotions({
        slots,
        styles: setup.styles,
        prayerShare: prayerShare[damagePrayer],
        setup: [...wanted.worn, ...wanted.inventory],
        storages: start,
        items,
      });
      const left = roomWith([...wanted.inventory, ...potions]);
      if (left >= 0) return potions;
      slots += left;
    }
    return [];
  }

  return { observed, check, suggest, prepared, deathbankFor };
}
export type Planner = {
  observed: () => Observed;
  check: (plan: Plan, limits?: { hours?: number }) => Simulated;
  suggest: (setup: Setup) => Suggested;
  prepared: (questions: ItemQuestion[]) => Planner;
  deathbankFor: (name: GrindName) => DeathbankUse;
};
