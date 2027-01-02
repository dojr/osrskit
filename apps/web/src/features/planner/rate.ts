/**
 * Estimates how many a player kills in an hour, from their gear and what they
 * answered. It is apart from the planner, as the wiki's calculator is large.
 */
import type { ItemBook } from "@osrskit/game-data/item-facts";
import { items as allItems } from "@osrskit/game-data/items";
import { unmet, type AccountFacts, type Needs } from "./account-facts.ts";
import type { Answers } from "./answers.ts";
import {
  attacks,
  gear,
  knowsSpell,
  type Fighter,
  type Loadout,
} from "./damage.ts";
import { grinds, type GrindName } from "./grinds.ts";
import type { ItemRef, Observed, Setup } from "./planner.ts";
import { boosts, type Style } from "./supplies.ts";
import * as demons from "./tormented-demons.ts";

export type Rate = {
  /** With what they said about their Slayer task. Off it without an answer. */
  killsAnHour: number;
  onTask: number;
  offTask: number;
};

type Fight = {
  monster: string;
  /** Of the monster, in which most of the fight is. */
  phase?: string;
  killsAnHour: (fighter: Fighter, loadouts: Loadout[]) => number | undefined;
};
const fights: Partial<Record<GrindName, Fight>> = {
  "Tormented Demons": {
    monster: demons.name,
    phase: "Shielded",
    killsAnHour: demons.killsAnHour,
  },
};

const markOfDarkness = "Mark of Darkness";

/**
 * The best first. Nobody can look up whether a scroll was read, so those count
 * from the level they need.
 */
const prayers: Record<Style, { name: string; needs: Needs }[]> = {
  melee: [
    {
      name: "Piety",
      needs: { levels: { Prayer: 70, Defence: 70 }, quests: ["King's Ransom"] },
    },
    {
      name: "Chivalry",
      needs: { levels: { Prayer: 60, Defence: 65 }, quests: ["King's Ransom"] },
    },
    { name: "Ultimate Strength", needs: { levels: { Prayer: 31 } } },
  ],
  ranged: [
    { name: "Rigour", needs: { levels: { Prayer: 74, Defence: 70 } } },
    { name: "Eagle Eye", needs: { levels: { Prayer: 44 } } },
  ],
  magic: [
    { name: "Augury", needs: { levels: { Prayer: 77, Defence: 70 } } },
    { name: "Mystic Might", needs: { levels: { Prayer: 45 } } },
  ],
};

/** What is worn, by slot. */
type Worn = Map<string, number>;

/** With this on too, or nothing if the weapon needs that hand. */
function wear(worn: Worn, id: number): Worn | undefined {
  const { slot, isTwoHanded } = gear(id)!;
  const weapon = worn.get("weapon");
  if (slot === "shield" && weapon !== undefined && gear(weapon)!.isTwoHanded)
    return;
  const next = new Map(worn).set(slot, id);
  if (isTwoHanded) next.delete("shield");
  return next;
}
const wearAll = (worn: Worn, ids: number[]) =>
  ids.reduce((now, id) => wear(now, id) ?? now, worn);

/**
 * Every weapon with the rest of the gear that goes best with it, for each style.
 * It starts from what is worn and from all that is brought, as parts of a set
 * are only better together.
 */
function loadoutsFor(
  worn: number[],
  brought: number[],
  styles: Style[],
  spells: string[],
  damage: (loadout: Loadout) => number,
) {
  const isWeapon = (id: number) => gear(id)!.slot === "weapon";
  const base = wearAll(new Map(), worn);
  const all = [...new Set([...worn, ...brought])];
  const weapons = all.filter(isWeapon);
  const rest = all.filter((id) => !isWeapon(id));
  const swaps = brought.filter((id) => !isWeapon(id));
  const found = new Map<string, Loadout>();
  for (const style of styles)
    for (const spell of style === "magic"
      ? [undefined, ...spells]
      : [undefined])
      for (const weapon of weapons.length ? weapons : [undefined])
        for (const start of [base, wearAll(base, swaps)]) {
          const using = (on: Worn): Loadout => ({
            worn: [...on.values()],
            style,
            spell,
          });
          // A shield that the worn weapon has no hand for can go with this one.
          let on = weapon === undefined ? start : wear(start, weapon)!;
          let most = damage(using(on));
          if (!most) continue;
          for (const id of swaps.length || weapons.length > 1 ? rest : []) {
            const next = wear(on, id);
            const more = next && damage(using(next));
            if (more && more > most) [on, most] = [next, more];
          }
          const loadout = using(on);
          found.set(
            [style, spell, ...loadout.worn.toSorted((a, b) => a - b)].join(),
            loadout,
          );
        }
  return [...found.values()];
}

/** Nothing if it is not known, or if their styles can't kill it. */
export function estimateRate({
  setup,
  observed,
  account,
  answers = {},
  items = allItems,
}: {
  setup: Setup;
  observed: Observed;
  account?: AccountFacts;
  answers?: Answers;
  items?: ItemBook;
}): Rate | undefined {
  const { styles = [], activity } = setup;
  if (!account || !styles.length) return;
  const { onTask, damagePrayer } = answers.activities?.[activity] ?? {};
  const fight = fights[activity];
  if (!fight) return;

  const idsOf = (refs: ItemRef[]) =>
    refs.flatMap((ref) =>
      typeof ref === "number" ? ref : (items.find(ref)?.id ?? []),
    );
  const known = (ids: number[]) => ids.filter((id) => gear(id));
  const carried = idsOf(setup.inventory.map(({ item }) => item));

  // The same boosts that the planner would suggest, unless the player chose.
  const namesOf = (ids: number[]) =>
    ids.flatMap((id) => items.get(id)?.name ?? []);
  const chosen = new Set(
    namesOf([
      ...carried,
      ...idsOf((setup.potions ?? []).map(({ item }) => item)),
    ]),
  );
  const owned = new Set(
    namesOf(
      observed.storages.flatMap(({ items }) =>
        items.flatMap(({ id }) => id ?? []),
      ),
    ),
  );
  const drunk = styles.flatMap((style) => {
    const own = boosts[style].find((name) => chosen.has(name));
    return (
      own ??
      (setup.potions ? [] : boosts[style].find((name) => owned.has(name))) ??
      []
    );
  });

  const can = (needs: Needs) => !unmet(needs, account).length;
  const spells = grinds[activity].spells
    .filter(({ level, quest }) =>
      can({ levels: { Magic: level }, quests: [quest] }),
    )
    .map(({ name }) => name);
  const best = Object.fromEntries(
    styles.map((style) => [
      style,
      prayers[style].find(({ needs }) => can(needs))?.name,
    ]),
  );
  const fighter = (task: boolean, praying: boolean): Fighter => ({
    levels: account.levels,
    boosts: drunk,
    prayers: praying ? best : {},
    onTask: task,
    markOfDarkness: spells.includes(markOfDarkness),
  });

  const usual = fighter(!!onTask && onTask !== "never", true);
  const loadouts = loadoutsFor(
    known(idsOf(setup.worn)),
    known(carried),
    styles,
    spells.filter(knowsSpell),
    (loadout) => {
      const [first] = attacks(usual, loadout, fight.monster, {
        phase: fight.phase,
      });
      return first ? first.average / first.speed : 0;
    },
  );

  /** Kills an hour if half of the kills go like each of these. */
  const half = (a?: number, b?: number) => a && b && 2 / (1 / a + 1 / b);
  const go = (task: boolean) => {
    const praying = fight.killsAnHour(fighter(task, true), loadouts);
    return damagePrayer === "partly"
      ? half(praying, fight.killsAnHour(fighter(task, false), loadouts))
      : praying;
  };
  const on = go(true);
  const off = go(false);
  if (!on || !off) return;
  const said =
    onTask === "always" ? on : onTask === "sometimes" ? half(on, off)! : off;
  // It is not known any better than that.
  return {
    killsAnHour: Math.round(said),
    onTask: Math.round(on),
    offTask: Math.round(off),
  };
}
