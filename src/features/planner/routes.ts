/**
 * Compares starting a grind right away with using things up first. It only puts
 * together what the planner works out, so every route is a checked plan.
 */
import type { ItemBook, Skill } from "../../shared/item-facts.ts";
import { items as allItems } from "../../shared/items.ts";
import { unmet, type AccountFacts } from "./account-facts.ts";
import type { Answers } from "./answers.ts";
import { prayerBonus } from "./damage.ts";
import { grinds } from "./grinds.ts";
import type {
  ItemQuestion,
  NamedStack,
  Planner,
  Setup,
  Suggested,
} from "./planner.ts";
import { easiestDeathbank, pileTripMinutes } from "./storage-rules.ts";
import { scheduleFor, type Schedule } from "./schedule.ts";
import { deathbankName, deathpile } from "./storages.ts";
import {
  drains,
  hearts,
  prayerMinutes,
  prayerPotions,
  regeneration,
  usualReset,
} from "./supplies.ts";
import type { Takes, Use } from "./uses.ts";

export type RouteId = "now" | "pile" | "bank" | "balanced" | "full";
export type Prep = { id: number; name: string; use: Use; takes: Takes };
export type Route = {
  id: RouteId;
  /** What is used up first. */
  prep: Prep[];
  /** What is brought and where the rest goes, once that is done. */
  suggested: Suggested;
  /** What the storages have by then. Only for the first routes it was seen. */
  storages: ReturnType<Planner["observed"]>;
  hours: {
    prep: number;
    /** Of what is used up, the items that take longer than is known. */
    unknown: string[];
    /** Nothing if it is not known how many kills or how much XP it takes. */
    grind?: number;
    /** Between the trips, to fetch new supplies and to restock them. */
    between?: number;
    total?: number;
  };
  /** When it is done. Only if the hours are known in all, and what day it is. */
  schedule?: Schedule;
  /** How long one lasts, and how many it takes. Only if the player said so. */
  trip?: { minutes: number; count?: number };
  experience: { skill: Skill; amount: number }[];
  /** Supplies that all the trips together need more of than there is. */
  short: NamedStack[];
};
export type Compared = {
  routes: Route[];
  /** What the player wants to use up and can't yet, so no route has it. */
  waiting: { id: number; name: string; why: "no-way" | "locked"; use?: Use }[];
};

/** The most that a balanced route spends on prep, as a part of the grind. */
const balancedShare = 0.1;
/** The same if it is not known how long the grind takes. */
const balancedHours = 1;

export function compareRoutes({
  planner,
  setup,
  account,
  answers = {},
  today,
  items = allItems,
}: {
  /** The one that the setup is for, with these answers. */
  planner: Planner;
  setup: Setup;
  account?: AccountFacts;
  answers?: Answers;
  /** On the player's calendar, such as "2027-01-24". */
  today?: string;
  items?: ItemBook;
}): Compared {
  const own = answers.activities?.[setup.activity] ?? {};
  const now = planner.suggest(setup);
  const wanted = now.questions.filter(
    ({ id }) => answers.items?.[id]?.plan === "use",
  );
  const ready = wanted.filter(({ using }) => using && !using.locked.length);
  const waiting = wanted.flatMap(
    ({ id, name, using, uses }): Compared["waiting"] =>
      !using
        ? // What has no known way at all is up to the player.
          uses.length
          ? [{ id, name, why: "no-way" }]
          : []
        : using.locked.length
          ? [{ id, name, why: "locked", use: using }]
          : [],
  );

  const worn = setup.worn.flatMap((ref) =>
    typeof ref === "number" ? ref : (items.find(ref)?.id ?? []),
  );
  const counted = (stacks: { id?: number; quantity: number }[], name: string) =>
    stacks.reduce(
      (sum, { id, quantity }) =>
        id !== undefined && items.get(id)?.name === name ? sum + quantity : sum,
      0,
    );
  /** How long the prayer potions of a trip last. */
  function prayerLasts(suggested: Suggested) {
    if (!setup.styles) return;
    const brought = [
      ...suggested.potions,
      ...setup.inventory.flatMap(({ item, quantity }) => {
        const id = typeof item === "number" ? item : items.find(item)?.id;
        return id === undefined ? [] : [{ id, quantity }];
      }),
    ];
    return prayerMinutes({
      level: account?.levels.Prayer ?? 99,
      bonus: prayerBonus(worn),
      drain:
        drains.protection +
        drains.damage * (own.damagePrayer === "partly" ? 0.5 : 1),
      potions: prayerPotions.reduce(
        (sum, name) => sum + counted(brought, name),
        0,
      ),
      regenerations: counted(brought, regeneration),
    });
  }
  const lastsNow = prayerLasts(now);
  /**
   * Only the player knows how long a trip is, as monsters drop supplies too. What
   * they say is about how it is now, and more prayer makes it that much longer.
   */
  function tripOf(suggested: Suggested, atPile: boolean) {
    if (!own.tripMinutes) return;
    const lasts = prayerLasts(suggested);
    const minutes =
      lasts && lastsNow
        ? (own.tripMinutes * lasts) / lastsNow
        : own.tripMinutes;
    return atPile ? Math.min(minutes, pileTripMinutes - 1) : minutes;
  }

  function route(id: RouteId, prep: ItemQuestion[], leave?: string): Route {
    const from = prep.length ? planner.prepared(prep) : planner;
    const suggested =
      prep.length || leave ? from.suggest({ ...setup, leave }) : now;
    const done = prep.flatMap(({ id, name, using, takes }): Prep[] =>
      using && takes ? [{ id, name, use: using, takes }] : [],
    );
    const { hours: grind } = suggested.simulated;
    const minutes = tripOf(suggested, !!leave);
    const count =
      grind !== undefined && minutes
        ? Math.max(1, Math.ceil((grind * 60) / minutes))
        : undefined;
    // It starts with its supplies, so there is one reset less than trips.
    const resets = count && count - 1;
    const restocks =
      resets && own.restockTrips ? Math.floor(resets / own.restockTrips) : 0;
    const between =
      resets === undefined
        ? undefined
        : (resets * (own.resetMinutes ?? usualReset) +
            restocks * (own.restockMinutes ?? 0)) /
          60;
    const prepHours = done.reduce((sum, { takes }) => sum + takes.hours, 0);
    const unknown = done
      .filter(({ takes }) => takes.open)
      .map(({ name }) => name);
    const experience = new Map<Skill, number>();
    for (const { skill, amount } of done.flatMap(({ use }) => use.experience))
      experience.set(skill, (experience.get(skill) ?? 0) + amount);
    const storages = from.observed();
    const owned = storages.storages.flatMap(({ items }) => items);
    return {
      id,
      prep: done,
      suggested,
      storages,
      hours: {
        prep: prepHours,
        unknown,
        grind,
        between,
        ...(grind !== undefined && {
          total: prepHours + grind + (between ?? 0),
        }),
      },
      ...(grind !== undefined &&
        today && {
          schedule: scheduleFor({
            uses: done.map(({ use }) => use),
            prepHours,
            otherHours: grind + (between ?? 0),
            atLeast: unknown.length > 0,
            hoursADay: answers.hoursADay,
            deadline: own.deadline,
            today,
          }),
        }),
      ...(minutes && { trip: { minutes, count } }),
      experience: [...experience].map(([skill, amount]) => ({ skill, amount })),
      short: suggested.potions.flatMap(({ id, name, quantity }) => {
        const trips = hearts.includes(name) ? 1 : (count ?? 1);
        const more = quantity * trips - counted(owned, name);
        return more > 0 ? [{ id, name, quantity: more }] : [];
      }),
    };
  }

  /** What frees a slot soon and needs nothing that is not there already. */
  function worthIt() {
    const { hours: grind } = now.simulated;
    let left = grind === undefined ? balancedHours : grind * balancedShare;
    let room = now.room.now;
    const chosen: ItemQuestion[] = [];
    const quick = ready
      .filter(({ using, takes }) => !takes?.open && !using?.missing.length)
      .toSorted((a, b) => a.takes!.hours - b.takes!.hours);
    for (const question of quick) {
      const hours = question.takes!.hours;
      if (hours > left) break;
      const next = planner.prepared([...chosen, question]).suggest(setup);
      if (next.room.now <= room) continue;
      chosen.push(question);
      room = next.room.now;
      left -= hours;
    }
    return chosen;
  }

  const routes = [route("now", [])];
  /** Leaves everything else somewhere, if that can be done and is of use. */
  function leaveAt(id: RouteId, place: string) {
    const left = route(id, [], place);
    if (left.suggested.simulated.ok && left.suggested.room.now > now.room.now)
      routes.push(left);
  }
  if (answers.unsafeDeathpiles && own.tripMinutes) leaveAt("pile", deathpile);
  const { unsafe } = grinds[setup.activity].activity;
  if (!unsafe && account && !unmet(easiestDeathbank.needs, account).length)
    leaveAt("bank", deathbankName(easiestDeathbank.name));
  const balanced = worthIt();
  if (balanced.length) routes.push(route("balanced", balanced));
  // The same as the last one if that has all there is.
  if (ready.length > balanced.length) routes.push(route("full", ready));
  return { routes, waiting };
}
