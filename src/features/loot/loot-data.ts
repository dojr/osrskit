/**
 * Reads loot saved by the RuneLite plugins Loot Logger and Loot Tracker, and
 * combines them. Loot Logger gets its loot from Loot Tracker, so where both have
 * a source, one of them just has more of it. They are never added together.
 */

export const lootTypes = [
  "NPC",
  "PLAYER",
  "EVENT",
  "PICKPOCKET",
  "UNKNOWN",
] as const;
export type LootType = (typeof lootTypes)[number];

export type Totals = {
  kills: number;
  /** When it was first and last looted, in epoch ms. 0 when not known. */
  first: number;
  last: number;
  /** Item ID and quantity. */
  items: [number, number][];
};
/** Loot Logger's totals. Its kills have dates, counted here by day since 1970. */
export type LogTotals = Totals & { days: [number, number][] };

/** A monster, chest or other thing a character got loot from. */
export type Source = {
  key: string;
  character: string;
  type: LootType;
  name: string;
  log?: LogTotals;
  /** Loot Tracker's totals, one for each time it started counting from zero. */
  tracker?: Totals[];
};

export const sourceKey = (character: string, type: string, name: string) =>
  [character, type, name.toLowerCase()].join("/");

const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/**
 * Seconds since 1970 for "Dec 21, 2026, 4:57:18 PM", as if it were UTC. The logs
 * have no time zone, so this keeps copies read in different zones the same.
 */
export function parseLogDate(text: string) {
  // Newer Java versions write a narrow no-break space, which \s also matches.
  const match = /^(\w{3}) (\d+), (\d{4}),? (\d+):(\d\d):(\d\d)\s([AP])M$/i.exec(
    text,
  );
  if (!match) return 0;
  const [, month, day, year, hour, minute, second, half] = match;
  const at = months.indexOf(month);
  if (at < 0) return 0;
  const hours = (Number(hour) % 12) + (half.toUpperCase() === "P" ? 12 : 0);
  return (
    Date.UTC(+year, at, +day, hours, Number(minute), Number(second)) / 1000
  );
}
/** Turns a log time into the epoch ms it was in this browser's time zone. */
export function logTime(seconds: number) {
  const date = new Date(seconds * 1000);
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
  ).getTime();
}

/**
 * A kill, saved as "seconds;killcount;id:quantity,id:quantity". Times have ten
 * digits, so sorting kills as text puts them in order.
 */
export type Kill = { time: number; kc: number; items: [number, number][] };
const encodeKill = ({ time, kc, items }: Kill) =>
  [
    String(time).padStart(10, "0"),
    kc,
    items.map((item) => item.join(":")).join(","),
  ].join(";");
export function decodeKill(text: string): Kill {
  const [time, kc, items] = text.split(";");
  return {
    time: Number(time),
    kc: Number(kc),
    items: items.split(",").map((item) => {
      const [id, quantity] = item.split(":");
      return [Number(id), Number(quantity)];
    }),
  };
}

/** The character folder a log is in, as "account hash" or "account hash-Game Mode". */
export function logCharacter(path: string) {
  const folders = path.split("/").filter(Boolean).slice(0, -1);
  if (lootTypes.includes(folders.at(-1)?.toUpperCase() as LootType))
    folders.pop();
  const folder = folders.at(-1);
  return folder === "loots" ? undefined : folder;
}

export type LogFile = {
  /** Kills by source, in order. */
  sources: { type: LootType; name: string; kills: string[] }[];
  names: Map<number, string>;
  /** Lines that are not loot, such as one cut off while being written. */
  skipped: number;
};
/** Reads one of Loot Logger's files: a JSON record per line. */
export function parseLog(text: string): LogFile {
  const sources = new Map<string, LogFile["sources"][number]>();
  const names = new Map<number, string>();
  let skipped = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const { name, type, killCount, date, drops } = JSON.parse(line);
      const items = (
        drops as { id: number; name: string; quantity: number }[]
      ).map((drop): [number, number] => {
        if (!Number.isInteger(drop.id) || !Number.isFinite(drop.quantity))
          throw Error("Invalid drop");
        names.set(drop.id, drop.name);
        return [drop.id, drop.quantity];
      });
      if (typeof name !== "string" || !name) throw Error("No name");
      // Nothing dropped. Loot Tracker does not count these either.
      if (!items.length) continue;
      const known = lootTypes.includes(type) ? (type as LootType) : "UNKNOWN";
      const key = sourceKey("", known, name);
      if (!sources.has(key)) sources.set(key, { type: known, name, kills: [] });
      sources.get(key)!.kills.push(
        encodeKill({
          time: parseLogDate(String(date)),
          kc: Number(killCount) > 0 ? Number(killCount) : 0,
          items,
        }),
      );
    } catch {
      skipped++;
    }
  }
  for (const { kills } of sources.values()) kills.sort();
  return { sources: [...sources.values()], names, skipped };
}

/**
 * Joins two copies of a source's kills, which must be sorted. Kills in both count
 * once. A copy can repeat a line, as several monsters can die in the same second,
 * and those repeats are kept.
 */
export function mergeKills(a: string[], b: string[]) {
  const merged: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      merged.push(a[i++]);
      j++;
    } else merged.push(a[i] < b[j] ? a[i++] : b[j++]);
  }
  return merged.concat(a.slice(i), b.slice(j));
}

export function totalKills(kills: string[]): LogTotals {
  const items = new Map<number, number>();
  const days = new Map<number, number>();
  let first = 0;
  let last = 0;
  for (const text of kills) {
    const kill = decodeKill(text);
    if (kill.time) {
      first ||= kill.time;
      last = kill.time;
      const day = Math.floor(kill.time / 86_400);
      days.set(day, (days.get(day) ?? 0) + 1);
    }
    for (const [id, quantity] of kill.items)
      items.set(id, (items.get(id) ?? 0) + quantity);
  }
  return {
    kills: kills.length,
    first: first && logTime(first),
    last: last && logTime(last),
    items: [...items],
    days: [...days],
  };
}

/** Undoes the escapes in a Java properties file. */
const unescape = (text: string) =>
  text.replace(/\\(?:u([0-9a-f]{4})|(.))/gi, (_, code, char) =>
    code ? String.fromCharCode(parseInt(code, 16)) : char,
  );

export type TrackerFile = {
  sources: {
    character: string;
    type: LootType;
    name: string;
    totals: Totals;
  }[];
  /** Character names by account hash. */
  names: Map<string, string>;
};
/**
 * Reads Loot Tracker's totals from a RuneLite profile file. The file also holds
 * other plugins' settings, so every other line is ignored.
 */
export function parseTracker(text: string): TrackerFile {
  const profiles = new Map<string, Record<string, string>>();
  const loot: { profile: string; json: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const profile =
      /^rsprofile\.rsprofile\.([\w-]+)\.(displayName|type|accountHash)=(.*)$/.exec(
        line,
      );
    if (profile) {
      const [, key, field, value] = profile;
      profiles.set(key, { ...profiles.get(key), [field]: unescape(value) });
      continue;
    }
    const drops =
      /^loottracker\.rsprofile\.([\w-]+)\.drops_(?:\\.|[^=\\])*=(.*)$/.exec(
        line,
      );
    if (drops) loot.push({ profile: drops[1], json: unescape(drops[2]) });
  }
  const names = new Map<string, string>();
  for (const { accountHash, displayName, type } of profiles.values()) {
    if (!accountHash || !displayName) continue;
    // Other game modes can still have a name from before it was changed.
    if (type === "STANDARD" || !names.has(accountHash))
      names.set(accountHash, displayName);
  }
  const sources = loot.flatMap(({ profile, json }) => {
    const { accountHash, type: mode = "STANDARD" } =
      profiles.get(profile) ?? {};
    if (!accountHash) return [];
    // Named the way Loot Logger names its folders.
    const character =
      mode === "STANDARD"
        ? accountHash
        : accountHash +
          "-" +
          mode
            .toLowerCase()
            .replaceAll("_", " ")
            .replace(/\b\w/g, (letter) => letter.toUpperCase());
    try {
      const { type, name, kills, first, last, drops } = JSON.parse(json);
      if (!lootTypes.includes(type) || typeof name !== "string") return [];
      const items: [number, number][] = [];
      for (let i = 0; i + 1 < drops.length; i += 2)
        items.push([drops[i], drops[i + 1]]);
      const totals = {
        kills: Number(kills) || 0,
        first: Number(first) || 0,
        last: Number(last) || 0,
        items,
      };
      return [{ character, type: type as LootType, name, totals }];
    } catch {
      return [];
    }
  });
  return { sources, names };
}

/**
 * Joins Loot Tracker totals for a source. It starts again from zero when it is
 * reset, or after a year without loot. When a total started tells them apart, so
 * the highest count is kept for each start.
 */
export function mergeTracker(a: Totals[] = [], b: Totals[] = []) {
  const starts = new Map<number, Totals>();
  for (const totals of [...a, ...b]) {
    const other = starts.get(totals.first);
    if (
      !other ||
      totals.kills > other.kills ||
      (totals.kills === other.kills && totals.last > other.last)
    )
      starts.set(totals.first, totals);
  }
  return [...starts.values()].sort((a, b) => a.first - b.first);
}

/**
 * Adds up Loot Tracker totals that followed each other. Others may have counted
 * the same loot, as may any without dates, so of those only the most is taken.
 */
export function addTracker(tracker: Totals[]): Totals | undefined {
  let most: Totals | undefined;
  const sums: Totals[] = [];
  for (const totals of tracker.toSorted((a, b) => a.last - b.last)) {
    let before: Totals | undefined;
    for (const sum of sums)
      if (
        sum.first &&
        sum.last &&
        sum.last < totals.first &&
        sum.kills > (before?.kills ?? 0)
      )
        before = sum;
    const items = new Map(before?.items);
    for (const [id, quantity] of totals.items)
      items.set(id, (items.get(id) ?? 0) + quantity);
    const sum = {
      kills: totals.kills + (before?.kills ?? 0),
      first: before?.first ?? totals.first,
      last: totals.last,
      items: [...items],
    };
    sums.push(sum);
    if (!most || sum.kills >= most.kills) most = sum;
  }
  return most;
}

/** What a source gave in total, from whichever plugin recorded more of it. */
export function combine({ log, tracker }: Source) {
  const tracked = addTracker(tracker ?? []);
  const items = new Map(log?.items);
  for (const [id, quantity] of tracked?.items ?? [])
    items.set(id, Math.max(quantity, items.get(id) ?? 0));
  const both = [log, tracked].filter((totals) => totals !== undefined);
  const times = (field: "first" | "last") =>
    both.map((totals) => totals[field]).filter(Boolean);
  const kills = Math.max(0, ...both.map((totals) => totals.kills));
  return {
    kills,
    /** Only in Loot Tracker's total, so there is nothing else known about them. */
    undated: kills - (log?.kills ?? 0),
    first: times("first").sort((a, b) => a - b)[0] ?? 0,
    last: Math.max(0, ...times("last")),
    items: [...items],
  };
}
