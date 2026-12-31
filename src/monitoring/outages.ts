/** Which D1 limit was reached, as reads can still work when writes do not. */
export function limitReached(error: unknown) {
  let text = "";
  for (
    let current = error, depth = 0;
    current instanceof Error && depth < 8;
    current = current.cause, depth++
  )
    // The query of the error around it can have any of these words.
    if (!current.message.startsWith("Failed query:")) text += current.message;
  if (/row write/i.test(text)) return "d1-writes";
  if (/storage|maximum db size|disk is full|sqlite_full/i.test(text))
    return "d1-storage";
  return "d1-reads";
}

/** What Cloudflare allows by the day, which starts over at midnight UTC. */
const daily = ["d1-reads", "d1-writes"];
const minute = 60_000;
const day = 24 * 60 * minute;
/** How long the limit of the day before may still be what is answered. */
const late = 5 * minute;
/** How long something has to be fine before failing again is news. */
const quietFor = 60 * minute;
/** How often what is still failing is told to the other copies of the site. */
const markEvery = 10 * minute;

/**
 * Tells every copy of the site that something is failing, until then. Returns
 * whether one of them said so already.
 */
type Mark = (key: string, seconds: number) => Promise<boolean>;

/**
 * Things that are failing. One is over once it did not fail for an hour, or at
 * the end of the day if it is a daily limit. Nothing has to notice that it works
 * again, as the copy of the site that would may not be the one that knew.
 */
export class Outages {
  readonly #mark: Mark;
  readonly #now: () => number;
  readonly #known = new Map<string, { until: number; marked: number }>();

  constructor(mark: Mark, now = Date.now) {
    this.#mark = mark;
    this.#now = now;
  }

  /** Takes note that something failed. Whether that is news. */
  async failed(key: string) {
    const now = this.#now();
    const until = daily.includes(key)
      ? (Math.floor((now - late) / day) + 1) * day + late
      : now + quietFor;
    const last = this.#known.get(key);
    const known = !!last && now < last.until;
    const marked = known && now - last.marked < markEvery ? last.marked : now;
    this.#known.set(key, { until, marked });
    if (marked !== now) return false;
    const seconds = Math.ceil((until - now) / 1000);
    // One report too many is better than none.
    const told = await this.#mark(key, seconds).catch(() => false);
    return !known && !told;
  }
}
