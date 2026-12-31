/**
 * Plays out fights with a Tormented Demon, to see how long a kill takes with
 * different gear. The damage of each hit is from the wiki's calculator, and the
 * fight itself follows the wiki's strategy page:
 * https://oldschool.runescape.wiki/w/Tormented_Demon/Strategies
 */
import { attacks, type Attack, type Fighter, type Loadout } from "./damage.ts";
import type { Style } from "./supplies.ts";

const name = "Tormented Demon";
const hitpoints = 600;
/** Damage after which it protects against the style that hurt it last. */
const prayerSwitch = 150;
/** All in ticks of 0.6 seconds. */
const bombsEvery = 60;
const defencelessAfter = 30;
/** Moving out of the bombs, during which nothing is attacked. */
const moving = 2;
/** How long the one attack takes that hits while the shield is down. */
const unshieldedSpeed = 4;

/** What a loadout does in each part of the fight. */
type Way = { shielded?: Attack; defenceless?: Attack; unshielded?: Attack };

function waysFor(fighter: Fighter, loadouts: Loadout[]): Way[] {
  const best = (loadout: Loadout, phase: string, slowSpell = false) =>
    attacks(fighter, loadout, name, { phase, slowSpell });
  return loadouts.map((loadout) => ({
    shielded: best(loadout, "Shielded")[0],
    defenceless: best(loadout, "Shielded (Defenceless)")[0],
    // They all take as long, so the hardest hit is the best one. Rapid would
    // make a slow weapon faster, which costs it damage.
    unshielded: best(loadout, "Unshielded", true).sort(
      (a, b) => b.average - a.average,
    )[0],
  }));
}

/**
 * Seconds between kills, for looting and the next demon. The wiki says 55 kills
 * an hour with decent gear on a task. Such gear takes 61 seconds to kill one
 * here, so this makes it come out the same.
 */
const betweenKills = 5;

/** An estimate for someone who knows the fight. It is slower while learning. */
export function killsAnHour(fighter: Fighter, loadouts: Loadout[]) {
  const seconds = secondsToKill(fighter, loadouts);
  return seconds && 3600 / (seconds + betweenKills);
}

/** Random numbers that are the same every time, so that results are too. */
function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function roll({ chances }: Attack, random: () => number) {
  let left = random();
  for (let damage = 0; damage < chances.length; damage++)
    if ((left -= chances[damage]) < 0) return damage;
  return 0;
}

const pace = ({ average, speed }: Attack) => average / speed;
const styles: Style[] = ["melee", "ranged", "magic"];

/**
 * Seconds from the first attack until it is dead, on average. Gear is swapped
 * without losing time, and always to what does the most damage right then.
 * Nothing if there is a prayer that no loadout gets around.
 */
export function secondsToKill(
  fighter: Fighter,
  loadouts: Loadout[],
  fights = 4_000,
): number | undefined {
  const ways = waysFor(fighter, loadouts);
  /** The best attack for each part, by the style it protects against. */
  const choose = (part: keyof Way, by: (attack: Attack) => number) =>
    Object.fromEntries(
      styles.map((prayer) => [
        prayer,
        ways
          .map((way) => way[part])
          .filter((attack) => attack !== undefined)
          .filter(({ style }) => style !== prayer)
          .sort((a, b) => by(b) - by(a))[0],
      ]),
    ) as Record<Style, Attack | undefined>;
  const shielded = choose("shielded", pace);
  const defenceless = choose("defenceless", pace);
  const unshielded = choose("unshielded", ({ average }) => average);
  if (styles.some((prayer) => !shielded[prayer])) return;

  const random = randomFrom(1);
  let ticks = 0;
  for (let fight = 0; fight < fights; fight++) {
    let left = hitpoints;
    let sinceSwitch = 0;
    // The wiki does not say what it starts with.
    let prayer = styles[Math.floor(random() * styles.length)];
    let shieldDown = false;
    let bombs = 1;
    let now = 0;
    for (let first = true; ; first = false) {
      if (now >= bombs * bombsEvery) {
        now = Math.max(now, bombs * bombsEvery + moving);
        bombs++;
        shieldDown = true;
      }
      const sinceBombs = now - (bombs - 1) * bombsEvery;
      const attack = (
        shieldDown
          ? unshielded
          : sinceBombs >= defencelessAfter
            ? defenceless
            : shielded
      )[prayer]!;
      const damage = Math.min(left, roll(attack, random));
      left -= damage;
      if (!left) break;
      sinceSwitch += damage;
      if (sinceSwitch >= prayerSwitch) {
        prayer = attack.style;
        sinceSwitch = 0;
      }
      now += shieldDown ? unshieldedSpeed : attack.speed;
      shieldDown = first;
    }
    ticks += now;
  }
  return (ticks / fights) * 0.6;
}
