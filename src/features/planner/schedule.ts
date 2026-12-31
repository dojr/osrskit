/** Works out on which day a route is done, and whether that is in time. */
import type { Use } from "./uses.ts";

/** Of playing, for whoever does not say. A guess that players change. */
export const usualHoursADay = 2;

export type Schedule = {
  hoursADay: number;
  /** How many days it takes, with today as the first. */
  days: number;
  /** The last of them, such as "2027-01-24". */
  done: string;
  /**
   * Whether it takes longer than that, as nobody knows how long some of the prep
   * takes.
   */
  atLeast: boolean;
  /** Of the days, how many go to growing seeds. Only if that holds up the prep. */
  growing?: number;
  /** Only with a deadline. */
  deadline?: {
    /** Days left after it is done, or below zero if it is too late. */
    spare: number;
    /** What would be just enough hours a day, if it is late and there is any. */
    hoursADay?: number;
  };
};

const day = 24 * 60 * 60 * 1000;
const timeOf = (date: string) => Date.parse(date + "T00:00:00Z");
/** Dates are "2027-01-24", as the player's own calendar has them. */
export const daysUntil = (date: string, today: string) =>
  Math.round((timeOf(date) - timeOf(today)) / day);
const dateAfter = (today: string, days: number) =>
  new Date(timeOf(today) + days * day).toISOString().slice(0, 10);

/**
 * How many days it takes to plant everything. A patch can be used again within
 * a day if it grows fast, and seeds for the same kind of patch wait their turn.
 */
function growingDays(uses: Use[], hoursADay: number) {
  const kinds = new Map<string, number>();
  for (const { runs } of uses) {
    if (!runs) continue;
    const { patch, count, growMinutes } = runs;
    const aDay =
      growMinutes > 24 * 60
        ? (24 * 60) / growMinutes
        : Math.floor((hoursADay * 60) / growMinutes) + 1;
    kinds.set(patch, (kinds.get(patch) ?? 0) + count / aDay);
  }
  return Math.max(0, ...kinds.values());
}

export function scheduleFor({
  uses,
  prepHours,
  otherHours,
  atLeast,
  hoursADay = usualHoursADay,
  deadline,
  today,
}: {
  /** What is used up before the grind starts. */
  uses: Use[];
  prepHours: number;
  /** Everything after the prep. */
  otherHours: number;
  /** Whether some of the prep is not in its hours. */
  atLeast: boolean;
  hoursADay?: number;
  /** The last day that is in time. */
  deadline?: string;
  today: string;
}): Schedule {
  const daysWith = (hours: number) => {
    const growing = growingDays(uses, hours);
    const prep = Math.max(prepHours / hours, growing);
    // Not a whole day more for what is only a rounding error.
    const days = Math.ceil(prep + otherHours / hours - 1e-9);
    return {
      days: Math.max(1, days),
      growing: growing > prepHours / hours ? Math.ceil(growing) : undefined,
    };
  };
  const { days, growing } = daysWith(hoursADay);
  const schedule: Schedule = {
    hoursADay,
    days,
    done: dateAfter(today, days - 1),
    atLeast,
    ...(growing && { growing }),
  };
  if (!deadline) return schedule;
  const left = daysUntil(deadline, today) + 1;
  let enough: number | undefined;
  if (days > left)
    // By the half hour, as nobody plans it any closer than that.
    for (let hours = 0.5; hours <= 24 && !enough; hours += 0.5)
      if (hours > hoursADay && daysWith(hours).days <= left) enough = hours;
  return {
    ...schedule,
    deadline: { spare: left - days, ...(enough && { hoursADay: enough }) },
  };
}
